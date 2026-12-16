import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Columns2,
  Eye,
  Layers,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';

export default function TimelineControls({
  observations,
  currentIndex,
  isPlaying,
  showSatellite,
  showMask,
  compareMode,
  hasImagery,
  hasMasks,
  onTogglePlay,
  onRestart,
  onPrev,
  onNext,
  onSeek,
  onToggleSatellite,
  onToggleMask,
  onToggleCompare,
}) {
  const curr = observations[currentIndex] || null;
  const maxIdx = Math.max(0, observations.length - 1);

  return (
    <div
      className="panel-card"
      style={{
        padding: '10px 16px',
        marginTop: 12,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      {/* Scrubber Row */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <div className="mono" style={{ minWidth: 88, fontSize: 13, fontWeight: 600, color: 'var(--accent-primary)' }}>
          {curr ? `${curr.ym}${curr.instance > 1 ? ` #${curr.instance}` : ''}` : '—'}
        </div>

        <input
          type="range"
          min={0}
          max={maxIdx}
          value={currentIndex}
          onChange={(e) => onSeek(Number(e.target.value))}
          className="terra-slider"
          style={{ flex: 1 }}
        />

        <div className="mono" style={{ minWidth: 56, textAlign: 'right', fontSize: 11, color: 'var(--text-secondary)' }}>
          {observations.length > 0 ? `${currentIndex + 1}/${observations.length}` : '0/0'}
        </div>
      </div>

      {/* Transport & Layer Controls */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button className="btn-primary" onClick={onTogglePlay} style={{ padding: '7px 14px', fontSize: 12 }}>
            {isPlaying ? <Pause size={14} /> : <Play size={14} />}
            <span>{isPlaying ? 'Pause' : 'Play'}</span>
          </button>

          <button className="btn-ghost" onClick={onRestart} title="Restart">
            <RotateCcw size={13} />
          </button>

          <button className="btn-ghost" onClick={onPrev} disabled={currentIndex <= 0} title="Previous">
            <ChevronLeft size={14} />
          </button>

          <button className="btn-ghost" onClick={onNext} disabled={currentIndex >= maxIdx} title="Next">
            <ChevronRight size={14} />
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {hasImagery && (
            <button
              className={`btn-ghost ${showSatellite ? 'active' : ''}`}
              onClick={onToggleSatellite}
              title="Toggle Satellite Imagery"
            >
              <Eye size={13} />
              <span>Imagery</span>
            </button>
          )}

          {hasMasks && (
            <button
              className={`btn-ghost ${showMask ? 'active' : ''}`}
              onClick={onToggleMask}
              title="Toggle Segmentation Mask"
            >
              <Layers size={13} />
              <span>Mask</span>
            </button>
          )}

          {hasImagery && observations.length >= 2 && (
            <button
              className={`btn-ghost ${compareMode ? 'active' : ''}`}
              onClick={onToggleCompare}
              title="Before / After Comparison"
            >
              <Columns2 size={13} />
              <span>Compare</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
