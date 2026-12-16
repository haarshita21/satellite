from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "data"
CACHE_DIR = DATA_DIR / "cache"
UPLOADS_DIR = DATA_DIR / "uploads"
DB_PATH = DATA_DIR / "registry.db"

# Ensure internal app directories exist (never touching original root datasets)
DATA_DIR.mkdir(parents=True, exist_ok=True)
CACHE_DIR.mkdir(parents=True, exist_ok=True)
UPLOADS_DIR.mkdir(parents=True, exist_ok=True)

BANDHWARI_DEFAULTS = {
    "id": "bandhwari",
    "name": "Bandhwari Landfill",
    "city": "Gurugram",
    "state": "Haryana",
    "latitude": 28.4046,
    "longitude": 77.2692,
    "areas_csv": str(ROOT_DIR / "bandhwari_approved_areas.csv"),
    "monthly_clean_csv": str(ROOT_DIR / "bandhwari_monthly_clean.csv"),
    "model_comparison_csv": str(ROOT_DIR / "bandhwari_model_comparison.csv"),
    "metadata_csv": str(ROOT_DIR / "metadata.csv"),
    "scale_config_json": str(ROOT_DIR / "scale_config.json"),
    "images_zip": str(ROOT_DIR / "bandhwari landfill.zip"),
    "masks_zip": str(ROOT_DIR / "approved_masks-20261216T154809Z-1-001.zip"),
}

DISPLAY_MAX_WIDTH = 2048
ALLOWED_IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp"}
ALLOWED_MASK_EXTS = {".png", ".jpg", ".jpeg"}
