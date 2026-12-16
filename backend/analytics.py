import math
import re
from datetime import date
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd

from .registry import load_scale_config


def _safe_float(val: Any) -> Optional[float]:
    if val is None or (isinstance(val, float) and math.isnan(val)):
        return None
    try:
        f = float(val)
        return None if math.isnan(f) or math.isinf(f) else f
    except (TypeError, ValueError):
        return None


def _parse_instance_from_filename(filename: str) -> int:
    stem = Path(filename).stem
    parts = stem.split("-")
    if len(parts) >= 3 and parts[-1].isdigit():
        return int(parts[-1])
    return 1


def _parse_date_fields(row: pd.Series) -> Tuple[int, int, str, str]:
    """Return (year, month, ym, iso_date)."""
    obs_date = row.get("observation_date")
    if pd.notna(obs_date) and str(obs_date).strip():
        s = str(obs_date).strip()
        try:
            dt = pd.to_datetime(s)
            return int(dt.year), int(dt.month), f"{dt.year:04d}-{dt.month:02d}", dt.strftime("%Y-%m-%d")
        except Exception:
            pass

    ym_val = row.get("ym")
    if pd.notna(ym_val) and str(ym_val).strip():
        m = re.match(r"^(\d{4})-(\d{1,2})", str(ym_val).strip())
        if m:
            y, mo = int(m.group(1)), int(m.group(2))
            return y, mo, f"{y:04d}-{mo:02d}", f"{y:04d}-{mo:02d}-15"

    y_val = row.get("year")
    m_val = row.get("month")
    if pd.notna(y_val) and pd.notna(m_val):
        y, mo = int(y_val), int(m_val)
        return y, mo, f"{y:04d}-{mo:02d}", f"{y:04d}-{mo:02d}-15"

    raise ValueError("Observation row missing valid date/year/month fields")


def load_metadata_map(metadata_csv: Optional[str]) -> Dict[str, Dict[str, Any]]:
    if not metadata_csv:
        return {}
    p = Path(metadata_csv)
    if not p.exists():
        return {}
    df = pd.read_csv(p)
    result: Dict[str, Dict[str, Any]] = {}
    for _, row in df.iterrows():
        fname = str(row.get("filename", "")).strip()
        if not fname:
            continue
        align_raw = row.get("align_ok", False)
        align_ok = str(align_raw).strip().lower() in {"true", "1", "yes"}
        result[fname] = {
            "instance": int(row["instance"]) if pd.notna(row.get("instance")) else _parse_instance_from_filename(fname),
            "width": int(row["width"]) if pd.notna(row.get("width")) else None,
            "height": int(row["height"]) if pd.notna(row.get("height")) else None,
            "align_ok": align_ok,
            "align_inliers": int(row["align_inliers"]) if pd.notna(row.get("align_inliers")) else 0,
        }
    return result


def load_observations(landfill: Dict[str, Any]) -> Tuple[List[Dict[str, Any]], List[str]]:
    """
    Parse areas_csv + metadata_csv + scale_config into chronologically ordered valid observations.
    Dropped rows are excluded from valid observations (never treated as zero).
    """
    warnings: List[str] = []
    areas_path = Path(landfill["areas_csv"])
    if not areas_path.exists():
        return [], [f"Areas CSV not found: {areas_path}"]

    df = pd.read_csv(areas_path)
    df.columns = [c.strip().lower() for c in df.columns]
    meta_map = load_metadata_map(landfill.get("metadata_csv"))
    scale_cfg = load_scale_config(landfill.get("scale_config_json"))

    valid_rows: List[Dict[str, Any]] = []
    dropped_count = 0

    for idx, row in df.iterrows():
        status = str(row.get("status", "saved")).strip().lower()
        if status == "dropped":
            dropped_count += 1
            continue

        try:
            year, month, ym, iso_date = _parse_date_fields(row)
        except ValueError:
            warnings.append(f"Row {idx + 1}: skipped due to invalid date")
            continue

        area_ha = _safe_float(row.get("area_ha"))
        area_m2 = _safe_float(row.get("area_m2"))
        if area_ha is None and area_m2 is not None:
            area_ha = area_m2 / 10000.0
        elif area_m2 is None and area_ha is not None:
            area_m2 = area_ha * 10000.0

        if area_ha is None or area_m2 is None or area_ha <= 0:
            warnings.append(f"Row {idx + 1}: skipped due to missing or non-positive area")
            continue

        fname = str(row.get("filename", "")).strip() if pd.notna(row.get("filename")) else ""
        stem = Path(fname).stem if fname else f"obs-{idx + 1}"
        meta = meta_map.get(fname, {})
        instance = (
            int(row["instance"])
            if "instance" in df.columns and pd.notna(row.get("instance"))
            else meta.get("instance", _parse_instance_from_filename(fname) if fname else 1)
        )

        valid_rows.append(
            {
                "filename": fname or None,
                "stem": stem,
                "year": year,
                "month": month,
                "ym": ym,
                "observation_date": iso_date,
                "instance": instance,
                "pixels_4x": int(row["pixels_4x"]) if "pixels_4x" in df.columns and pd.notna(row.get("pixels_4x")) else None,
                "area_m2": round(float(area_m2), 2),
                "area_ha": round(float(area_ha), 4),
                "status": status,
                "width": meta.get("width"),
                "height": meta.get("height"),
                "align_ok": bool(meta.get("align_ok", False)),
                "scale_config": scale_cfg,
            }
        )

    if dropped_count > 0:
        warnings.append(f"{dropped_count} observation(s) marked 'dropped' were excluded (not treated as zero).")

    valid_rows.sort(key=lambda r: (r["observation_date"], r["year"], r["month"], r["instance"], r["stem"]))

    # Enrich with synchronized statistics
    if not valid_rows:
        return [], warnings

    first_date = date.fromisoformat(valid_rows[0]["observation_date"])
    initial_area = valid_rows[0]["area_ha"]
    running_peak = -1.0
    running_peak_date = valid_rows[0]["observation_date"]
    running_peak_ym = valid_rows[0]["ym"]

    for i, obs in enumerate(valid_rows):
        cur_date = date.fromisoformat(obs["observation_date"])
        elapsed_years = (cur_date - first_date).days / 365.25
        cur_ha = obs["area_ha"]

        if cur_ha > running_peak:
            running_peak = cur_ha
            running_peak_date = obs["observation_date"]
            running_peak_ym = obs["ym"]

        delta_initial_ha = cur_ha - initial_area
        delta_initial_pct = ((cur_ha - initial_area) / initial_area * 100.0) if initial_area > 0 else None

        if i == 0:
            delta_prev_ha = None
            delta_prev_pct = None
        else:
            prev_ha = valid_rows[i - 1]["area_ha"]
            delta_prev_ha = cur_ha - prev_ha
            delta_prev_pct = ((cur_ha - prev_ha) / prev_ha * 100.0) if prev_ha > 0 else None

        if elapsed_years >= 0.25 and initial_area > 0 and cur_ha > 0:
            cagr_pct = ((cur_ha / initial_area) ** (1.0 / elapsed_years) - 1.0) * 100.0
        else:
            cagr_pct = None

        obs["index"] = i
        obs["t_years"] = round(elapsed_years, 4)
        obs["delta_initial_ha"] = round(delta_initial_ha, 4)
        obs["delta_initial_pct"] = round(delta_initial_pct, 2) if delta_initial_pct is not None else None
        obs["delta_prev_ha"] = round(delta_prev_ha, 4) if delta_prev_ha is not None else None
        obs["delta_prev_pct"] = round(delta_prev_pct, 2) if delta_prev_pct is not None else None
        obs["peak_ha"] = round(running_peak, 4)
        obs["peak_date"] = running_peak_date
        obs["peak_ym"] = running_peak_ym
        obs["cagr_pct"] = round(cagr_pct, 2) if cagr_pct is not None else None

    return valid_rows, warnings


