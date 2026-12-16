import React, { useEffect, useRef, useState } from 'react';

function useAnimatedNumber(target, duration = 260) {
  const [val, setVal] = useState(target ?? 0);
  const prevRef = useRef(target ?? 0);

  useEffect(() => {
    if (target == null) return;
    const startVal = prevRef.current;
    const endVal = target;
    if (startVal === endVal) return;

    let rafId;
    const startTime = performance.now();
    const tick = (now) => {
      const p = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setVal(startVal + (endVal - startVal) * eased);
      if (p < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        prevRef.current = endVal;
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [target, duration]);

  return target == null ? null : val;
}

function formatSigned(val, decimals = 2, suffix = '') {
  if (val == null) return '—';
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(decimals)}${suffix}`;
}

export default function AnalyticsSidebar({ observation }) {
  const areaHa = useAnimatedNumber(observation?.area_ha);
  const areaM2 = useAnimatedNumber(observation?.area_m2);
  const deltaInitHa = useAnimatedNumber(observation?.delta_initial_ha);
  const deltaInitPct = useAnimatedNumber(observation?.delta_initial_pct);
  const deltaPrevHa = useAnimatedNumber(observation?.delta_prev_ha);
  const deltaPrevPct = useAnimatedNumber(observation?.delta_prev_pct);
  const peakHa = useAnimatedNumber(observation?.peak_ha);

  const deltaColor = (v) => {
    if (v == null || Math.abs(v) < 1e-6) return 'var(--text-primary)';
    return v > 0 ? 'var(--critical-red)' : 'var(--accent-primary)';
  };

  const rowStyle = {
    display: 'flex',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    padding: '11px 0',
    borderBottom: '1px solid rgba(38, 53, 43, 0.55)',
  };

  return (
    <aside
      className="panel-card"
      style={{
        padding: '18px 20px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
      }}
    >
      <div>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingBottom: 12,
            borderBottom: '1px solid var(--border-subtle)',
          }}
        >
          <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.09em', color: 'var(--text-secondary)' }}>
            SURFACE FOOTPRINT
          </span>
          <span className="mono" style={{ fontSize: 11, color: 'var(--accent-primary)' }}>
            {observation ? observation.ym : '—'}
          </span>
        </div>

        {/* 1. Primary Footprint */}
        <div style={{ padding: '18px 0 14px 0', borderBottom: '1px solid var(--border-subtle)' }}>
          <div className="mono" style={{ fontSize: 34, fontWeight: 600, color: 'var(--text-primary)', lineHeight: 1.05 }}>
            {areaHa != null ? areaHa.toFixed(2) : '—'}{' '}
            <span style={{ fontSize: 14, fontWeight: 400, color: 'var(--text-secondary)' }}>ha</span>
          </div>
          <div className="mono" style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 6 }}>
            {areaM2 != null ? `${Math.round(areaM2).toLocaleString()} m²` : '—'}
          </div>
        </div>

        {/* 2. Total Change Since First Observation */}
        <div style={rowStyle}>
          <div>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>Total Change</div>
            <div style={{ fontSize: 10, color: 'rgba(139, 155, 145, 0.65)' }}>Since first observation</div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div className="mono" style={{ fontSize: 15, fontWeight: 600, color: deltaColor(observation?.delta_initial_ha) }}>
              {formatSigned(deltaInitHa, 2, ' ha')}
            </div>
            <div className="mono" style={{ fontSize: 11, color: deltaColor(observation?.delta_initial_pct) }}>
              {formatSigned(deltaInitPct, 1, '%')}
            </div>
          </div>
        </div>

        {/* 3. Change Since Previous Observation */}
        <div style={rowStyle}>
          <div>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>Step Change</div>
            <div style={{ fontSize: 10, color: 'rgba(139, 155, 145, 0.65)' }}>Vs. previous frame</div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div className="mono" style={{ fontSize: 15, fontWeight: 600, color: deltaColor(observation?.delta_prev_ha) }}>
              {observation?.delta_prev_ha != null ? formatSigned(deltaPrevHa, 2, ' ha') : 'Baseline'}
            </div>
            <div className="mono" style={{ fontSize: 11, color: deltaColor(observation?.delta_prev_pct) }}>
              {observation?.delta_prev_pct != null ? formatSigned(deltaPrevPct, 1, '%') : '—'}
            </div>
          </div>
        </div>

        {/* 4. Historical Peak */}
        <div style={rowStyle}>
          <div>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>Historical Peak</div>
            <div className="mono" style={{ fontSize: 10, color: 'rgba(139, 155, 145, 0.65)' }}>
              {observation?.peak_ym || '—'}
            </div>
          </div>
          <div className="mono" style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)' }}>
            {peakHa != null ? `${peakHa.toFixed(2)} ha` : '—'}
          </div>
        </div>

        {/* 5. Annualized Growth Rate (CAGR) */}
        <div style={{ ...rowStyle, borderBottom: 'none' }}>
          <div>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>Annualized (CAGR)</div>
            <div className="mono" style={{ fontSize: 10, color: 'rgba(139, 155, 145, 0.65)' }}>
              {observation?.t_years != null ? `${observation.t_years.toFixed(1)} yrs elapsed` : ''}
            </div>
          </div>
          <div
            className="mono"
            style={{
              fontSize: 15,
              fontWeight: 600,
              color: observation?.cagr_pct != null ? deltaColor(observation.cagr_pct) : 'var(--text-secondary)',
            }}
          >
            {observation?.cagr_pct != null ? formatSigned(observation.cagr_pct, 2, '%/yr') : 'Unavailable'}
          </div>
        </div>
      </div>

      <div style={{ fontSize: 10, color: 'rgba(139, 155, 145, 0.65)', paddingTop: 10, borderTop: '1px solid var(--border-subtle)' }}>
        Surface area footprint from verified segmentation masks.
      </div>
    </aside>
  );
}
