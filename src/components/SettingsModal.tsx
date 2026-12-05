import { Trash2, X } from 'lucide-react';
import { useState } from 'react';
import type { AppConfigStatus } from '../../shared/types.js';

interface SettingsModalProps {
  config: AppConfigStatus;
  onClose: () => void;
  onSaveKeys: (keys: {
    geminiApiKey?: string;
    googleMapsApiKey?: string;
    geminiModel?: string;
  }) => Promise<void>;
  onClearCache: () => Promise<void>;
}

export function SettingsModal({
  config,
  onClose,
  onSaveKeys,
  onClearCache,
}: SettingsModalProps) {
  const [geminiKey, setGeminiKey] = useState('');
  const [mapsKey, setMapsKey] = useState('');
  const [geminiModel, setGeminiModel] = useState(config.geminiModel || 'gemini-2.5-flash');
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveKeys({
        ...(geminiKey.trim() ? { geminiApiKey: geminiKey.trim() } : {}),
        ...(mapsKey.trim() ? { googleMapsApiKey: mapsKey.trim() } : {}),
        geminiModel: geminiModel.trim(),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontSize: 17, fontWeight: 700 }}>API keys & SQLite cache</div>
          <button type="button" onClick={onClose} style={{ color: 'var(--ink-secondary)' }}>
            <X size={18} />
          </button>
        </div>

          <div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>
            Keys stay on the server proxy and are never bundled into the browser. Live mode:{' '}
            <strong>
              {config.liveMode === 'places'
                ? 'Google Places'
                : config.liveMode === 'grounding'
                  ? 'Free grounding + OSM'
                  : 'Curated dataset'}
            </strong>
            .
          </div>

        <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-secondary)' }}>
              Gemini API key ({config.hasGeminiKey ? 'configured' : 'not set'})
            </label>
            <input
              type="password"
              className="light-input"
              placeholder={config.hasGeminiKey ? 'Enter new key to replace' : 'AIza...'}
              value={geminiKey}
              onChange={(e) => setGeminiKey(e.target.value)}
            />
          </div>

          <div>
            <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-secondary)' }}>
              Google Places API (New) key — optional override (
              {config.hasGoogleMapsKey ? 'configured' : 'not set'})
            </label>
            <input
              type="password"
              className="light-input"
              placeholder={config.hasGoogleMapsKey ? 'Enter new key to replace' : 'Leave blank for free mode'}
              value={mapsKey}
              onChange={(e) => setMapsKey(e.target.value)}
            />
            <div style={{ fontSize: 11, color: 'var(--ink-secondary)', marginTop: 4 }}>
              Leave blank to use free Gemini Google Search grounding + Nominatim geocoding + OSRM
              routing (OpenStreetMap).
            </div>
          </div>

          <div>
            <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-secondary)' }}>
              Gemini model
            </label>
            <input
              className="light-input"
              value={geminiModel}
              onChange={(e) => setGeminiModel(e.target.value)}
            />
          </div>

          <div
            style={{
              borderRadius: 16,
              padding: '11px 13px',
              background: 'var(--bg-chip-soft)',
              border: '1px solid var(--border-hairline)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <div>
              <div style={{ fontSize: 13, fontWeight: 600 }}>
                Local SQLite cache ({config.placesCacheCount} venues)
              </div>
              <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                Hours TTL: {config.hoursTtlHours}h · Static metadata TTL: {config.metadataTtlDays}d
              </div>
            </div>
            <button type="button" className="btn-outline-pill" onClick={onClearCache}>
              <Trash2 size={12} />
              Clear
            </button>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
            <button type="button" className="btn-outline-pill" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="cta-orange-pill" disabled={saving}>
              Save configuration
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
