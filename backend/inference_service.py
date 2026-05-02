from __future__ import annotations

import logging
import os
import sys
import time
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import torch
from pymatgen.analysis.local_env import CrystalNN
from pymatgen.io.cif import CifWriter

ROOT_DIR = Path(__file__).resolve().parents[1]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from models import CDVAE, CDVAEModelConfig  # noqa: E402
from utils.losses import build_predicted_atom_mask  # noqa: E402
from utils.preprocessing import structure_from_prediction  # noqa: E402
from utils.validation import clean_structure, validate_structure_integrity  # noqa: E402

LOGGER = logging.getLogger(__name__)


@dataclass(frozen=True)
class ServiceStatus:
    loaded: bool
    checkpoint_path: str | None
    device: str
    model_id: str | None


class CDVAEInferenceService:
    _MODEL_CACHE: dict[str, dict[str, Any]] = {}

    def __init__(self, checkpoint_path: str | Path | None = None, device: str | None = None) -> None:
        self.device = torch.device(device or ("cuda" if torch.cuda.is_available() else "cpu"))
        self._checkpoint_path = self._resolve_checkpoint_path(checkpoint_path)
        self._active_model_id: str | None = None
        self._checkpoint: dict[str, Any] | None = None
        self._model: CDVAE | None = None
        self._idx_to_symbol: dict[int, str] | None = None
        if self._checkpoint_path is not None:
            self.load_model(self._checkpoint_path)

    @property
    def status(self) -> ServiceStatus:
        return ServiceStatus(
            loaded=self._model is not None,
            checkpoint_path=str(self._checkpoint_path) if self._checkpoint_path else None,
            device=str(self.device),
            model_id=self._active_model_id,
        )

    def list_models(self) -> list[dict[str, Any]]:
        models: list[dict[str, Any]] = []
        seen_paths: set[str] = set()
        for model in self._build_registry():
            path_key = str(model["checkpoint_path"])
            if path_key in seen_paths:
                continue
            seen_paths.add(path_key)
            models.append(model)
        models.sort(key=lambda item: item["model_id"])
        return models

    def load_model(self, checkpoint_ref: str | Path | None = None) -> dict[str, Any]:
        resolved = self._resolve_checkpoint_path(checkpoint_ref)
        if resolved is None:
            raise RuntimeError("No valid CDVAE checkpoint found for requested model.")

        cache_key = str(resolved)
        if cache_key in self._MODEL_CACHE:
            payload = self._MODEL_CACHE[cache_key]
            self._checkpoint_path = resolved
            self._checkpoint = payload["checkpoint"]
            self._model = payload["model"]
            self._idx_to_symbol = payload["idx_to_symbol"]
            self._active_model_id = payload["model_id"]
            return {
                "model_id": payload["model_id"],
                "checkpoint_path": cache_key,
                "load_time": payload["load_time"],
                "model_version": payload["model_version"],
                "dataset": payload["dataset"],
                "metrics": payload["metrics"],
                "cached": True,
            }

        t0 = time.perf_counter()
        checkpoint = torch.load(resolved, map_location=self.device)
        model = CDVAE(CDVAEModelConfig(**checkpoint["model_config"])).to(self.device)
        model.load_state_dict(checkpoint["model_state"], strict=False)
        if "lattice_min" in checkpoint and "lattice_max" in checkpoint:
            model.set_lattice_bounds(checkpoint["lattice_min"].to(self.device), checkpoint["lattice_max"].to(self.device))
        if "volume_min" in checkpoint and "volume_max" in checkpoint:
            model.set_volume_bounds(float(checkpoint["volume_min"]), float(checkpoint["volume_max"]))
        model.eval()

        species_vocab = checkpoint["species_vocab"]
        idx_to_symbol = {index: symbol for symbol, index in species_vocab.items()}
        load_time = time.perf_counter() - t0
        dataset = checkpoint.get("config", {}).get("dataset", {}).get("dataset_name", "unknown")
        model_version = self._model_version_from_path(resolved)
        model_id = self._model_id_from_path(resolved)
        metrics = {
            "best_val_loss": float(checkpoint.get("best_val_loss", 0.0)),
            "epoch": int(checkpoint.get("epoch", 0)),
        }
        payload = {
            "checkpoint": checkpoint,
            "model": model,
            "idx_to_symbol": idx_to_symbol,
            "load_time": load_time,
            "model_version": model_version,
            "model_id": model_id,
            "dataset": dataset,
            "metrics": metrics,
        }
        self._MODEL_CACHE[cache_key] = payload
        self._checkpoint_path = resolved
        self._checkpoint = checkpoint
        self._model = model
        self._idx_to_symbol = idx_to_symbol
        self._active_model_id = model_id
        LOGGER.info("Loaded checkpoint %s in %.2fs", resolved, load_time)
        return {
            "model_id": model_id,
            "checkpoint_path": cache_key,
            "load_time": load_time,
            "model_version": model_version,
            "dataset": dataset,
            "metrics": metrics,
            "cached": False,
        }

    def generate_structures(self, num_samples: int, checkpoint_ref: str | None = None) -> dict[str, Any]:
        if checkpoint_ref:
            self.load_model(checkpoint_ref)
        if self._model is None or self._checkpoint is None or self._idx_to_symbol is None:
            raise RuntimeError(
                "CDVAE checkpoint is not loaded. Set CDVAE_CHECKPOINT_PATH or place a checkpoint in runs/cdvae/checkpoints."
            )

        start = time.perf_counter()
        self._model.eval()
        responses: list[dict[str, Any]] = []
        discarded_count = 0
        attempted_count = 0
        generation_cfg = self._checkpoint.get("config", {}).get("generation", {})
        refinement_steps = int(generation_cfg.get("refinement_steps", self._model.config.refinement_steps))
        refinement_noise_std = float(generation_cfg.get("refinement_noise_std", self._model.config.refinement_noise_std))
        min_distance_threshold = max(float(self._model.config.min_distance_angstrom), 1.2)
        min_volume_threshold = max(float(self._model.volume_min.item()), 5.0)
        max_attempts = max(num_samples * 4, num_samples + 4)

        while len(responses) < num_samples and attempted_count < max_attempts:
            remaining = num_samples - len(responses)
            batch_size = min(max(remaining * 2, remaining), max_attempts - attempted_count)
            with torch.no_grad():
                samples = self._model.sample(batch_size, device=self.device)
                pred_atom_mask = build_predicted_atom_mask(samples["atom_type_logits"], samples["pred_num_atoms"])
                refined_frac_coords = self._model.refine_coordinates(
                    frac_coords=samples["frac_coords"],
                    atom_type_logits=samples["atom_type_logits"],
                    latent=samples["latent"],
                    global_context=samples["graph_context"],
                    lattice_matrix=samples["lattice_matrix"],
                    atom_mask=pred_atom_mask,
                    num_steps=refinement_steps,
                    noise_std=refinement_noise_std,
                )

            attempted_count += batch_size
            for index in range(batch_size):
                predicted_count = int(samples["pred_num_atoms"][index].item())
                predicted_count = max(1, min(predicted_count, samples["pred_atom_types"].size(1)))
                if predicted_count <= 2:
                    discarded_count += 1
                    continue
                atom_type_ids = samples["pred_atom_types"][index, :predicted_count]
                frac_coords = refined_frac_coords[index, :predicted_count]
                lattice_matrix = samples["lattice_matrix"][index]
                raw_structure = structure_from_prediction(atom_type_ids, frac_coords, lattice_matrix, self._idx_to_symbol)
                cleaned_structure = clean_structure(
                    raw_structure,
                    min_distance=min_distance_threshold,
                    min_volume=min_volume_threshold,
                )
                if cleaned_structure is None:
                    discarded_count += 1
                    continue
                if len(cleaned_structure) < 2:
                    discarded_count += 1
                    continue

                validation = validate_structure_integrity(
                    structure=cleaned_structure,
                    min_distance=min_distance_threshold,
                    min_volume=min_volume_threshold,
                )
                if not validation["valid"]:
                    discarded_count += 1
                    continue

                cif_string = str(CifWriter(cleaned_structure))
                bonds = self._compute_bonds(cleaned_structure)
                lattice_obj = cleaned_structure.lattice
                responses.append(
                    {
                        "id": f"crystal-{uuid.uuid4().hex[:12]}",
                        "atom_types": [site.specie.symbol for site in cleaned_structure.sites],
                        "frac_coords": [[float(value) for value in coords] for coords in cleaned_structure.frac_coords.tolist()],
                        "lattice": [[float(value) for value in row] for row in cleaned_structure.lattice.matrix.tolist()],
                        "lattice_parameters": {
                            "a": float(lattice_obj.a),
                            "b": float(lattice_obj.b),
                            "c": float(lattice_obj.c),
                            "alpha": float(lattice_obj.alpha),
                            "beta": float(lattice_obj.beta),
                            "gamma": float(lattice_obj.gamma),
                        },
                        "parsed_structure": {
                            "composition": cleaned_structure.composition.formula,
                            "formula": cleaned_structure.composition.reduced_formula,
                            "num_atoms": int(len(cleaned_structure)),
                            "sites": [
                                {
                                    "element": str(site.specie.symbol),
                                    "frac_coords": [float(v) for v in site.frac_coords.tolist()],
                                }
                                for site in cleaned_structure.sites
                            ],
                        },
                        "cif_string": cif_string,
                        "bonds": bonds,
                        "valid": True,
                        "predicted_property": {
                            "stability_proxy": float(
                                (1.0 / max(float(validation["minimum_pair_distance"]), 1e-4)) * 0.2
                                + float(cleaned_structure.density) * 0.8
                            )
                        },
                        "metadata": {
                            "num_atoms": int(len(cleaned_structure)),
                            "formula": cleaned_structure.composition.reduced_formula,
                            "composition": cleaned_structure.composition.formula,
                            "volume": float(cleaned_structure.volume),
                            "density": float(cleaned_structure.density),
                            "minimum_pair_distance": float(validation["minimum_pair_distance"]),
                            "lattice_validation": validation["lattice"],
                            "fractional_validation": validation["fractional_coordinates"],
                            "roundtrip_ok": bool(validation["roundtrip_ok"]),
                            "refinement_steps": refinement_steps,
                            "refinement_noise_std": refinement_noise_std,
                        },
                    }
                )
        inference_time = time.perf_counter() - start
        model_version = self._model_version_from_path(self._checkpoint_path) if self._checkpoint_path else "unknown"
        LOGGER.info(
            "Generated %d clean structures with %s in %.2fs",
            len(responses),
            self._checkpoint_path,
            inference_time,
        )
        valid_count = len(responses)
        return {
            "structures": responses,
            "checkpoint_path": str(self._checkpoint_path) if self._checkpoint_path else None,
            "model_version": model_version,
            "model_id": self._active_model_id,
            "load_time": float(self._MODEL_CACHE.get(str(self._checkpoint_path), {}).get("load_time", 0.0)),
            "inference_time": inference_time,
            "metrics": {
                "num_samples": len(responses),
                "attempted_count": attempted_count,
                "discarded_count": discarded_count,
                "valid_count": valid_count,
                "validity_ratio": (float(valid_count) / float(attempted_count)) if attempted_count > 0 else 0.0,
                "epoch": int(self._checkpoint.get("epoch", 0)),
            },
        }

    @staticmethod
    def _compute_bonds(structure: Any) -> list[list[int]]:
        if len(structure) < 2:
            return []

        crystal_nn = CrystalNN()
        bond_pairs: set[tuple[int, int]] = set()
        for index in range(len(structure)):
            try:
                neighbors = crystal_nn.get_nn_info(structure, index)
            except Exception:
                continue
            for neighbor in neighbors:
                site_index = neighbor.get("site_index")
                if not isinstance(site_index, int):
                    continue
                if site_index == index:
                    continue
                i, j = sorted((index, site_index))
                bond_pairs.add((i, j))

        return [[i, j] for i, j in sorted(bond_pairs)]

    def _build_registry(self) -> list[dict[str, Any]]:
        candidates = [
            ROOT_DIR / "runs" / "cdvae" / "checkpoints",
            ROOT_DIR / "all checkpoints",
            ROOT_DIR / "backend" / "checkpoints",
        ]
        models: list[dict[str, Any]] = []
        for directory in candidates:
            if not directory.exists():
                continue
            for checkpoint in directory.glob("*.pt"):
                models.append(
                    {
                        "model_id": self._model_id_from_path(checkpoint),
                        "checkpoint_path": str(checkpoint.resolve()),
                        "dataset": "mp_20",
                        "metrics": {},
                        "model_version": self._model_version_from_path(checkpoint),
                    }
                )
        return models

    def _resolve_checkpoint_path(self, checkpoint_path: str | Path | None) -> Path | None:
        candidates: list[Path] = []
        if checkpoint_path:
            candidates.append(Path(checkpoint_path))
            model_match = self._find_model_path(str(checkpoint_path))
            if model_match is not None:
                candidates.append(model_match)

        env_path = os.getenv("CDVAE_CHECKPOINT_PATH")
        if env_path:
            candidates.append(Path(env_path))

        candidates.extend(
            [
                ROOT_DIR / "runs" / "cdvae" / "checkpoints" / "best_model.pt",
                ROOT_DIR / "runs" / "cdvae" / "checkpoints" / "last_model.pt",
                ROOT_DIR / "backend" / "checkpoints" / "best_model.pt",
            ]
        )

        for candidate in candidates:
            if candidate.exists():
                return candidate.resolve()
        return None

    def _find_model_path(self, model_id: str) -> Path | None:
        for model in self._build_registry():
            if model["model_id"] == model_id:
                return Path(model["checkpoint_path"])
        return None

    @staticmethod
    def _model_id_from_path(path: Path) -> str:
        stem = path.stem.replace(" ", "_")
        return f"{path.parent.name}/{stem}"

    @staticmethod
    def _model_version_from_path(path: Path) -> str:
        try:
            return str(int(path.stat().st_mtime))
        except OSError:
            return "unknown"
