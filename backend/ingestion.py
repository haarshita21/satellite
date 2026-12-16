import json
import re
import shutil
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import UploadFile

from .analytics import build_approved_monthly_series, load_observations
from .config import UPLOADS_DIR
from .forecasting import fit_and_forecast
from .registry import get_landfill_raw, upsert_landfill


def _slugify(name: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return slug or "landfill"


def _unique_id(name: str) -> str:
    base = _slugify(name)
    candidate = base
    counter = 2
    while get_landfill_raw(candidate) is not None:
        candidate = f"{base}-{counter}"
        counter += 1
    return candidate


async def _save_upload(upload: UploadFile, dest: Path) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    with dest.open("wb") as f:
        while True:
            chunk = await upload.read(1024 * 1024)
            if not chunk:
                break
            f.write(chunk)
    return dest


def _validate_zip_file(path: Path, label: str) -> List[str]:
    warnings: List[str] = []
    if not zipfile.is_zipfile(path):
        raise ValueError(f"{label} is not a valid ZIP archive.")
    with zipfile.ZipFile(path, "r") as zf:
        bad = zf.testzip()
        if bad is not None:
            raise ValueError(f"{label} contains corrupted entry: {bad}")
        for member in zf.namelist():
            mp = Path(member)
            if mp.is_absolute() or ".." in mp.parts:
                raise ValueError(f"{label} contains unsafe path: {member}")
        if len(zf.namelist()) == 0:
            warnings.append(f"{label} archive is empty.")
    return warnings


async def ingest_new_landfill(
    name: str,
    state: str,
    city: str,
    latitude: float,
    longitude: float,
    areas_csv: UploadFile,
    images_zip: Optional[UploadFile] = None,
    masks_zip: Optional[UploadFile] = None,
    metadata_csv: Optional[UploadFile] = None,
    scale_config_json: Optional[UploadFile] = None,
    model_comparison_csv: Optional[UploadFile] = None,
) -> Dict[str, Any]:
    if not (-90.0 <= latitude <= 90.0) or not (-180.0 <= longitude <= 180.0):
        raise ValueError("Latitude must be in [-90, 90] and longitude in [-180, 180].")

    landfill_id = _unique_id(name)
    target_dir = UPLOADS_DIR / landfill_id
    target_dir.mkdir(parents=True, exist_ok=True)
    warnings: List[str] = []

    try:
        areas_path = await _save_upload(areas_csv, target_dir / "areas.csv")
        images_path = (
            await _save_upload(images_zip, target_dir / "images.zip")
            if images_zip and images_zip.filename
            else None
        )
        masks_path = (
            await _save_upload(masks_zip, target_dir / "masks.zip")
            if masks_zip and masks_zip.filename
            else None
        )
        meta_path = (
            await _save_upload(metadata_csv, target_dir / "metadata.csv")
            if metadata_csv and metadata_csv.filename
            else None
        )
        scale_path = (
            await _save_upload(scale_config_json, target_dir / "scale_config.json")
            if scale_config_json and scale_config_json.filename
            else None
        )
        model_cmp_path = (
            await _save_upload(model_comparison_csv, target_dir / "model_comparison.csv")
            if model_comparison_csv and model_comparison_csv.filename
            else None
        )

        if images_path:
            warnings.extend(_validate_zip_file(images_path, "Satellite images ZIP"))
        if masks_path:
            warnings.extend(_validate_zip_file(masks_path, "Segmentation masks ZIP"))
        if scale_path:
            with scale_path.open("r", encoding="utf-8") as f:
                json.load(f)

        record = {
            "id": landfill_id,
            "name": name.strip(),
            "city": city.strip(),
            "state": state.strip(),
            "latitude": float(latitude),
            "longitude": float(longitude),
            "areas_csv": str(areas_path),
            "monthly_clean_csv": None,
            "model_comparison_csv": str(model_cmp_path) if model_cmp_path else None,
            "metadata_csv": str(meta_path) if meta_path else None,
            "scale_config_json": str(scale_path) if scale_path else None,
            "images_zip": str(images_path) if images_path else None,
            "masks_zip": str(masks_path) if masks_path else None,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }

        observations, obs_warnings = load_observations(record)
        warnings.extend(obs_warnings)
        if not observations:
            raise ValueError("No valid observations with positive area were found in the uploaded CSV.")

        if not images_path:
            warnings.append("No satellite imagery ZIP provided; analytics and forecasting are enabled without imagery.")

        monthly_series = build_approved_monthly_series(observations)
        forecast = fit_and_forecast(monthly_series, source_label="approved_monthly_median")

        upsert_landfill(record)
        return {
            "landfill_id": landfill_id,
            "name": record["name"],
            "observation_count": len(observations),
            "forecast_sufficient": forecast.get("sufficient_data", False),
            "selected_model": forecast.get("selected_model"),
            "warnings": warnings,
        }
    except Exception:
        shutil.rmtree(target_dir, ignore_errors=True)
        raise
