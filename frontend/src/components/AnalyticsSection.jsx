import React, { useMemo, useState } from 'react';
import {
  Area,
  Brush,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChevronDown, ChevronUp, TrendingUp } from 'lucide-react';

export default function AnalyticsSection({
  landfill,
  forecast,
  seriesKey,
  onChangeSeries,
  currentObservation,
  onSelectObservationIndex,
}) {
  const [unit, setUnit] = useState('ha'); // 'ha' | 'm2' | 'pct'
  const [showObserved, setShowObserved] = useState(true);
  const [showForecast, setShowForecast] = useState(true);
  const [horizonYears, setHorizonYears] = useState(5);
  const [showTable, setShowTable] = useState(false);

  const activeSeries = useMemo(() => {
    if (!landfill) return [];
    if (seriesKey === 'monthly_clean' && landfill.monthly_clean?.length) {
      return landfill.monthly_clean;
    }
    return landfill.monthly_approved || [];
  }, [landfill, seriesKey]);

  const initialAreaHa = activeSeries.length > 0 ? activeSeries[0].area_ha : 1;

  const chartData = useMemo(() => {
    const map = new Map();

    const convertVal = (ha) => {
      if (ha == null) return null;
      if (unit === 'm2') return Math.round(ha * 10000);
      if (unit === 'pct') return initialAreaHa > 0 ? Number((((ha - initialAreaHa) / initialAreaHa) * 100).toFixed(2)) : 0;
      return Number(ha.toFixed(4));
    };

    activeSeries.forEach((pt) => {
      map.set(pt.date, {
        date: pt.date,
        ym: pt.ym,
        observed: convertVal(pt.area_ha),
        observed_ha: pt.area_ha,
        primary_index: pt.primary_index ?? null,
      });
    });

    if (showForecast && forecast?.sufficient_data) {
      forecast.fitted_series?.forEach((pt) => {
        const existing = map.get(pt.date) || { date: pt.date, ym: pt.ym };
        existing.fitted = convertVal(pt.fitted_ha);
        map.set(pt.date, existing);
      });

      forecast.forecast_series
        ?.filter((pt) => pt.horizon_years <= horizonYears)
        .forEach((pt) => {
          const existing = map.get(pt.date) || { date: pt.date, ym: pt.ym };
          existing.forecast = convertVal(pt.predicted_ha);
          if (unit === 'ha') {
            existing.ci_band = [pt.lower_95_ha, pt.upper_95_ha];
          } else if (unit === 'm2') {
            existing.ci_band = [Math.round(pt.lower_95_ha * 10000), Math.round(pt.upper_95_ha * 10000)];
          }
          map.set(pt.date, existing);
        });
    }

    return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [activeSeries, forecast, showForecast, horizonYears, unit, initialAreaHa]);

  const unitLabel = unit === 'ha' ? 'ha' : unit === 'm2' ? 'm²' : '%';
  const cursorDate = currentObservation ? `${currentObservation.ym}-15` : null;

  const handleDotClick = (payload) => {
    if (payload && payload.primary_index != null && seriesKey === 'approved') {
      onSelectObservationIndex?.(payload.primary_index);
    }
  };

  return (
    <section style={{ padding: '0 24px 36px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Historical & Predictive Time-Series Card */}
      <div className="panel-card" style={{ padding: 20 }}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            marginBottom: 16,
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <TrendingUp size={16} style={{ color: 'var(--accent-primary)' }} />
              <h3 style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)' }}>
                Historical Footprint &amp; Growth Forecast
              </h3>
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 3 }}>
              Source:{' '}
              <span className="mono" style={{ color: 'var(--text-primary)' }}>
                {seriesKey === 'monthly_clean'
                  ? 'Monthly Cleaned Series (bandhwari_monthly_clean.csv)'
                  : 'Approved Observations (Monthly Median)'}
              </span>
              {seriesKey === 'approved' && ' · Click any observed point to jump to its satellite frame'}
            </div>
          </div>

          {/* Graph Controls */}
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            {landfill?.has_monthly_clean && (
              <select
                value={seriesKey}
                onChange={(e) => onChangeSeries(e.target.value)}
                style={{
                  background: 'var(--bg-secondary)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 6,
                  padding: '6px 10px',
                  fontSize: 12,
                }}
              >
                <option value="approved">Approved Observations</option>
                <option value="monthly_clean">Monthly Clean Dataset</option>
              </select>
            )}

            <div
              style={{
                display: 'flex',
                background: 'var(--bg-secondary)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 6,
                padding: 2,
              }}
            >
              {[
                { key: 'ha', label: 'ha' },
                { key: 'm2', label: 'm²' },
                { key: 'pct', label: '% Growth' },
              ].map((u) => (
                <button
                  key={u.key}
                  onClick={() => setUnit(u.key)}
                  style={{
                    background: unit === u.key ? 'rgba(0, 230, 118, 0.14)' : 'transparent',
                    color: unit === u.key ? 'var(--accent-primary)' : 'var(--text-secondary)',
                    border: 'none',
                    borderRadius: 4,
                    padding: '4px 10px',
                    fontSize: 11,
                    fontWeight: 500,
                    cursor: 'pointer',
                  }}
                >
                  {u.label}
                </button>
              ))}
            </div>

            <button
              className={`btn-ghost ${showObserved ? 'active' : ''}`}
              onClick={() => setShowObserved((v) => !v)}
            >
              Observed
            </button>

            <button
              className={`btn-ghost ${showForecast ? 'active' : ''}`}
              onClick={() => setShowForecast((v) => !v)}
            >
              Forecast
            </button>

            {showForecast && (
              <div
                style={{
                  display: 'flex',
                  background: 'var(--bg-secondary)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 6,
                  padding: 2,
                }}
              >
                {[1, 3, 5].map((h) => (
                  <button
                    key={h}
                    onClick={() => setHorizonYears(h)}
                    className="mono"
                    style={{
                      background: horizonYears === h ? 'rgba(57, 255, 136, 0.14)' : 'transparent',
                      color: horizonYears === h ? 'var(--accent-secondary)' : 'var(--text-secondary)',
                      border: 'none',
                      borderRadius: 4,
                      padding: '4px 8px',
                      fontSize: 11,
                      cursor: 'pointer',
                    }}
                  >
                    +{h}Y
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Chart */}
        <div style={{ width: '100%', height: 320 }}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData} margin={{ top: 10, right: 20, left: 6, bottom: 8 }}>
              <CartesianGrid stroke="#1C2820" strokeDasharray="3 3" />
              <XAxis
                dataKey="date"
                stroke="#8B9B91"
                tick={{ fill: '#8B9B91', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                tickFormatter={(d) => d.slice(0, 7)}
                minTickGap={36}
              />
              <YAxis
                stroke="#8B9B91"
                tick={{ fill: '#8B9B91', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                tickFormatter={(v) => (unit === 'm2' ? `${(v / 1000).toFixed(0)}k` : `${v}`)}
                width={58}
              />
              <Tooltip
                contentStyle={{
                  background: 'rgba(16, 22, 17, 0.96)',
                  border: '1px solid #26352B',
                  borderRadius: 8,
                  fontSize: 12,
                  fontFamily: 'JetBrains Mono',
                }}
                labelStyle={{ color: '#F1F5F2', marginBottom: 4 }}
                formatter={(val, name) => {
                  if (Array.isArray(val)) {
                    return [`${val[0].toFixed(2)} – ${val[1].toFixed(2)} ${unitLabel}`, '95% CI'];
                  }
                  return [`${Number(val).toLocaleString()} ${unitLabel}`, name];
                }}
              />

              {/* Synchronized Playback Cursor */}
              {cursorDate && seriesKey === 'approved' && (
                <ReferenceLine
                  x={cursorDate}
                  stroke="#FF4545"
                  strokeWidth={1.5}
                  strokeDasharray="4 4"
                />
              )}

              {/* Forecast 95% Uncertainty Shaded Region */}
              {showForecast && unit !== 'pct' && (
                <Area
                  type="linear"
                  dataKey="ci_band"
                  stroke="none"
                  fill="rgba(57, 255, 136, 0.12)"
                  name="95% CI"
                  isAnimationActive={false}
                />
              )}

              {/* Fitted Historical Trend */}
              {showForecast && (
                <Line
                  type="monotone"
                  dataKey="fitted"
                  stroke="#8B9B91"
                  strokeWidth={1.3}
                  strokeDasharray="3 3"
                  dot={false}
                  name="Fitted Trend"
                  isAnimationActive={false}
                />
              )}

              {/* Observed Data */}
              {showObserved && (
                <Line
                  type="linear"
                  dataKey="observed"
                  stroke="#00E676"
                  strokeWidth={2}
                  name="Observed"
                  dot={{ r: 3.5, fill: '#00E676', stroke: '#080B09', strokeWidth: 1.5, cursor: 'pointer' }}
                  activeDot={{
                    r: 6,
                    fill: '#39FF88',
                    stroke: '#080B09',
                    strokeWidth: 2,
                    cursor: 'pointer',
                    onClick: (_, e) => handleDotClick(e?.payload),
                  }}
                  isAnimationActive={false}
                />
              )}

              {/* Forecast Future Trajectory */}
              {showForecast && (
                <Line
                  type="monotone"
                  dataKey="forecast"
                  stroke="#39FF88"
                  strokeWidth={2}
                  strokeDasharray="6 4"
                  dot={false}
                  name="Forecast"
                  isAnimationActive={false}
                />
              )}

              <Brush
                dataKey="date"
                height={22}
                stroke="#26352B"
                fill="#101611"
                tickFormatter={(d) => d.slice(0, 4)}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Forecasting Summary & Model Comparison */}
      <div className="panel-card" style={{ padding: 20 }}>
        {!forecast?.sufficient_data ? (
          <div style={{ padding: '14px 16px', background: 'var(--bg-secondary)', borderRadius: 8, border: '1px solid var(--border-subtle)' }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>
              {forecast?.message || 'Insufficient historical data for reliable forecasting'}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
              At least 5 valid chronological observations spanning 3+ months are required to fit and validate growth models.
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <div>
                <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.08em', color: 'var(--text-secondary)' }}>
                  SELECTED PREDICTIVE MODEL
                </div>
                <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--accent-primary)', marginTop: 3 }}>
                  {forecast.selected_model}
                </div>
                <div className="mono" style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>
                  {forecast.metrics?.parameters}
                </div>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18 }}>
                {[
                  { label: 'RMSE', value: `${forecast.metrics?.rmse_ha} ha` },
                  { label: 'R²', value: `${forecast.metrics?.r2}` },
                  { label: 'AICc', value: `${forecast.metrics?.aicc}` },
                  { label: 'BIC', value: `${forecast.metrics?.bic}` },
                  {
                    label: 'CV RMSE',
                    value: forecast.metrics?.cv_rmse_ha != null ? `${forecast.metrics.cv_rmse_ha} ha` : '—',
                  },
                  { label: 'GENERATED', value: forecast.generated_at?.slice(0, 10) },
                ].map((m) => (
                  <div key={m.label}>
                    <div style={{ fontSize: 10, color: 'var(--text-secondary)', letterSpacing: '0.06em' }}>
                      {m.label}
                    </div>
                    <div className="mono" style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-primary)' }}>
                      {m.value}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* 1Y / 3Y / 5Y Horizon Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
              {forecast.horizons?.map((h) => (
                <div
                  key={h.horizon_years}
                  style={{
                    padding: '14px 16px',
                    background: 'var(--bg-secondary)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 8,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.08em', color: 'var(--text-secondary)' }}>
                      +{h.horizon_years} YEAR HORIZON
                    </span>
                    <span className="mono" style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                      {h.target_date}
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
                    <span className="mono" style={{ fontSize: 22, fontWeight: 600, color: 'var(--text-primary)' }}>
                      {h.predicted_ha.toFixed(2)} <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>ha</span>
                    </span>
                    <span
                      className="mono"
                      style={{
                        fontSize: 12,
                        fontWeight: 500,
                        color: h.pct_change_vs_latest >= 0 ? 'var(--critical-red)' : 'var(--accent-primary)',
                      }}
                    >
                      {h.pct_change_vs_latest >= 0 ? '+' : ''}
                      {h.pct_change_vs_latest.toFixed(1)}%
                    </span>
                  </div>
                  <div className="mono" style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 4 }}>
                    95% CI: [{h.lower_95_ha.toFixed(2)}, {h.upper_95_ha.toFixed(2)}] ha
                  </div>
                </div>
              ))}
            </div>

            <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
              Forecasts estimate future surface footprint from historical area trends and do not represent physical landfill capacity, waste mass, or exact spatial boundaries.
            </div>

            {/* Expandable Model Comparison Table */}
            <div>
              <button className="btn-ghost" onClick={() => setShowTable((v) => !v)}>
                {showTable ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                <span>{showTable ? 'Hide Model Comparison' : 'Compare Candidate Mathematical Models'}</span>
              </button>

              {showTable && (
                <div style={{ marginTop: 12, overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-secondary)', textAlign: 'left' }}>
                        <th style={{ padding: '8px 10px' }}>Model</th>
                        <th style={{ padding: '8px 10px' }}>k</th>
                        <th style={{ padding: '8px 10px' }}>RMSE (ha)</th>
                        <th style={{ padding: '8px 10px' }}>CV RMSE</th>
                        <th style={{ padding: '8px 10px' }}>R²</th>
                        <th style={{ padding: '8px 10px' }}>AICc</th>
                        <th style={{ padding: '8px 10px' }}>ΔAICc</th>
                        <th style={{ padding: '8px 10px' }}>Weight</th>
                        <th style={{ padding: '8px 10px' }}>BIC</th>
                      </tr>
                    </thead>
                    <tbody className="mono">
                      {forecast.model_comparison?.map((row, idx) => (
                        <tr
                          key={row.model}
                          style={{
                            borderBottom: '1px solid rgba(38, 53, 43, 0.5)',
                            background: idx === 0 ? 'rgba(0, 230, 118, 0.06)' : 'transparent',
                          }}
                        >
                          <td style={{ padding: '8px 10px', fontFamily: 'Inter', fontWeight: idx === 0 ? 600 : 400, color: idx === 0 ? 'var(--accent-primary)' : 'var(--text-primary)' }}>
                            {row.model}
                          </td>
                          <td style={{ padding: '8px 10px' }}>{row.k}</td>
                          <td style={{ padding: '8px 10px' }}>{row.rmse}</td>
                          <td style={{ padding: '8px 10px' }}>{row.cv_rmse ?? '—'}</td>
                          <td style={{ padding: '8px 10px' }}>{row.r2}</td>
                          <td style={{ padding: '8px 10px' }}>{row.aicc}</td>
                          <td style={{ padding: '8px 10px' }}>{row.delta_aicc}</td>
                          <td style={{ padding: '8px 10px' }}>{row.akaike_weight}</td>
                          <td style={{ padding: '8px 10px' }}>{row.bic}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  {forecast.existing_model_comparison && (
                    <div style={{ marginTop: 14, padding: 12, background: 'var(--bg-secondary)', borderRadius: 8, border: '1px solid var(--border-subtle)' }}>
                      <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginBottom: 8 }}>
                        {forecast.existing_model_comparison_note}
                      </div>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
                        <thead>
                          <tr style={{ borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-secondary)', textAlign: 'left' }}>
                            <th style={{ padding: '6px 8px' }}>Model</th>
                            <th style={{ padding: '6px 8px' }}>wRMSE (ha)</th>
                            <th style={{ padding: '6px 8px' }}>wR²</th>
                            <th style={{ padding: '6px 8px' }}>AICc</th>
                            <th style={{ padding: '6px 8px' }}>BIC</th>
                          </tr>
                        </thead>
                        <tbody className="mono">
                          {forecast.existing_model_comparison.map((r) => (
                            <tr key={r.Model} style={{ borderBottom: '1px solid rgba(38, 53, 43, 0.4)' }}>
                              <td style={{ padding: '6px 8px', fontFamily: 'Inter' }}>{r.Model}</td>
                              <td style={{ padding: '6px 8px' }}>{Number(r['wRMSE (ha)']).toFixed(4)}</td>
                              <td style={{ padding: '6px 8px' }}>{Number(r.wR2).toFixed(4)}</td>
                              <td style={{ padding: '6px 8px' }}>{Number(r.AICc).toFixed(3)}</td>
                              <td style={{ padding: '6px 8px' }}>{Number(r.BIC).toFixed(3)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
