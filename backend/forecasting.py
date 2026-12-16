import math
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd
from scipy.optimize import curve_fit


def _linear(t: np.ndarray, a: float, b: float) -> np.ndarray:
    return a + b * t


def _logistic_3p(t: np.ndarray, K: float, r: float, tm: float) -> np.ndarray:
    z = np.clip(-r * (t - tm), -60.0, 60.0)
    return K / (1.0 + np.exp(z))


def _gompertz_3p(t: np.ndarray, K: float, r: float, tm: float) -> np.ndarray:
    z = np.clip(-r * (t - tm), -60.0, 60.0)
    inner = np.clip(-np.exp(z), -60.0, 60.0)
    return K * np.exp(inner)


def _power_law_3p(t: np.ndarray, a: float, b: float, c: float) -> np.ndarray:
    return a * np.power(np.maximum(t, 0.0) + 0.05, b) + c


def _logistic_4p(t: np.ndarray, A0: float, K: float, r: float, tm: float) -> np.ndarray:
    z = np.clip(-r * (t - tm), -60.0, 60.0)
    return A0 + (K - A0) / (1.0 + np.exp(z))


def _gompertz_4p(t: np.ndarray, A0: float, K: float, r: float, tm: float) -> np.ndarray:
    z = np.clip(-r * (t - tm), -60.0, 60.0)
    inner = np.clip(-np.exp(z), -60.0, 60.0)
    return A0 + (K - A0) * np.exp(inner)


def _piecewise_linear_4p(t: np.ndarray, a: float, b1: float, b2: float, tb: float) -> np.ndarray:
    return a + b1 * np.minimum(t, tb) + b2 * np.maximum(0.0, t - tb)


def _metrics(y: np.ndarray, y_hat: np.ndarray, k: int) -> Dict[str, float]:
    n = len(y)
    resid = y - y_hat
    rss = float(np.sum(resid ** 2))
    rmse = float(np.sqrt(rss / n))
    ss_tot = float(np.sum((y - np.mean(y)) ** 2))
    r2 = 1.0 - (rss / ss_tot) if ss_tot > 1e-12 else 0.0
    eps = 1e-12
    aic = n * math.log(max(rss / n, eps)) + 2.0 * k
    aicc = aic + (2.0 * k * (k + 1.0)) / (n - k - 1.0) if (n - k - 1) > 0 else float("inf")
    bic = n * math.log(max(rss / n, eps)) + k * math.log(n)
    return {"rmse": rmse, "r2": r2, "aic": aic, "aicc": aicc, "bic": bic}


def _format_params(names: List[str], vals: np.ndarray) -> str:
    return ", ".join(f"{name}={val:.3f}" for name, val in zip(names, vals))


