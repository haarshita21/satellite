import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Maximize2, Minimize2, Satellite } from 'lucide-react';

export default function SatelliteViewer({
  landfill,
  observations,
  currentIndex,
  showSatellite,
  showMask,
  compareMode,
  compareBeforeIdx,
  compareAfterIdx,
  onChangeCompareBefore,
  onChangeCompareAfter,
  onBack,
}) {
  const stageRef = useRef(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [prevObs, setPrevObs] = useState(null);
  const [fadeIn, setFadeIn] = useState(true);
  const [splitPct, setSplitPct] = useState(50);

  const currObs = observations[currentIndex] || null;
  const firstObs = observations[0] || null;
  const lastObs = observations[observations.length - 1] || null;

  // Smooth crossfade buffer & preload next 3 frames
  useEffect(() => {
    if (!currObs) return;
    setFadeIn(false);
    const raf = requestAnimationFrame(() => {
      requestAnimationFrame(() => setFadeIn(true));
    });

    // Preload next 3 frames
    for (let offset = 1; offset <= 3; offset++) {
      const next = observations[currentIndex + offset];
      if (next?.image_url) {
        const img = new Image();
        img.src = next.image_url;
      }
      if (next?.mask_url) {
        const msk = new Image();
        msk.src = next.mask_url;
      }
    }

    const timer = setTimeout(() => {
      setPrevObs(currObs);
    }, 450);

    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
    };
  }, [currentIndex, currObs, observations]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = () => {
    if (!stageRef.current) return;
    if (!document.fullscreenElement) {
      stageRef.current.requestFullscreen?.();
    } else {
      document.exitFullscreen?.();
    }
  };

  const getMaskStyle = (obs) => {
    const sc = obs?.scale_config;
    const origW = obs?.width || 8192;
    const origH = obs?.height || 4845;
    if (!sc) {
      return { left: '0%', top: '0%', width: '100%', height: '100%' };
    }
    return {
      left: `${(sc.x1 / origW) * 100}%`,
      top: `${(sc.y1 / origH) * 100}%`,
      width: `${((sc.x2 - sc.x1) / origW) * 100}%`,
      height: `${((sc.y2 - sc.y1) / origH) * 100}%`,
    };
  };

  const beforeObs = observations[compareBeforeIdx] || firstObs;
  const afterObs = observations[compareAfterIdx] || lastObs;
  const aspectW = currObs?.width || 8192;
  const aspectH = currObs?.height || 4845;

  return (
    <div ref={stageRef} className="panel-card" style={{ overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
      {/* Viewer Top Metadata Bar */}
      <div
        style={{
          padding: '10px 16px',
          borderBottom: '1px solid var(--border-subtle)',
          background: 'var(--bg-secondary)',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button className="btn-ghost" onClick={onBack} title="Return to India Map">
            <ArrowLeft size={14} />
            <span>India Map</span>
          </button>
          <div>
            <h2 style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)' }}>
              {landfill.name}
            </h2>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 1 }}>
              {landfill.city}, {landfill.state} ·{' '}
              <span className="mono">
                {landfill.latitude.toFixed(4)}°N, {landfill.longitude.toFixed(4)}°E
              </span>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 10, color: 'var(--text-secondary)', letterSpacing: '0.06em' }}>
              OBSERVATION DATE
            </div>
            <div className="mono" style={{ fontSize: 14, fontWeight: 600, color: 'var(--accent-primary)' }}>
              {currObs ? `${currObs.ym}${currObs.instance > 1 ? ` · #${currObs.instance}` : ''}` : '—'}
            </div>
          </div>

          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 10, color: 'var(--text-secondary)', letterSpacing: '0.06em' }}>
              RANGE
            </div>
            <div className="mono" style={{ fontSize: 12, color: 'var(--text-primary)' }}>
              {firstObs && lastObs ? `${firstObs.ym} → ${lastObs.ym}` : '—'}
            </div>
          </div>

          <button className="btn-ghost" onClick={toggleFullscreen} title="Toggle Fullscreen">
            {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>
        </div>
      </div>

      {/* Main Satellite Canvas */}
      <div
        style={{
          position: 'relative',
          width: '100%',
          minHeight: 420,
          height: isFullscreen ? 'calc(100vh - 54px)' : 'clamp(420px, 58vh, 660px)',
          background: '#050706',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        }}
      >
        {!landfill.has_imagery || !currObs?.image_url ? (
          <div style={{ textAlign: 'center', padding: 32, maxWidth: 420 }}>
            <Satellite size={32} style={{ color: 'var(--text-secondary)', marginBottom: 12 }} />
            <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--text-primary)', marginBottom: 6 }}>
              No Satellite Imagery Attached for This Observation
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Verified area telemetry, historical analytics, and growth forecasting remain active below.
            </div>
          </div>
        ) : compareMode && beforeObs && afterObs ? (
          /* Before / After Comparison Slider */
          <div
            style={{
              position: 'relative',
              width: '100%',
              height: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <div
              style={{
                position: 'relative',
                aspectRatio: `${aspectW} / ${aspectH}`,
                maxWidth: '100%',
                maxHeight: '100%',
                width: 'auto',
                height: '100%',
              }}
            >
              {/* After (Right / Base) */}
              {showSatellite && afterObs.image_url && (
                <img
                  src={afterObs.image_url}
                  alt={afterObs.ym}
                  style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain' }}
                />
              )}
              {showMask && afterObs.mask_url && (
                <img
                  src={afterObs.mask_url}
                  alt="After mask"
                  style={{ position: 'absolute', pointerEvents: 'none', ...getMaskStyle(afterObs) }}
                />
              )}

              {/* Before (Left Clipped) */}
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  clipPath: `inset(0 ${100 - splitPct}% 0 0)`,
                }}
              >
                {showSatellite && beforeObs.image_url && (
                  <img
                    src={beforeObs.image_url}
                    alt={beforeObs.ym}
                    style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain' }}
                  />
                )}
                {showMask && beforeObs.mask_url && (
                  <img
                    src={beforeObs.mask_url}
                    alt="Before mask"
                    style={{ position: 'absolute', pointerEvents: 'none', ...getMaskStyle(beforeObs) }}
                  />
                )}
              </div>

              {/* Divider Line */}
              <div
                style={{
                  position: 'absolute',
                  top: 0,
                  bottom: 0,
                  left: `${splitPct}%`,
                  width: 2,
                  background: 'var(--accent-primary)',
                  boxShadow: '0 0 12px rgba(0, 230, 118, 0.8)',
                  pointerEvents: 'none',
                }}
              />
            </div>

            {/* Slider Controls Bar */}
            <div
              style={{
                position: 'absolute',
                bottom: 14,
                left: '50%',
                transform: 'translateX(-50%)',
                background: 'rgba(16, 22, 17, 0.92)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 8,
                padding: '8px 14px',
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                zIndex: 20,
              }}
            >
              <select
                value={compareBeforeIdx}
                onChange={(e) => onChangeCompareBefore(Number(e.target.value))}
                className="mono"
                style={{
                  background: 'var(--bg-primary)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 4,
                  padding: '3px 6px',
                  fontSize: 11,
                }}
              >
                {observations.map((o, i) => (
                  <option key={o.stem} value={i}>
                    Before: {o.ym} ({o.area_ha.toFixed(2)} ha)
                  </option>
                ))}
              </select>

              <input
                type="range"
                min={0}
                max={100}
                value={splitPct}
                onChange={(e) => setSplitPct(Number(e.target.value))}
                className="terra-slider"
                style={{ width: 140 }}
              />

              <select
                value={compareAfterIdx}
                onChange={(e) => onChangeCompareAfter(Number(e.target.value))}
                className="mono"
                style={{
                  background: 'var(--bg-primary)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 4,
                  padding: '3px 6px',
                  fontSize: 11,
                }}
              >
                {observations.map((o, i) => (
                  <option key={o.stem} value={i}>
                    After: {o.ym} ({o.area_ha.toFixed(2)} ha)
                  </option>
                ))}
              </select>
            </div>
          </div>
        ) : (
          /* Standard Historical Animation Crossfade View */
          <div
            style={{
              position: 'relative',
              aspectRatio: `${aspectW} / ${aspectH}`,
              maxWidth: '100%',
              maxHeight: '100%',
              width: 'auto',
              height: '100%',
            }}
          >
            {/* Previous buffered frame */}
            {prevObs && showSatellite && prevObs.image_url && (
              <img
                src={prevObs.image_url}
                alt={prevObs.ym}
                style={{
                  position: 'absolute',
                  inset: 0,
                  width: '100%',
                  height: '100%',
                  objectFit: 'contain',
                }}
              />
            )}
            {prevObs && showMask && prevObs.mask_url && (
              <img
                src={prevObs.mask_url}
                alt="Previous mask"
                style={{
                  position: 'absolute',
                  pointerEvents: 'none',
                  ...getMaskStyle(prevObs),
                }}
              />
            )}

            {/* Current frame crossfading in */}
            {showSatellite && currObs.image_url && (
              <img
                key={`img-${currObs.stem}`}
                src={currObs.image_url}
                alt={currObs.ym}
                style={{
                  position: 'absolute',
                  inset: 0,
                  width: '100%',
                  height: '100%',
                  objectFit: 'contain',
                  opacity: fadeIn ? 1 : 0,
                  transition: 'opacity 0.42s ease-in-out',
                }}
              />
            )}
            {showMask && currObs.mask_url && (
              <img
                key={`msk-${currObs.stem}`}
                src={currObs.mask_url}
                alt="Segmentation mask"
                style={{
                  position: 'absolute',
                  pointerEvents: 'none',
                  opacity: fadeIn ? 1 : 0,
                  transition: 'opacity 0.48s ease-in-out',
                  ...getMaskStyle(currObs),
                }}
              />
            )}

            {/* Mask-only background grid when satellite layer is toggled off */}
            {!showSatellite && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  backgroundImage:
                    'linear-gradient(to right, rgba(38, 53, 43, 0.28) 1px, transparent 1px), linear-gradient(to bottom, rgba(38, 53, 43, 0.28) 1px, transparent 1px)',
                  backgroundSize: '32px 32px',
                  zIndex: 0,
                }}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
