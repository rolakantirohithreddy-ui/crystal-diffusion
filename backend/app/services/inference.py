from __future__ import annotations

import asyncio
import math
import sys
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import torch
from pymatgen.analysis.bond_valence import BVAnalyzer
from pymatgen.core import Lattice, Structure
from pymatgen.io.cif import CifWriter
from pymatgen.symmetry.analyzer import SpacegroupAnalyzer
from starlette.concurrency import run_in_threadpool

from ..core.config import settings
from ..schemas.generation import GenerationRequest

ROOT_DIR = Path(__file__).resolve().parents[3]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from models import CDVAE, CDVAEModelConfig  # noqa: E402
from utils.losses import build_predicted_atom_mask  # noqa: E402
from utils.preprocessing import structure_from_prediction  # noqa: E402
from utils.validation import clean_structure, validate_structure_integrity  # noqa: E402


@dataclass
class LoadedModel:
    checkpoint_path: Path
    checkpoint_name: str
    checkpoint: dict[str, Any]
    model: CDVAE
    idx_to_symbol: dict[int, str]
    load_time: float


@dataclass
class CandidateResult:
    structure: Structure
    metadata: dict[str, Any]
    cif_string: str


class CDVAEGenerationService:
    def __init__(self) -> None:
        self._device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        self._load_lock = asyncio.Lock()
        self._generation_gate = asyncio.Semaphore(settings.max_generation_concurrency)
        self._loaded_model: LoadedModel | None = None

    @property
    def device(self) -> str:
        return str(self._device)

    @property
    def status(self) -> dict[str, Any]:
        return {
            "loaded": self._loaded_model is not None,
            "model_id": self._loaded_model.checkpoint_name if self._loaded_model else None,
            "checkpoint_path": str(self._loaded_model.checkpoint_path) if self._loaded_model else None,
            "device": str(self._device),
        }

    def list_available_models(self) -> list[dict[str, str]]:
        models: list[dict[str, str]] = []
        seen: set[str] = set()
        env_default = settings.default_checkpoint
        if env_default:
            path = Path(env_default)
            if path.exists():
                seen.add(str(path.resolve()))
                models.append({"checkpoint_name": path.stem, "path": str(path.resolve())})
        for directory in settings.model_registry_dirs:
            resolved_dir = directory if directory.is_absolute() else ROOT_DIR / directory
            if not resolved_dir.exists():
                continue
            for candidate in resolved_dir.rglob("*.pt"):
                resolved = str(candidate.resolve())
                if resolved in seen:
                    continue
                seen.add(resolved)
                models.append({"checkpoint_name": candidate.stem, "path": resolved})
        models.sort(key=lambda item: item["checkpoint_name"])
        return models

    async def load_model(self, checkpoint_name: str | None = None) -> LoadedModel:
        async with self._load_lock:
            resolved_path = self._resolve_checkpoint_path(checkpoint_name)
            if resolved_path is None:
                raise RuntimeError("No checkpoint found. Configure DEFAULT_CHECKPOINT or place a .pt file in the registry.")

            if self._loaded_model and self._loaded_model.checkpoint_path == resolved_path:
                return self._loaded_model

            loaded_model = await run_in_threadpool(self._load_model_sync, resolved_path)
            self._loaded_model = loaded_model
            return loaded_model

    async def generate(self, request: GenerationRequest) -> CandidateResult:
        async with self._generation_gate:
            model_ref = await self.load_model(request.checkpoint_name)
            return await run_in_threadpool(self._generate_sync, model_ref, request)

    def _load_model_sync(self, checkpoint_path: Path) -> LoadedModel:
        start = time.perf_counter()
        checkpoint = torch.load(checkpoint_path, map_location=self._device)
        model = CDVAE(CDVAEModelConfig(**checkpoint["model_config"])).to(self._device)
        model.load_state_dict(checkpoint["model_state"], strict=False)
        if "lattice_min" in checkpoint and "lattice_max" in checkpoint:
            model.set_lattice_bounds(checkpoint["lattice_min"].to(self._device), checkpoint["lattice_max"].to(self._device))
        if "volume_min" in checkpoint and "volume_max" in checkpoint:
            model.set_volume_bounds(float(checkpoint["volume_min"]), float(checkpoint["volume_max"]))
        model.eval()
        species_vocab = checkpoint["species_vocab"]
        idx_to_symbol = {index: symbol for symbol, index in species_vocab.items()}
        return LoadedModel(
            checkpoint_path=checkpoint_path.resolve(),
            checkpoint_name=checkpoint_path.stem,
            checkpoint=checkpoint,
            model=model,
            idx_to_symbol=idx_to_symbol,
            load_time=time.perf_counter() - start,
        )

    def _generate_sync(self, loaded_model: LoadedModel, request: GenerationRequest) -> CandidateResult:
        model = loaded_model.model
        checkpoint = loaded_model.checkpoint
        rejection_reasons: list[str] = []
        accepted: list[CandidateResult] = []
        attempts_used = 0
        max_attempts = min(request.max_attempts, settings.max_generation_attempts)
        batch_size = max(1, min(request.candidate_pool_size, max_attempts))
        refinement_steps = request.refinement_steps if request.refinement_steps is not None else model.config.refinement_steps
        refinement_noise_std = (
            request.refinement_noise_std
            if request.refinement_noise_std is not None
            else model.config.refinement_noise_std
        )
        min_volume_threshold = max(float(model.volume_min.item()), 5.0)
        max_volume_threshold = float(model.volume_max.item()) if hasattr(model, "volume_max") else float("inf")

        while attempts_used < max_attempts and not accepted:
            current_batch = min(batch_size, max_attempts - attempts_used)
            with torch.no_grad():
                samples = model.sample(current_batch, device=self._device)
                pred_atom_mask = build_predicted_atom_mask(samples["atom_type_logits"], samples["pred_num_atoms"])
                if refinement_steps > 0:
                    refined_frac_coords = model.refine_coordinates(
                        frac_coords=samples["frac_coords"],
                        atom_type_logits=samples["atom_type_logits"],
                        latent=samples["latent"],
                        global_context=samples["graph_context"],
                        lattice_matrix=samples["lattice_matrix"],
                        atom_mask=pred_atom_mask,
                        num_steps=refinement_steps,
                        noise_std=refinement_noise_std,
                    )
                else:
                    refined_frac_coords = samples["frac_coords"]

            for index in range(current_batch):
                attempts_used += 1
                candidate = self._build_candidate(
                    loaded_model=loaded_model,
                    request=request,
                    batch_index=index,
                    samples=samples,
                    refined_frac_coords=refined_frac_coords,
                    min_volume_threshold=min_volume_threshold,
                    max_volume_threshold=max_volume_threshold,
                    refinement_steps=refinement_steps,
                    refinement_noise_std=refinement_noise_std,
                )
                if isinstance(candidate, str):
                    rejection_reasons.append(candidate)
                    continue
                accepted.append(candidate)
                if accepted:
                    break

        if not accepted:
            raise RuntimeError(
                "No valid structure satisfied the requested constraints. "
                f"Attempts={attempts_used}, recent rejections={rejection_reasons[-5:]}"
            )

        best = accepted[0]
        best.metadata["attempts_used"] = attempts_used
        best.metadata["rejection_reasons"] = rejection_reasons[-12:]
        return best

    def _build_candidate(
        self,
        *,
        loaded_model: LoadedModel,
        request: GenerationRequest,
        batch_index: int,
        samples: dict[str, Any],
        refined_frac_coords: torch.Tensor,
        min_volume_threshold: float,
        max_volume_threshold: float,
        refinement_steps: int,
        refinement_noise_std: float,
    ) -> CandidateResult | str:
        predicted_count = int(samples["pred_num_atoms"][batch_index].item())
        if predicted_count != request.num_atoms:
            return f"atom_count_mismatch:{predicted_count}"

        atom_type_ids = samples["pred_atom_types"][batch_index, :predicted_count]
        frac_coords = refined_frac_coords[batch_index, :predicted_count]
        lattice_matrix = samples["lattice_matrix"][batch_index]

        try:
            raw_structure = structure_from_prediction(atom_type_ids, frac_coords, lattice_matrix, loaded_model.idx_to_symbol)
        except Exception as exc:
            return f"structure_conversion_failed:{exc}"

        conditioned_structure = self._apply_conditioning(raw_structure, request)
        cleaned_structure = clean_structure(
            conditioned_structure,
            min_distance=request.min_interatomic_distance,
            min_volume=min_volume_threshold,
        )
        if cleaned_structure is None:
            return "failed_cleaning"

        validation = validate_structure_integrity(
            structure=cleaned_structure,
            min_distance=request.min_interatomic_distance,
            min_volume=min_volume_threshold,
            max_volume=max_volume_threshold,
        )
        if not validation["valid"]:
            return f"integrity_validation_failed:{validation}"

        density = float(cleaned_structure.density)
        if request.target_properties:
            if (
                request.target_properties.density_min is not None
                and density < request.target_properties.density_min
            ):
                return f"density_too_low:{density:.3f}"
            if (
                request.target_properties.density_max is not None
                and density > request.target_properties.density_max
            ):
                return f"density_too_high:{density:.3f}"

        energy_estimate = self._estimate_energy(cleaned_structure, validation["minimum_pair_distance"])
        if request.target_properties:
            if (
                request.target_properties.energy_min is not None
                and energy_estimate < request.target_properties.energy_min
            ):
                return f"energy_too_low:{energy_estimate:.3f}"
            if (
                request.target_properties.energy_max is not None
                and energy_estimate > request.target_properties.energy_max
            ):
                return f"energy_too_high:{energy_estimate:.3f}"

        cif_string = str(CifWriter(cleaned_structure))
        structure_payload = {
            "formula": cleaned_structure.composition.reduced_formula,
            "composition": cleaned_structure.composition.formula,
            "num_atoms": int(len(cleaned_structure)),
            "sites": [
                {
                    "element": site.specie.symbol,
                    "frac_coords": [float(value) for value in site.frac_coords.tolist()],
                }
                for site in cleaned_structure.sites
            ],
        }
        lattice = cleaned_structure.lattice
        metadata = {
            "volume": float(cleaned_structure.volume),
            "density": density,
            "atoms_count": int(len(cleaned_structure)),
            "min_interatomic_distance": float(validation["minimum_pair_distance"]),
            "validity": True,
            "space_group": self._space_group(cleaned_structure),
            "energy_estimate": energy_estimate,
            "lattice": {
                "a": float(lattice.a),
                "b": float(lattice.b),
                "c": float(lattice.c),
                "alpha": float(lattice.alpha),
                "beta": float(lattice.beta),
                "gamma": float(lattice.gamma),
            },
            "applied_constraints": request.model_dump(mode="json"),
            "attempts_used": 1,
            "rejection_reasons": [],
            "refinement_steps": refinement_steps,
            "refinement_noise_std": refinement_noise_std,
        }
        metadata["structure"] = structure_payload
        return CandidateResult(structure=cleaned_structure, metadata=metadata, cif_string=cif_string)

    @staticmethod
    def _apply_conditioning(structure: Structure, request: GenerationRequest) -> Structure:
        species = [request.elements[index % len(request.elements)] for index, _ in enumerate(structure.sites)]
        frac_coords = [[float(value) for value in site.frac_coords.tolist()] for site in structure.sites]
        lattice = structure.lattice

        if request.lattice:
            lattice = Lattice.from_parameters(
                a=request.lattice.a or lattice.a,
                b=request.lattice.b or lattice.b,
                c=request.lattice.c or lattice.c,
                alpha=request.lattice.alpha or lattice.alpha,
                beta=request.lattice.beta or lattice.beta,
                gamma=request.lattice.gamma or lattice.gamma,
            )

        conditioned = Structure(lattice=lattice, species=species, coords=frac_coords, coords_are_cartesian=False)
        conditioned.remove_oxidation_states()
        return conditioned

    @staticmethod
    def _space_group(structure: Structure) -> str:
        try:
            return SpacegroupAnalyzer(structure, symprec=1e-2).get_space_group_symbol()
        except Exception:
            return "unknown"

    @staticmethod
    def _estimate_energy(structure: Structure, min_distance: float) -> float:
        density = float(structure.density)
        volume_per_atom = float(structure.volume / max(len(structure), 1))
        charge_penalty = 0.0
        try:
            BVAnalyzer().get_valences(structure)
        except Exception:
            charge_penalty = 0.35
        return round((volume_per_atom * 0.04) - (density * 0.18) + (1.0 / max(min_distance, 0.1)) + charge_penalty, 4)

    def _resolve_checkpoint_path(self, checkpoint_name: str | None) -> Path | None:
        if checkpoint_name:
            candidate = Path(checkpoint_name)
            if candidate.exists():
                return candidate.resolve()
            for model in self.list_available_models():
                if model["checkpoint_name"] == checkpoint_name:
                    return Path(model["path"])

        if settings.default_checkpoint:
            default_candidate = Path(settings.default_checkpoint)
            if default_candidate.exists():
                return default_candidate.resolve()

        models = self.list_available_models()
        if models:
            return Path(models[0]["path"])
        return None


generation_service = CDVAEGenerationService()
