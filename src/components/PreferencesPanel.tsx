import { ArrowUpRight, Bookmark, History, Save, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { FavoriteSpot, OutingPlan, PlaceRecord, UserPreferences } from '../../shared/types.js';
import type { NeighborhoodItem } from '../api/client.js';

interface PreferencesPanelProps {
  preferences: UserPreferences;
  neighborhoods: NeighborhoodItem[];
  favorites: FavoriteSpot[];
  planHistory: OutingPlan[];
  mode: 'favorites' | 'preferences';
  onSavePreferences: (prefs: UserPreferences) => Promise<void>;
  onRemoveFavorite: (placeId: string) => Promise<void>;
  onOpenPlace: (place: PlaceRecord) => void;
  onLoadPlan: (plan: OutingPlan) => void;
}

export function PreferencesPanel({
  preferences,
  neighborhoods,
  favorites,
  planHistory,
  mode,
  onSavePreferences,
  onRemoveFavorite,
  onOpenPlace,
  onLoadPlan,
}: PreferencesPanelProps) {
  const [draft, setDraft] = useState<UserPreferences>(preferences);
  const [vibesText, setVibesText] = useState(preferences.preferredVibes.join(', '));
  const [savedNotice, setSavedNotice] = useState('');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSavePreferences({
      ...draft,
      preferredVibes: vibesText
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean),
    });
    setSavedNotice('Saved');
    setTimeout(() => setSavedNotice(''), 2000);
  };

  if (mode === 'preferences') {
    return (
      <form
        onSubmit={handleSave}
        className="white-card"
        style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontSize: 14, fontWeight: 700 }}>Outing preferences</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {savedNotice && (
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--open-green)' }}>
                {savedNotice}
              </span>
            )}
            <button type="submit" className="cta-orange-pill">
              <Save size={12} />
              Save
            </button>
          </div>
        </div>

        <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-secondary)' }}>
          Home neighborhood
        </label>
        <select
          className="light-select"
          value={draft.homeNeighborhood}
          onChange={(e) => setDraft({ ...draft, homeNeighborhood: e.target.value })}
        >
          {neighborhoods.map((n) => (
            <option key={n.name} value={n.name}>
              {n.name}
            </option>
          ))}
        </select>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-secondary)' }}>
              Default budget (NPR)
            </label>
            <input
              type="number"
              className="light-input"
              value={draft.defaultBudgetNpr}
              onChange={(e) =>
                setDraft({ ...draft, defaultBudgetNpr: Number(e.target.value) || 1500 })
              }
            />
          </div>

          <div>
            <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-secondary)' }}>
              Transport
            </label>
            <select
              className="light-select"
              value={draft.transportMode}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  transportMode: e.target.value as UserPreferences['transportMode'],
                })
              }
            >
              <option value="scooter">Scooter</option>
              <option value="car">Car</option>
              <option value="ride_share">Ride-share</option>
              <option value="walk">Walking</option>
            </select>
          </div>
        </div>

        <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-secondary)' }}>
          Preferred vibes
        </label>
        <input
          className="light-input"
          value={vibesText}
          onChange={(e) => setVibesText(e.target.value)}
        />

        <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-secondary)' }}>
          Dietary & seating notes
        </label>
        <input
          className="light-input"
          value={draft.dietaryNotes}
          onChange={(e) => setDraft({ ...draft, dietaryNotes: e.target.value })}
        />

        <label
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            fontSize: 12.5,
            color: 'var(--ink-secondary)',
            cursor: 'pointer',
          }}
        >
          <input
            type="checkbox"
            checked={draft.avoidRushHourCorridors}
            onChange={(e) =>
              setDraft({ ...draft, avoidRushHourCorridors: e.target.checked })
            }
          />
          Avoid peak Bagmati & Ring Road bottlenecks
        </label>
      </form>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="white-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700 }}>
          <Bookmark size={14} color="#FF5B19" />
          Saved favorite spots ({favorites.length})
        </div>

        {favorites.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>
            Open any venue card and tap Save spot to keep your favorite Kathmandu places here.
          </div>
        ) : (
          favorites.map((fav) => (
            <div
              key={fav.placeId}
              style={{
                paddingTop: 8,
                borderTop: '1px solid var(--border-hairline)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <div
                style={{ cursor: 'pointer', flex: 1 }}
                onClick={() => onOpenPlace(fav.place)}
              >
                <div style={{ fontWeight: 600, fontSize: 13.5 }}>{fav.place.name}</div>
                <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                  {fav.place.neighborhood} · रु. {fav.place.estimatedCostNpr}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="soft-chip"
                  onClick={() => onOpenPlace(fav.place)}
                >
                  <ArrowUpRight size={12} />
                </button>
                <button
                  type="button"
                  className="soft-chip"
                  onClick={() => onRemoveFavorite(fav.placeId)}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="white-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700 }}>
          <History size={14} color="#FF5B19" />
          Recent outing plans ({planHistory.length})
        </div>

        {planHistory.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>
            Planned itineraries are stored in local SQLite history.
          </div>
        ) : (
          planHistory.map((p) => (
            <div
              key={p.id}
              style={{
                paddingTop: 8,
                borderTop: '1px solid var(--border-hairline)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <div>
                <div style={{ fontWeight: 600, fontSize: 13.5 }}>{p.title}</div>
                <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                  {p.stops.length} stops · रु. {p.totalEstimatedNpr}
                </div>
              </div>
              <button
                type="button"
                className="btn-outline-pill"
                onClick={() => onLoadPlan(p)}
              >
                Load
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