def fit_and_forecast(
    series: List[Dict[str, Any]],
    source_label: str = "approved_monthly_median",
) -> Dict[str, Any]:
    """
    Fit candidate growth models on a chronological time-series of {date, t_years, area_ha}
    and return model comparisons, fitted curve, and 1y/3y/5y forecasts.
    """
    generated_at = datetime.now(timezone.utc).isoformat()
    if len(series) < 5:
        return {
            "sufficient_data": False,
            "message": "Insufficient historical data for reliable forecasting",
            "source_label": source_label,
            "generated_at": generated_at,
            "n_points": len(series),
        }

    t = np.array([float(p["t_years"]) for p in series], dtype=float)
    y = np.array([float(p["area_ha"]) for p in series], dtype=float)
    t_span = float(t[-1] - t[0])
    if t_span < 0.25 or len(np.unique(t)) < 4:
        return {
            "sufficient_data": False,
            "message": "Insufficient historical data for reliable forecasting",
            "source_label": source_label,
            "generated_at": generated_at,
            "n_points": len(series),
        }

    n = len(t)
    y_min, y_max = float(np.min(y)), float(np.max(y))
    y_first, y_last = float(y[0]), float(y[-1])
    t_mid = float(np.median(t))
    slope_est = (y_last - y_first) / max(t_span, 0.1)

    candidates: List[Tuple[str, int, Callable, List[float], Tuple[List[float], List[float]], List[str]]] = [
        (
            "Linear (2P)",
            2,
            _linear,
            [y_first, slope_est],
            ([-100.0, -50.0], [1000.0, 100.0]),
            ["a", "b"],
        ),
        (
            "Logistic (3P)",
            3,
            _logistic_3p,
            [max(y_max * 1.4, y_first + 1.0), 0.2, t_mid],
            ([y_max * 0.6, 0.005, -20.0], [max(y_max * 10.0, 50.0), 5.0, t[-1] + 30.0]),
            ["K", "r", "tm"],
        ),
        (
            "Gompertz (3P)",
            3,
            _gompertz_3p,
            [max(y_max * 1.6, y_first + 1.0), 0.12, t_mid],
            ([y_max * 0.6, 0.005, -20.0], [max(y_max * 12.0, 80.0), 5.0, t[-1] + 30.0]),
            ["K", "r", "tm"],
        ),
        (
            "Power-Law (3P)",
            3,
            _power_law_3p,
            [max(slope_est, 0.5), 0.5, y_first],
            ([-100.0, 0.01, -100.0], [200.0, 3.0, 500.0]),
            ["a", "b", "c"],
        ),
    ]

    if n >= 7:
        candidates.extend(
            [
                (
                    "Logistic + Baseline (4P)",
                    4,
                    _logistic_4p,
                    [max(0.0, y_first * 0.8), max(y_max * 1.4, y_first + 1.0), 0.2, t_mid],
                    ([0.0, y_max * 0.6, 0.005, -20.0], [y_max, max(y_max * 10.0, 50.0), 5.0, t[-1] + 30.0]),
                    ["A0", "K", "r", "tm"],
                ),
                (
                    "Gompertz + Baseline (4P)",
                    4,
                    _gompertz_4p,
                    [max(0.0, y_first * 0.8), max(y_max * 1.6, y_first + 1.0), 0.12, t_mid],
                    ([0.0, y_max * 0.6, 0.005, -20.0], [y_max, max(y_max * 12.0, 80.0), 5.0, t[-1] + 30.0]),
                    ["A0", "K", "r", "tm"],
                ),
                (
                    "Piecewise Linear (4P)",
                    4,
                    _piecewise_linear_4p,
                    [y_first, slope_est, slope_est, t_mid],
                    ([-100.0, -50.0, -50.0, t[1]], [500.0, 100.0, 100.0, t[-2]]),
                    ["a", "b1", "b2", "tb"],
                ),
            ]
        )

    # Chronological holdout split when n >= 8
    split_idx = max(5, int(math.floor(n * 0.8))) if n >= 8 else None

    fitted_models: List[Dict[str, Any]] = []
    for name, k, fn, p0, bounds, param_names in candidates:
        if n - k - 1 <= 0:
            continue
        try:
            popt, _ = curve_fit(fn, t, y, p0=p0, bounds=bounds, maxfev=12000)
            y_hat = fn(t, *popt)
            if not np.all(np.isfinite(y_hat)):
                continue
            m = _metrics(y, y_hat, k)

            cv_rmse: Optional[float] = None
            if split_idx is not None and split_idx - k - 1 > 0:
                try:
                    popt_tr, _ = curve_fit(
                        fn, t[:split_idx], y[:split_idx], p0=popt, bounds=bounds, maxfev=8000
                    )
                    y_val_hat = fn(t[split_idx:], *popt_tr)
                    if np.all(np.isfinite(y_val_hat)):
                        cv_rmse = float(np.sqrt(np.mean((y[split_idx:] - y_val_hat) ** 2)))
                except Exception:
                    cv_rmse = None

            fitted_models.append(
                {
                    "model": name,
                    "k": k,
                    "fn": fn,
                    "popt": popt,
                    "rmse": round(m["rmse"], 4),
                    "cv_rmse": round(cv_rmse, 4) if cv_rmse is not None else None,
                    "r2": round(m["r2"], 4),
                    "aic": round(m["aic"], 3),
                    "aicc": round(m["aicc"], 3),
                    "bic": round(m["bic"], 3),
                    "parameters": _format_params(param_names, popt),
                }
            )
        except Exception:
            continue

    if not fitted_models:
        return {
            "sufficient_data": False,
            "message": "Insufficient historical data for reliable forecasting",
            "source_label": source_label,
            "generated_at": generated_at,
            "n_points": n,
        }

    min_aicc = min(m["aicc"] for m in fitted_models)
    min_bic = min(m["bic"] for m in fitted_models)
    raw_weights = [math.exp(-0.5 * (m["aicc"] - min_aicc)) for m in fitted_models]
    sum_w = sum(raw_weights) or 1.0
    for m, w in zip(fitted_models, raw_weights):
        m["delta_aicc"] = round(m["aicc"] - min_aicc, 3)
        m["delta_bic"] = round(m["bic"] - min_bic, 3)
        m["akaike_weight"] = round(w / sum_w, 4)

    fitted_models.sort(key=lambda m: m["aicc"])
    best = fitted_models[0]
    best_fn = best["fn"]
    best_popt = best["popt"]

    # Historical fitted values
    y_fit = best_fn(t, *best_popt)
    residuals = y - y_fit
    sigma = float(np.sqrt(np.sum(residuals ** 2) / max(n - best["k"], 1)))

    fitted_series = [
        {
            "ym": series[i]["ym"],
            "date": series[i]["date"],
            "t_years": series[i]["t_years"],
            "fitted_ha": round(float(y_fit[i]), 4),
        }
        for i in range(n)
    ]

    last_date = date.fromisoformat(series[-1]["date"])
    t_last = float(t[-1])
    last_obs_ha = float(y[-1])

    # Generate smooth quarterly forecast points up to +5 years
    forecast_points: List[Dict[str, Any]] = []
    for step_q in range(0, 21):
        dt_yrs = step_q * 0.25
        t_future = t_last + dt_yrs
        pred_ha = max(0.0, float(best_fn(np.array([t_future]), *best_popt)[0]))
        # Uncertainty grows gently with forecast horizon relative to observed span
        se = sigma * math.sqrt(1.0 + 1.0 / n + (dt_yrs / max(t_span, 1.0)) ** 1.4)
        ci_half = 1.96 * se
        f_date = last_date + timedelta(days=int(round(dt_yrs * 365.25)))
        forecast_points.append(
            {
                "date": f_date.isoformat(),
                "ym": f_date.strftime("%Y-%m"),
                "t_years": round(t_future, 4),
                "horizon_years": round(dt_yrs, 2),
                "predicted_ha": round(pred_ha, 4),
                "predicted_m2": round(pred_ha * 10000.0, 2),
                "lower_95_ha": round(max(0.0, pred_ha - ci_half), 4),
                "upper_95_ha": round(pred_ha + ci_half, 4),
            }
        )

    horizons = []
    for h_yr in (1, 3, 5):
        pt = next((p for p in forecast_points if abs(p["horizon_years"] - h_yr) < 0.05), None)
        if pt:
            pct_vs_latest = ((pt["predicted_ha"] - last_obs_ha) / last_obs_ha * 100.0) if last_obs_ha > 0 else 0.0
            horizons.append(
                {
                    "horizon_years": h_yr,
                    "target_date": pt["date"],
                    "predicted_ha": pt["predicted_ha"],
                    "predicted_m2": pt["predicted_m2"],
                    "lower_95_ha": pt["lower_95_ha"],
                    "upper_95_ha": pt["upper_95_ha"],
                    "pct_change_vs_latest": round(pct_vs_latest, 2),
                }
            )

    comparison_table = [
        {k_col: v_col for k_col, v_col in m.items() if k_col not in ("fn", "popt")}
        for m in fitted_models
    ]

    return {
        "sufficient_data": True,
        "source_label": source_label,
        "generated_at": generated_at,
        "n_points": n,
        "selected_model": best["model"],
        "metrics": {
            "rmse_ha": best["rmse"],
            "cv_rmse_ha": best["cv_rmse"],
            "r2": best["r2"],
            "aicc": best["aicc"],
            "bic": best["bic"],
            "parameters": best["parameters"],
        },
        "horizons": horizons,
        "fitted_series": fitted_series,
        "forecast_series": forecast_points,
        "model_comparison": comparison_table,
    }


def load_existing_model_comparison(csv_path: Optional[str]) -> Optional[List[Dict[str, Any]]]:
    if not csv_path:
        return None
    p = Path(csv_path)
    if not p.exists():
        return None
    df = pd.read_csv(p)
    return df.to_dict(orient="records")