def build_approved_monthly_series(observations: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """
    Aggregate valid observations by month (ym) using the median of valid frames in that month.
    Preserves irregular intervals and avoids inventing missing months.
    """
    if not observations:
        return []

    by_ym: Dict[str, List[Dict[str, Any]]] = {}
    for obs in observations:
        by_ym.setdefault(obs["ym"], []).append(obs)

    series: List[Dict[str, Any]] = []
    sorted_yms = sorted(by_ym.keys())
    first_date = date.fromisoformat(f"{sorted_yms[0]}-15")
    initial_area = float(np.median([o["area_ha"] for o in by_ym[sorted_yms[0]]]))

    for ym in sorted_yms:
        frames = by_ym[ym]
        areas_ha = [o["area_ha"] for o in frames]
        med_ha = float(np.median(areas_ha))
        cur_date = date.fromisoformat(f"{ym}-15")
        t_years = (cur_date - first_date).days / 365.25
        pct_growth = ((med_ha - initial_area) / initial_area * 100.0) if initial_area > 0 else 0.0
        series.append(
            {
                "ym": ym,
                "date": f"{ym}-15",
                "t_years": round(t_years, 4),
                "area_ha": round(med_ha, 4),
                "area_m2": round(med_ha * 10000.0, 2),
                "pct_growth": round(pct_growth, 2),
                "n_frames": len(frames),
                "frame_indices": [o["index"] for o in frames],
                "primary_index": frames[0]["index"],
            }
        )
    return series


def load_monthly_clean_series(monthly_clean_csv: Optional[str]) -> List[Dict[str, Any]]:
    """Load the supplied cleaned analytical CSV separately, excluding zero/invalid rows."""
    if not monthly_clean_csv:
        return []
    p = Path(monthly_clean_csv)
    if not p.exists():
        return []

    df = pd.read_csv(p)
    df.columns = [c.strip().lower() for c in df.columns]
    rows: List[Dict[str, Any]] = []
    valid_df = df[df["area_ha"] > 0].copy() if "area_ha" in df.columns else df.copy()
    if valid_df.empty:
        return []

    initial_area = float(valid_df.iloc[0]["area_ha"])
    for _, r in valid_df.iterrows():
        area_ha = _safe_float(r.get("area_ha"))
        if area_ha is None or area_ha <= 0:
            continue
        ym = str(r.get("ym_key") or r.get("ym") or "")[:7]
        dt = str(r.get("date") or f"{ym}-15")
        t_years = _safe_float(r.get("t_years")) or 0.0
        pct_growth = ((area_ha - initial_area) / initial_area * 100.0) if initial_area > 0 else 0.0
        rows.append(
            {
                "ym": ym,
                "date": dt,
                "t_years": round(t_years, 4),
                "area_ha": round(area_ha, 4),
                "area_m2": round(area_ha * 10000.0, 2),
                "pct_growth": round(pct_growth, 2),
                "n_frames": int(r["n_frames"]) if pd.notna(r.get("n_frames")) else 1,
            }
        )
    return rows
