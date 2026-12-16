import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Globe2, Plus } from 'lucide-react';
import { fetchLandfillDetail, fetchLandfillForecast, fetchLandfills } from './api';
import IndiaMap from './components/IndiaMap';
import SatelliteViewer from './components/SatelliteViewer';
import TimelineControls from './components/TimelineControls';
import AnalyticsSidebar from './components/AnalyticsSidebar';
import AnalyticsSection from './components/AnalyticsSection';
import AddLandfillModal from './components/AddLandfillModal';

export default function App() {
  const [landfills, setLandfills] = useState([]);
  const [viewMode, setViewMode] = useState('map'); // 'map' | 'observe'
  const [showAddModal, setShowAddModal] = useState(false);

  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [forecast, setForecast] = useState(null);
  const [seriesKey, setSeriesKey] = useState('approved');
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Playback state
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [showSatellite, setShowSatellite] = useState(true);
  const [showMask, setShowMask] = useState(true);
  const [compareMode, setCompareMode] = useState(false);
  const [compareBeforeIdx, setCompareBeforeIdx] = useState(0);
  const [compareAfterIdx, setCompareAfterIdx] = useState(0);

  const analyticsRef = useRef(null);

  const refreshLandfills = useCallback(async () => {
    try {
      const list = await fetchLandfills();
      setLandfills(list);
    } catch (err) {
      console.error(err);
    }
  }, []);

  useEffect(() => {
    refreshLandfills();
  }, [refreshLandfills]);

  const openLandfill = useCallback(async (id, scrollToAnalytics = false) => {
    setSelectedId(id);
    setViewMode('observe');
    setLoadingDetail(true);
    setIsPlaying(false);
    setCompareMode(false);
    setSeriesKey('approved');

    try {
      const [det, fc] = await Promise.all([
        fetchLandfillDetail(id),
        fetchLandfillForecast(id, 'approved'),
      ]);
      setDetail(det);
      setForecast(fc);
      setCurrentIndex(0);
      setCompareBeforeIdx(0);
      setCompareAfterIdx(Math.max(0, (det.observations?.length || 1) - 1));
      setShowSatellite(det.has_imagery);
      setShowMask(det.has_masks);

      if (scrollToAnalytics) {
        setTimeout(() => {
          analyticsRef.current?.scrollIntoView({ behavior: 'smooth' });
        }, 120);
      } else if ((det.observations?.length || 0) > 1) {
        // Auto-play from earliest observation
        setIsPlaying(true);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  const handleChangeSeries = async (newSeries) => {
    setSeriesKey(newSeries);
    if (!selectedId) return;
    try {
      const fc = await fetchLandfillForecast(selectedId, newSeries);
      setForecast(fc);
    } catch (err) {
      console.error(err);
    }
  };

  // Historical playback loop (~36 seconds total)
  useEffect(() => {
    const obsCount = detail?.observations?.length || 0;
    if (!isPlaying || obsCount <= 1 || compareMode) return;

    const intervalMs = Math.max(380, Math.round(36000 / obsCount));

    const timer = setInterval(() => {
      setCurrentIndex((prev) => {
        if (prev >= obsCount - 1) {
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, intervalMs);

    return () => clearInterval(timer);
  }, [isPlaying, detail, compareMode]);

  const observations = detail?.observations || [];
  const currentObservation = observations[currentIndex] || null;

  const handleTogglePlay = () => {
    if (observations.length <= 1) return;
    if (!isPlaying && currentIndex >= observations.length - 1) {
      setCurrentIndex(0);
    }
    setIsPlaying((p) => !p);
  };

  const handleRestart = () => {
    setCurrentIndex(0);
    setCompareMode(false);
    setIsPlaying(observations.length > 1);
  };

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-primary)' }}>
      {/* Minimal Header */}
      <header className="terra-header">
        <div
          className="terra-brand"
          onClick={() => {
            setIsPlaying(false);
            setViewMode('map');
          }}
        >
          <span className="terra-brand-dot" />
        </div>

        <nav className="terra-nav">
          <button
            className={`terra-nav-btn ${viewMode === 'map' ? 'active' : ''}`}
            onClick={() => {
              setIsPlaying(false);
              setViewMode('map');
            }}
          >
            <Globe2 size={14} />
            <span>Explore</span>
          </button>

          <button className="terra-nav-btn" onClick={() => setShowAddModal(true)}>
            <Plus size={14} />
            <span>Add Landfill</span>
          </button>
        </nav>
      </header>

      {/* Main Content */}
      {viewMode === 'map' ? (
        <IndiaMap landfills={landfills} onSelectLandfill={(id) => openLandfill(id, false)} />
      ) : (
        <main className="obs-shell">
          {loadingDetail || !detail ? (
            <div style={{ padding: 48, textAlign: 'center', color: 'var(--text-secondary)', fontSize: 13 }}>
              Loading geospatial dataset &amp; calibration parameters...
            </div>
          ) : (
            <>
              <div className="obs-main-grid">
                <div>
                  <SatelliteViewer
                    landfill={detail}
                    observations={observations}
                    currentIndex={currentIndex}
                    showSatellite={showSatellite}
                    showMask={showMask}
                    compareMode={compareMode}
                    compareBeforeIdx={compareBeforeIdx}
                    compareAfterIdx={compareAfterIdx}
                    onChangeCompareBefore={setCompareBeforeIdx}
                    onChangeCompareAfter={setCompareAfterIdx}
                    onBack={() => {
                      setIsPlaying(false);
                      setViewMode('map');
                    }}
                  />

                  <TimelineControls
                    observations={observations}
                    currentIndex={currentIndex}
                    isPlaying={isPlaying}
                    showSatellite={showSatellite}
                    showMask={showMask}
                    compareMode={compareMode}
                    hasImagery={detail.has_imagery}
                    hasMasks={detail.has_masks}
                    onTogglePlay={handleTogglePlay}
                    onRestart={handleRestart}
                    onPrev={() => {
                      setIsPlaying(false);
                      setCurrentIndex((i) => Math.max(0, i - 1));
                    }}
                    onNext={() => {
                      setIsPlaying(false);
                      setCurrentIndex((i) => Math.min(observations.length - 1, i + 1));
                    }}
                    onSeek={(idx) => {
                      setIsPlaying(false);
                      setCurrentIndex(idx);
                    }}
                    onToggleSatellite={() => setShowSatellite((v) => !v)}
                    onToggleMask={() => setShowMask((v) => !v)}
                    onToggleCompare={() => {
                      setIsPlaying(false);
                      setCompareMode((v) => !v);
                    }}
                  />
                </div>

                <AnalyticsSidebar observation={currentObservation} />
              </div>

              <div ref={analyticsRef}>
                <AnalyticsSection
                  landfill={detail}
                  forecast={forecast}
                  seriesKey={seriesKey}
                  onChangeSeries={handleChangeSeries}
                  currentObservation={currentObservation}
                  onSelectObservationIndex={(idx) => {
                    setIsPlaying(false);
                    setCompareMode(false);
                    setCurrentIndex(idx);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                />
              </div>
            </>
          )}
        </main>
      )}

      {showAddModal && (
        <AddLandfillModal
          onClose={() => setShowAddModal(false)}
          onSuccess={() => {
            refreshLandfills();
          }}
        />
      )}
    </div>
  );
}
