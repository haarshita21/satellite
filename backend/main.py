from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles

from .analytics import (
    build_approved_monthly_series,
    load_monthly_clean_series,
    load_observations,
)
from .assets import (
    get_asset_availability,
    get_or_build_frame_image,
    get_or_build_mask_overlay,
)
from .forecasting import fit_and_forecast, load_existing_model_comparison
from .ingestion import ingest_new_landfill
from .registry import ensure_bandhwari_registered, get_landfill_raw, list_landfills_raw

app = FastAPI(title="GeoMonitor API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def on_startup() -> None:
    ensure_bandhwari_registered()


@app.get("/api/health")
def health() -> Dict[str, str]:
    return {"status": "ok"}


@app.get("/api/landfills")
def list_landfills() -> List[Dict[str, Any]]:
    ensure_bandhwari_registered()
    rows = list_landfills_raw()
    result: List[Dict[str, Any]] = []
    for lf in rows:
        obs, _ = load_observations(lf)
        img_stems, msk_stems = get_asset_availability(lf)
        latest = obs[-1] if obs else None
        first = obs[0] if obs else None
        peak = max((o["area_ha"] for o in obs), default=None)
        result.append(
            {
                "id": lf["id"],
                "name": lf["name"],
                "city": lf["city"],
                "state": lf["state"],
                "latitude": lf["latitude"],
                "longitude": lf["longitude"],
                "observation_count": len(obs),
                "has_imagery": len(img_stems) > 0,
                "has_masks": len(msk_stems) > 0,
                "first_date": first["observation_date"] if first else None,
                "first_ym": first["ym"] if first else None,
                "latest_date": latest["observation_date"] if latest else None,
                "latest_ym": latest["ym"] if latest else None,
                "latest_area_ha": latest["area_ha"] if latest else None,
                "latest_area_m2": latest["area_m2"] if latest else None,
                "peak_area_ha": peak,
            }
        )
    return result


@app.get("/api/landfills/{landfill_id}")
def get_landfill_detail(landfill_id: str) -> Dict[str, Any]:
    lf = get_landfill_raw(landfill_id)
    if not lf:
        raise HTTPException(status_code=404, detail="Landfill not found")

    obs, warnings = load_observations(lf)
    img_stems, msk_stems = get_asset_availability(lf)
    for o in obs:
        stem_l = o["stem"].lower()
        o["has_image"] = stem_l in img_stems
        o["has_mask"] = stem_l in msk_stems
        o["image_url"] = f"/api/landfills/{landfill_id}/frames/{o['stem']}" if o["has_image"] else None
        o["mask_url"] = f"/api/landfills/{landfill_id}/masks/{o['stem']}" if o["has_mask"] else None

    monthly_approved = build_approved_monthly_series(obs)
    monthly_clean = load_monthly_clean_series(lf.get("monthly_clean_csv"))

    return {
        "id": lf["id"],
        "name": lf["name"],
        "city": lf["city"],
        "state": lf["state"],
        "latitude": lf["latitude"],
        "longitude": lf["longitude"],
        "has_imagery": len(img_stems) > 0,
        "has_masks": len(msk_stems) > 0,
        "has_monthly_clean": len(monthly_clean) > 0,
        "observations": obs,
        "monthly_approved": monthly_approved,
        "monthly_clean": monthly_clean,
        "warnings": warnings,
    }


@app.get("/api/landfills/{landfill_id}/forecast")
def get_landfill_forecast(
    landfill_id: str,
    series: str = Query("approved", pattern="^(approved|monthly_clean)$"),
) -> Dict[str, Any]:
    lf = get_landfill_raw(landfill_id)
    if not lf:
        raise HTTPException(status_code=404, detail="Landfill not found")

    if series == "monthly_clean":
        clean_series = load_monthly_clean_series(lf.get("monthly_clean_csv"))
        if not clean_series:
            raise HTTPException(status_code=404, detail="Monthly clean dataset not available for this landfill")
        result = fit_and_forecast(clean_series, source_label="bandhwari_monthly_clean")
        existing = load_existing_model_comparison(lf.get("model_comparison_csv"))
        if existing:
            result["existing_model_comparison"] = existing
            result["existing_model_comparison_note"] = (
                "Pre-supplied model comparison table from bandhwari_model_comparison.csv "
                "(evaluated on the pre-2022/cleaned analytical series)."
            )
        return result

    obs, _ = load_observations(lf)
    monthly_approved = build_approved_monthly_series(obs)
    result = fit_and_forecast(monthly_approved, source_label="approved_monthly_median")
    existing = load_existing_model_comparison(lf.get("model_comparison_csv"))
    if existing:
        result["existing_model_comparison"] = existing
        result["existing_model_comparison_note"] = (
            "Pre-supplied model comparison table from bandhwari_model_comparison.csv "
            "is preserved separately and does not correspond to the approved-frame median series."
        )
    return result


@app.get("/api/landfills/{landfill_id}/frames/{stem}")
def get_frame_image(landfill_id: str, stem: str) -> FileResponse:
    lf = get_landfill_raw(landfill_id)
    if not lf:
        raise HTTPException(status_code=404, detail="Landfill not found")
    path = get_or_build_frame_image(lf, stem)
    if not path or not path.exists():
        raise HTTPException(status_code=404, detail="Satellite frame not found")
    return FileResponse(path, media_type="image/jpeg", headers={"Cache-Control": "public, max-age=86400"})


@app.get("/api/landfills/{landfill_id}/masks/{stem}")
def get_mask_image(landfill_id: str, stem: str) -> FileResponse:
    lf = get_landfill_raw(landfill_id)
    if not lf:
        raise HTTPException(status_code=404, detail="Landfill not found")
    path = get_or_build_mask_overlay(lf, stem)
    if not path or not path.exists():
        raise HTTPException(status_code=404, detail="Segmentation mask not found")
    return FileResponse(path, media_type="image/png", headers={"Cache-Control": "public, max-age=86400"})


@app.post("/api/landfills")
async def create_landfill(
    name: str = Form(...),
    state: str = Form(...),
    city: str = Form(...),
    latitude: float = Form(...),
    longitude: float = Form(...),
    areas_csv: UploadFile = File(...),
    images_zip: Optional[UploadFile] = File(None),
    masks_zip: Optional[UploadFile] = File(None),
    metadata_csv: Optional[UploadFile] = File(None),
    scale_config_json: Optional[UploadFile] = File(None),
    model_comparison_csv: Optional[UploadFile] = File(None),
) -> Dict[str, Any]:
    try:
        return await ingest_new_landfill(
            name=name,
            state=state,
            city=city,
            latitude=latitude,
            longitude=longitude,
            areas_csv=areas_csv,
            images_zip=images_zip,
            masks_zip=masks_zip,
            metadata_csv=metadata_csv,
            scale_config_json=scale_config_json,
            model_comparison_csv=model_comparison_csv,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Ingestion failed: {e}")


@app.get("/api/template/areas.csv")
def download_csv_template() -> PlainTextResponse:
    csv_body = (
        "landfill_id,filename,observation_date,area_m2,area_ha,status,instance\n"
        "example-site,1-20.jpg,2020-01-15,24500.00,2.4500,saved,1\n"
        "example-site,6-20.jpg,2020-06-15,28900.00,2.8900,saved,1\n"
        "example-site,1-21.jpg,2021-01-15,34100.00,3.4100,saved,1\n"
        "example-site,8-21.jpg,2021-08-15,41200.00,4.1200,saved,1\n"
        "example-site,3-22.jpg,2022-03-15,47800.00,4.7800,saved,1\n"
    )
    return PlainTextResponse(
        content=csv_body,
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=landfill_areas_template.csv"},
    )


FRONTEND_DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"
if FRONTEND_DIST.exists():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIST), html=True), name="frontend")
