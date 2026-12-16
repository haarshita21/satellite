import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';

export default function IndiaMap({ landfills, onSelectLandfill }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markersLayerRef = useRef(null);
  const [transitioningId, setTransitioningId] = useState(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [22.2, 82.5],
      zoom: 5.1,
      zoomSnap: 0.25,
      zoomDelta: 0.5,
      minZoom: 4.5,
      maxZoom: 17,
      maxBounds: [
        [2, 60],
        [42, 104],
      ],
      zoomControl: false,
      attributionControl: true,
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);

    // 100% free, zero-API-key OpenStreetMap tiles (styled dark via CSS .leaflet-tile-pane)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    fetch('/india_states.geojson')
      .then((res) => (res.ok ? res.json() : null))
      .then((geojson) => {
        if (!geojson || !mapRef.current) return;
        const layer = L.geoJSON(geojson, {
          style: {
            color: '#2F4A39',
            weight: 1.15,
            opacity: 0.95,
            fillColor: '#0E1611',
            fillOpacity: 0.88,
          },
        }).addTo(map);
        layer.bringToBack();
        map.fitBounds(layer.getBounds(), { padding: [14, 14], animate: false });
      })
      .catch(() => {});

    const markersLayer = L.layerGroup().addTo(map);
    mapRef.current = map;
    markersLayerRef.current = markersLayer;

    setTimeout(() => {
      map.invalidateSize();
    }, 50);

    return () => {
      map.remove();
      mapRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = markersLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();

    landfills.forEach((lf) => {
      const icon = L.divIcon({
        className: 'terra-custom-div-icon',
        html: `
          <div class="landfill-marker-wrap">
            <div class="landfill-marker-pulse"></div>
            <div class="landfill-marker-core"></div>
            <div class="landfill-marker-label">${lf.name}</div>
          </div>
        `,
        iconSize: [36, 36],
        iconAnchor: [18, 18],
      });

      const marker = L.marker([lf.latitude, lf.longitude], { icon });

      const areaText =
        lf.latest_area_ha != null ? `${Number(lf.latest_area_ha).toFixed(2)} ha` : 'N/A';
      const periodText =
        lf.first_ym && lf.latest_ym ? `${lf.first_ym} — ${lf.latest_ym}` : 'No observations';

      marker.bindTooltip(
        `
          <div style="min-width:180px; font-family: Inter, sans-serif;">
            <div style="font-size:12px; font-weight:600; color:#F1F5F2; margin-bottom:2px;">
              ${lf.name}
            </div>
            <div style="font-size:11px; color:#8B9B91; margin-bottom:6px;">
              ${lf.city}, ${lf.state}
            </div>
            <div style="display:flex; justify-content:space-between; font-size:11px; margin-bottom:2px;">
              <span style="color:#8B9B91;">Area</span>
              <span style="font-family:'JetBrains Mono',monospace; color:#00E676; font-weight:500;">${areaText}</span>
            </div>
            <div style="display:flex; justify-content:space-between; font-size:11px;">
              <span style="color:#8B9B91;">Period</span>
              <span style="font-family:'JetBrains Mono',monospace; color:#F1F5F2;">${periodText}</span>
            </div>
          </div>
        `,
        {
          direction: 'top',
          offset: [0, -14],
          className: 'terra-tooltip',
          opacity: 1,
        }
      );

      marker.on('click', () => {
        setTransitioningId(lf.id);
        map.flyTo([lf.latitude, lf.longitude], 14, {
          duration: 0.45,
          easeLinearity: 0.5,
        });
        setTimeout(() => {
          onSelectLandfill(lf.id);
        }, 420);
      });

      marker.addTo(layer);
    });
  }, [landfills, onSelectLandfill]);

  return (
    <div style={{ position: 'fixed', top: 52, left: 0, right: 0, bottom: 0 }}>
      <div ref={containerRef} style={{ width: '100%', height: '100%' }} />

      {/* Minimal single-line site counter */}
      <div
        style={{
          position: 'absolute',
          bottom: 20,
          left: 20,
          zIndex: 500,
          background: 'rgba(12, 17, 14, 0.85)',
          backdropFilter: 'blur(8px)',
          border: '1px solid var(--border-subtle)',
          borderRadius: 6,
          padding: '7px 12px',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          pointerEvents: 'none',
        }}
      >
        <span
          style={{
            width: 6,
            height: 6,
            borderRadius: '50%',
            background: 'var(--critical-red)',
            boxShadow: '0 0 8px var(--critical-red)',
          }}
        />
        <span className="mono" style={{ fontSize: 11, color: 'var(--text-primary)' }}>
          {landfills.length} {landfills.length === 1 ? 'Site' : 'Sites'} · India
        </span>
      </div>

      {transitioningId && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 800,
            background: 'radial-gradient(circle at center, transparent 20%, rgba(8, 11, 9, 0.75) 100%)',
            pointerEvents: 'none',
            transition: 'opacity 0.25s ease',
          }}
        />
      )}
    </div>
  );
}
