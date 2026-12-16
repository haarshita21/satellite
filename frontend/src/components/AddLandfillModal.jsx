import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Upload, X } from 'lucide-react';
import { uploadLandfill } from '../api';

export default function AddLandfillModal({ onClose, onSuccess }) {
  const [name, setName] = useState('');
  const [state, setState] = useState('');
  const [city, setCity] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');

  const [areasCsv, setAreasCsv] = useState(null);
  const [imagesZip, setImagesZip] = useState(null);
  const [masksZip, setMasksZip] = useState(null);
  const [metadataCsv, setMetadataCsv] = useState(null);
  const [scaleConfigJson, setScaleConfigJson] = useState(null);
  const [modelComparisonCsv, setModelComparisonCsv] = useState(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!areasCsv) {
      setError('Historical area data CSV is required.');
      return;
    }

    const fd = new FormData();
    fd.append('name', name);
    fd.append('state', state);
    fd.append('city', city);
    fd.append('latitude', latitude);
    fd.append('longitude', longitude);
    fd.append('areas_csv', areasCsv);
    if (imagesZip) fd.append('images_zip', imagesZip);
    if (masksZip) fd.append('masks_zip', masksZip);
    if (metadataCsv) fd.append('metadata_csv', metadataCsv);
    if (scaleConfigJson) fd.append('scale_config_json', scaleConfigJson);
    if (modelComparisonCsv) fd.append('model_comparison_csv', modelComparisonCsv);

    setSubmitting(true);
    try {
      const res = await uploadLandfill(fd);
      setResult(res);
      onSuccess?.(res.landfill_id);
    } catch (err) {
      setError(err.message || 'Dataset ingestion failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const inputStyle = {
    width: '100%',
    background: 'var(--bg-primary)',
    color: 'var(--text-primary)',
    border: '1px solid var(--border-subtle)',
    borderRadius: 6,
    padding: '8px 10px',
    fontSize: 13,
    fontFamily: 'var(--font-sans)',
  };

  const labelStyle = {
    display: 'block',
    fontSize: 11,
    fontWeight: 600,
    letterSpacing: '0.06em',
    color: 'var(--text-secondary)',
    marginBottom: 5,
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1200,
        background: 'rgba(8, 11, 9, 0.8)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
      }}
    >
      <div
        className="panel-card"
        style={{
          width: '100%',
          maxWidth: 620,
          maxHeight: '90vh',
          overflowY: 'auto',
          padding: 24,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <div>
            <h2 style={{ fontSize: 17, fontWeight: 600, color: 'var(--text-primary)' }}>
              Register Landfill Dataset
            </h2>
            <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
              Upload verified area measurements and optional satellite imagery to register a new site.
            </p>
          </div>
          <button className="btn-ghost" onClick={onClose} aria-label="Close">
            <X size={15} />
          </button>
        </div>

        <div style={{ marginBottom: 16 }}>
          <a
            href="/api/template/areas.csv"
            download="landfill_areas_template.csv"
            className="btn-ghost"
            style={{ textDecoration: 'none' }}
          >
            <Download size={13} />
            <span>Download Normalized CSV Template</span>
          </a>
        </div>

        {error && (
          <div
            style={{
              padding: '10px 12px',
              background: 'rgba(255, 69, 69, 0.12)',
              border: '1px solid rgba(255, 69, 69, 0.35)',
              borderRadius: 6,
              color: '#FFA3A3',
              fontSize: 12,
              marginBottom: 14,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <AlertTriangle size={14} />
            <span>{error}</span>
          </div>
        )}

        {result ? (
          <div
            style={{
              padding: 16,
              background: 'rgba(0, 230, 118, 0.08)',
              border: '1px solid rgba(0, 230, 118, 0.3)',
              borderRadius: 8,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--accent-primary)', fontWeight: 600, fontSize: 14 }}>
              <CheckCircle2 size={16} />
              <span>{result.name} Registered Successfully</span>
            </div>
            <div className="mono" style={{ fontSize: 12, color: 'var(--text-primary)' }}>
              Observations: {result.observation_count} · Model: {result.selected_model || 'Insufficient data for forecast'}
            </div>
            {result.warnings?.length > 0 && (
              <div style={{ fontSize: 11, color: 'var(--amber-warn)' }}>
                {result.warnings.map((w, i) => (
                  <div key={i}>• {w}</div>
                ))}
              </div>
            )}
            <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
              <button className="btn-primary" onClick={onClose}>
                View on India Map
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div style={{ gridColumn: 'span 2' }}>
                <label style={labelStyle}>LANDFILL NAME *</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Ghazipur Landfill"
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={labelStyle}>CITY *</label>
                <input
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="e.g. New Delhi"
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={labelStyle}>STATE *</label>
                <input
                  required
                  value={state}
                  onChange={(e) => setState(e.target.value)}
                  placeholder="e.g. Delhi"
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={labelStyle}>LATITUDE *</label>
                <input
                  required
                  type="number"
                  step="any"
                  value={latitude}
                  onChange={(e) => setLatitude(e.target.value)}
                  placeholder="28.6247"
                  className="mono"
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={labelStyle}>LONGITUDE *</label>
                <input
                  required
                  type="number"
                  step="any"
                  value={longitude}
                  onChange={(e) => setLongitude(e.target.value)}
                  placeholder="77.3267"
                  className="mono"
                  style={inputStyle}
                />
              </div>
            </div>

            <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 12 }}>
              <label style={labelStyle}>HISTORICAL AREA DATA CSV (REQUIRED) *</label>
              <input
                required
                type="file"
                accept=".csv"
                onChange={(e) => setAreasCsv(e.target.files?.[0] || null)}
                style={{ fontSize: 12, color: 'var(--text-secondary)' }}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label style={labelStyle}>SATELLITE IMAGES ZIP (OPTIONAL)</label>
                <input
                  type="file"
                  accept=".zip"
                  onChange={(e) => setImagesZip(e.target.files?.[0] || null)}
                  style={{ fontSize: 11, color: 'var(--text-secondary)' }}
                />
              </div>
              <div>
                <label style={labelStyle}>SEGMENTATION MASKS ZIP (OPTIONAL)</label>
                <input
                  type="file"
                  accept=".zip"
                  onChange={(e) => setMasksZip(e.target.files?.[0] || null)}
                  style={{ fontSize: 11, color: 'var(--text-secondary)' }}
                />
              </div>
              <div>
                <label style={labelStyle}>IMAGE METADATA CSV (OPTIONAL)</label>
                <input
                  type="file"
                  accept=".csv"
                  onChange={(e) => setMetadataCsv(e.target.files?.[0] || null)}
                  style={{ fontSize: 11, color: 'var(--text-secondary)' }}
                />
              </div>
              <div>
                <label style={labelStyle}>SCALE CONFIG JSON (OPTIONAL)</label>
                <input
                  type="file"
                  accept=".json"
                  onChange={(e) => setScaleConfigJson(e.target.files?.[0] || null)}
                  style={{ fontSize: 11, color: 'var(--text-secondary)' }}
                />
              </div>
              <div style={{ gridColumn: 'span 2' }}>
                <label style={labelStyle}>EXISTING MODEL COMPARISON CSV (OPTIONAL)</label>
                <input
                  type="file"
                  accept=".csv"
                  onChange={(e) => setModelComparisonCsv(e.target.files?.[0] || null)}
                  style={{ fontSize: 11, color: 'var(--text-secondary)' }}
                />
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
              <button type="button" className="btn-ghost" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="btn-primary" disabled={submitting}>
                <Upload size={14} />
                <span>{submitting ? 'Validating & Fitting Models...' : 'Register & Analyze'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
