import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from .config import BANDHWARI_DEFAULTS, DB_PATH


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with get_conn() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS landfills (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                city TEXT NOT NULL,
                state TEXT NOT NULL,
                latitude REAL NOT NULL,
                longitude REAL NOT NULL,
                areas_csv TEXT NOT NULL,
                monthly_clean_csv TEXT,
                model_comparison_csv TEXT,
                metadata_csv TEXT,
                scale_config_json TEXT,
                images_zip TEXT,
                masks_zip TEXT,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.commit()


def ensure_bandhwari_registered() -> None:
    init_db()
    with get_conn() as conn:
        row = conn.execute(
            "SELECT id FROM landfills WHERE id = ?", (BANDHWARI_DEFAULTS["id"],)
        ).fetchone()
        if row is None:
            conn.execute(
                """
                INSERT INTO landfills (
                    id, name, city, state, latitude, longitude,
                    areas_csv, monthly_clean_csv, model_comparison_csv,
                    metadata_csv, scale_config_json, images_zip, masks_zip, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    BANDHWARI_DEFAULTS["id"],
                    BANDHWARI_DEFAULTS["name"],
                    BANDHWARI_DEFAULTS["city"],
                    BANDHWARI_DEFAULTS["state"],
                    BANDHWARI_DEFAULTS["latitude"],
                    BANDHWARI_DEFAULTS["longitude"],
                    BANDHWARI_DEFAULTS["areas_csv"],
                    BANDHWARI_DEFAULTS["monthly_clean_csv"],
                    BANDHWARI_DEFAULTS["model_comparison_csv"],
                    BANDHWARI_DEFAULTS["metadata_csv"],
                    BANDHWARI_DEFAULTS["scale_config_json"],
                    BANDHWARI_DEFAULTS["images_zip"],
                    BANDHWARI_DEFAULTS["masks_zip"],
                    datetime.now(timezone.utc).isoformat(),
                ),
            )
            conn.commit()


def list_landfills_raw() -> List[Dict[str, Any]]:
    init_db()
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM landfills ORDER BY created_at ASC").fetchall()
        return [dict(r) for r in rows]


def get_landfill_raw(landfill_id: str) -> Optional[Dict[str, Any]]:
    init_db()
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM landfills WHERE id = ?", (landfill_id,)).fetchone()
        return dict(row) if row else None


def upsert_landfill(record: Dict[str, Any]) -> None:
    init_db()
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO landfills (
                id, name, city, state, latitude, longitude,
                areas_csv, monthly_clean_csv, model_comparison_csv,
                metadata_csv, scale_config_json, images_zip, masks_zip, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                name=excluded.name,
                city=excluded.city,
                state=excluded.state,
                latitude=excluded.latitude,
                longitude=excluded.longitude,
                areas_csv=excluded.areas_csv,
                monthly_clean_csv=excluded.monthly_clean_csv,
                model_comparison_csv=excluded.model_comparison_csv,
                metadata_csv=excluded.metadata_csv,
                scale_config_json=excluded.scale_config_json,
                images_zip=excluded.images_zip,
                masks_zip=excluded.masks_zip
            """,
            (
                record["id"],
                record["name"],
                record["city"],
                record["state"],
                record["latitude"],
                record["longitude"],
                record["areas_csv"],
                record.get("monthly_clean_csv"),
                record.get("model_comparison_csv"),
                record.get("metadata_csv"),
                record.get("scale_config_json"),
                record.get("images_zip"),
                record.get("masks_zip"),
                record.get("created_at") or datetime.now(timezone.utc).isoformat(),
            ),
        )
        conn.commit()


def load_scale_config(scale_config_path: Optional[str]) -> Optional[Dict[str, Any]]:
    if not scale_config_path:
        return None
    p = Path(scale_config_path)
    if not p.exists():
        return None
    with p.open("r", encoding="utf-8") as f:
        return json.load(f)
