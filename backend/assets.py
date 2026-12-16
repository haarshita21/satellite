import io
import zipfile
from pathlib import Path
from typing import Any, Dict, Optional, Set, Tuple

import numpy as np
from PIL import Image, ImageFilter

from .config import ALLOWED_IMAGE_EXTS, ALLOWED_MASK_EXTS, CACHE_DIR, DISPLAY_MAX_WIDTH


def _safe_zip_index(zip_path: Optional[str], allowed_exts: Set[str]) -> Dict[str, str]:
    """Map lowercase filename stem -> archive member path safely."""
    if not zip_path:
        return {}
    p = Path(zip_path)
    if not p.exists():
        return {}
    index: Dict[str, str] = {}
    with zipfile.ZipFile(p, "r") as zf:
        for member in zf.namelist():
            if member.endswith("/") or "__MACOSX" in member:
                continue
            member_path = Path(member)
            # Zip-slip guard: reject absolute or parent-traversal paths
            if member_path.is_absolute() or ".." in member_path.parts:
                continue
            if member_path.suffix.lower() in allowed_exts:
                index[member_path.stem.lower()] = member
    return index


def get_asset_availability(landfill: Dict[str, Any]) -> Tuple[Set[str], Set[str]]:
    img_idx = _safe_zip_index(landfill.get("images_zip"), ALLOWED_IMAGE_EXTS)
    msk_idx = _safe_zip_index(landfill.get("masks_zip"), ALLOWED_MASK_EXTS)
    return set(img_idx.keys()), set(msk_idx.keys())


def get_or_build_frame_image(landfill: Dict[str, Any], stem: str) -> Optional[Path]:
    """Return path to cached display-resolution JPEG for the given observation stem."""
    cache_dir = CACHE_DIR / landfill["id"] / "frames"
    cache_dir.mkdir(parents=True, exist_ok=True)
    out_path = cache_dir / f"{stem}.jpg"
    if out_path.exists():
        return out_path

    img_idx = _safe_zip_index(landfill.get("images_zip"), ALLOWED_IMAGE_EXTS)
    member = img_idx.get(stem.lower())
    if not member:
        return None

    with zipfile.ZipFile(landfill["images_zip"], "r") as zf:
        raw = zf.read(member)

    with Image.open(io.BytesIO(raw)) as im:
        im = im.convert("RGB")
        w, h = im.size
        if w > DISPLAY_MAX_WIDTH:
            new_h = int(round(h * (DISPLAY_MAX_WIDTH / w)))
            im = im.resize((DISPLAY_MAX_WIDTH, new_h), Image.Resampling.LANCZOS)
        im.save(out_path, format="JPEG", quality=88, optimize=True)

    return out_path


def get_or_build_mask_overlay(landfill: Dict[str, Any], stem: str) -> Optional[Path]:
    """
    Return path to cached RGBA PNG mask overlay:
    - Translucent emerald fill (#00E676 @ ~27% alpha)
    - Crisp brighter boundary (#39FF88 @ ~92% alpha)
    """
    cache_dir = CACHE_DIR / landfill["id"] / "masks"
    cache_dir.mkdir(parents=True, exist_ok=True)
    out_path = cache_dir / f"{stem}.png"
    if out_path.exists():
        return out_path

    msk_idx = _safe_zip_index(landfill.get("masks_zip"), ALLOWED_MASK_EXTS)
    member = msk_idx.get(stem.lower())
    if not member:
        return None

    with zipfile.ZipFile(landfill["masks_zip"], "r") as zf:
        raw = zf.read(member)

    with Image.open(io.BytesIO(raw)) as im:
        gray = im.convert("L")
        binary = gray.point(lambda p: 255 if p > 127 else 0, mode="L")
        # Compute 3x3 erosion to extract crisp 1-2px inner boundary
        eroded = binary.filter(ImageFilter.MinFilter(5))
        b_arr = np.array(binary) > 0
        e_arr = np.array(eroded) > 0
        edge_arr = b_arr & (~e_arr)
        fill_arr = b_arr & e_arr

        h, w = b_arr.shape
        rgba = np.zeros((h, w, 4), dtype=np.uint8)
        # Translucent green fill: #00E676
        rgba[fill_arr] = [0, 230, 118, 72]
        # Brighter boundary: #39FF88
        rgba[edge_arr] = [57, 255, 136, 235]

        out_img = Image.fromarray(rgba, mode="RGBA")
        out_img.save(out_path, format="PNG", optimize=True)

    return out_path
