from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    status: str
    model_loaded: bool
    checkpoint_path: str | None = None
    device: str
    model_id: str | None = None


class GenerateRequest(BaseModel):
    num_samples: int = Field(default=4, ge=1, le=32)
    checkpoint: str | None = None


class GeneratedStructureResponse(BaseModel):
    id: str
    atom_types: list[str]
    frac_coords: list[list[float]]
    lattice: list[list[float]]
    lattice_parameters: dict[str, float] | None = None
    parsed_structure: dict[str, Any] | None = None
    cif_string: str
    bonds: list[list[int]] = Field(default_factory=list)
    valid: bool
    predicted_property: dict[str, float] | None = None
    metadata: dict[str, Any]


class GenerateResponse(BaseModel):
    structures: list[GeneratedStructureResponse]
    checkpoint_path: str | None = None
    model_version: str
    model_id: str | None = None
    load_time: float
    inference_time: float
    metrics: dict[str, Any]


class ModelRegistryEntry(BaseModel):
    model_id: str
    checkpoint_path: str
    dataset: str
    metrics: dict[str, Any]
    model_version: str


class ModelsListResponse(BaseModel):
    models: list[ModelRegistryEntry]
    active_model_id: str | None = None
    active_checkpoint_path: str | None = None


class ModelLoadRequest(BaseModel):
    checkpoint: str


class ModelLoadResponse(BaseModel):
    model_id: str
    checkpoint_path: str
    load_time: float
    model_version: str
    dataset: str
    metrics: dict[str, Any]
    cached: bool
