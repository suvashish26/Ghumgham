import {
  ArrowUpRight,
  Bell,
  Bookmark,
  Compass,
  ExternalLink,
  Home,
  Map as MapIcon,
  MessageSquareText,
  Navigation,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import type {
  ChatMessage,
  CustomSkill,
  FavoriteSpot,
  OutingPlan,
  PlaceRecord,
  SystemPromptsConfig,
  UserPreferences,
} from '../../shared/types.js';
import type { NeighborhoodItem } from '../api/client.js';
import { NeighborhoodAvatarArt, VenueEditorialArt } from './EditorialMedia.js';
import { PreferencesPanel } from './PreferencesPanel.js';
import { SkillsPanel } from './SkillsPanel.js';
import { MiniMapPreview } from './ValleyMap.js';

export type DockTab = 'home' | 'route' | 'planner' | 'saved';

interface LeftColumnProps {
  activeTab: DockTab;
  onChangeTab: (tab: DockTab) => void;
  neighborhoods: NeighborhoodItem[];
  activeNeighborhood: string;
  onSelectNeighborhood: (area: string) => void;
  activeBudgetNpr: number | '';
  onChangeBudget: (npr: number | '') => void;
  activePlan?: OutingPlan;
  activeSpots: PlaceRecord[];
  selectedPlaceId: string | null;
  onSelectPlace: (placeId: string) => void;
  onOpenDetail: (place: PlaceRecord) => void;
  messages: ChatMessage[];
  skills: CustomSkill[];
  systemPrompts: SystemPromptsConfig;
  preferences: UserPreferences;
  favorites: FavoriteSpot[];
  planHistory: OutingPlan[];
  isSending: boolean;
  onSendMessage: (text: string) => void;
  onClearChat: () => void;
  onOpenSettings: () => void;
  onToggleFavorite: (place: PlaceRecord) => void;
  onRemoveFavorite: (placeId: string) => Promise<void>;
  onCreateSkill: (skill: Omit<CustomSkill, 'id' | 'updatedAt'>) => Promise<void>;
  onUpdateSkill: (id: string, skill: Partial<CustomSkill>) => Promise<void>;
  onDeleteSkill: (id: string) => Promise<void>;
  onSavePrompts: (prompts: Partial<SystemPromptsConfig> & { reset?: boolean }) => Promise<void>;
  onSavePreferences: (prefs: UserPreferences) => Promise<void>;
  onLoadPlan: (plan: OutingPlan) => void;
}

const CAROUSEL_AREAS = [
  'Boudha',
  'Jhamsikhel',
  'Lazimpat',
  'Patan',
  'Balaju',
  'Swayambhu',
];

const SLASH_COMMANDS = [
  '/plan-outing',
  '/find-spots',
  '/thakali-and-food',
  '/check-route',
  '/surprise-plan',
];

const QUICK_EXAMPLES = [
  'where should we go right now near Jhamsikhel that is still open?',
  'plan a budget-friendly evening hangout with good coffee and dinner under Rs. 1500 per person',
  'find a family-friendly Saturday spot with parking and garden seating',
  '/surprise-plan evening chill after 5 PM',
];

function getTimeModeLabel(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Morning Mode';
  if (h < 17) return 'Afternoon Mode';
  return 'Evening Mode';
}

export function LeftColumn({
  activeTab,
  onChangeTab,
  neighborhoods,
  activeNeighborhood,
  onSelectNeighborhood,
  activeBudgetNpr,
  onChangeBudget,
  activePlan,
  activeSpots,
  selectedPlaceId,
  onSelectPlace,
  onOpenDetail,
  messages,
  skills,
  systemPrompts,
  preferences,
  favorites,
  planHistory,
  isSending,
  onSendMessage,
  onClearChat,
  onOpenSettings,
  onRemoveFavorite,
  onCreateSkill,
  onUpdateSkill,
  onDeleteSkill,
  onSavePrompts,
  onSavePreferences,
  onLoadPlan,
}: LeftColumnProps) {
  const [heroInput, setHeroInput] = useState('');
  const [savedSubTab, setSavedSubTab] = useState<'favorites' | 'skills' | 'prefs'>('favorites');

  const topPlace: PlaceRecord | undefined =
    activePlan?.stops[0]?.place ?? activeSpots[0];

  const restStops = activePlan?.stops.slice(1) ?? [];
  const restSpots = !activePlan ? activeSpots.slice(1) : [];

  const handleSearchSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = heroInput.trim();
    if (!trimmed || isSending) return;
    onSendMessage(trimmed);
    setHeroInput('');
  };

  const handleNeighborhoodClick = (area: string) => {
    const next = activeNeighborhood === area ? '' : area;
    onSelectNeighborhood(next);
    if (next) {
      onSendMessage(`/find-spots open now in ${next}`);
    }
  };

  const topStopDistance =
    activePlan?.stops[1]?.legFromPrev?.distanceKm ??
    activePlan?.stops[0]?.legFromPrev?.distanceKm ??
    1.8;

  const topStopCost = topPlace?.estimatedCostNpr ?? 800;

  return (
    <aside className="left-column">
      <div className="left-scroll">
        {/* Top Header */}
        <header className="mobile-header">
          <div className="greeting-pill">
            <span className="avatar-circle">G</span>
            <div style={{ lineHeight: 1.2 }}>
              <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--ink-primary)' }}>
                Kathmandu Valley
              </div>
              <div style={{ fontSize: 11, fontWeight: 500, color: 'var(--ink-secondary)' }}>
                {getTimeModeLabel()}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              className="circle-icon-btn"
              title="Saved spots & plans"
              onClick={() => onChangeTab('saved')}
            >
              <Bell size={17} />
              {(favorites.length > 0 || planHistory.length > 0) && (
                <span className="notif-dot" />
              )}
            </button>
            <button
              type="button"
              className="circle-icon-btn"
              title="API keys & SQLite cache"
              onClick={onOpenSettings}
            >
              <Settings size={17} />
            </button>
          </div>
        </header>

        {/* TAB 1: HOME (Hero Prompt + Neighborhood Carousel + Featured Bento + Stacked Stops) */}
        {activeTab === 'home' && (
          <>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <h1 className="hero-headline">Let's plan your outing</h1>

              <form onSubmit={handleSearchSubmit} className="hero-search-pill">
                <Search size={16} color="#6B7280" style={{ flexShrink: 0 }} />
                <input
                  className="hero-search-input"
                  placeholder="Quiet rooftop cafe in Boudha..."
                  value={heroInput}
                  onChange={(e) => setHeroInput(e.target.value)}
                />
                <button
                  type="submit"
                  className="cta-orange-pill"
                  disabled={!heroInput.trim() || isSending}
                >
                  {isSending ? 'Planning...' : 'Plan Route'}
                </button>
              </form>

              {/* Quick Slash Chips */}
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {SLASH_COMMANDS.map((cmd) => (
                  <button
                    key={cmd}
                    type="button"
                    className={`soft-chip ${heroInput.startsWith(cmd) ? 'active' : ''}`}
                    onClick={() => setHeroInput(`${cmd} `)}
                  >
                    {cmd}
                  </button>
                ))}
              </div>
            </div>

            {/* Neighborhood Quick-Filter Carousel */}
            <div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 8,
                }}
              >
                <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink-secondary)' }}>
                  Explore neighborhoods
                </span>
                {activeNeighborhood && (
                  <button
                    type="button"
                    onClick={() => onSelectNeighborhood('')}
                    style={{ fontSize: 12, fontWeight: 600, color: 'var(--accent)' }}
                  >
                    Reset ({activeNeighborhood})
                  </button>
                )}
              </div>

              <div className="neighborhood-carousel">
                {CAROUSEL_AREAS.map((area) => {
                  const isActive = activeNeighborhood === area;
                  return (
                    <button
                      key={area}
                      type="button"
                      className={`neighborhood-item ${isActive ? 'active' : ''}`}
                      onClick={() => handleNeighborhoodClick(area)}
                    >
                      <div className="neighborhood-avatar">
                        <div
                          style={{
                            width: '100%',
                            height: '100%',
                            borderRadius: '9999px',
                            overflow: 'hidden',
                          }}
                        >
                          <NeighborhoodAvatarArt neighborhood={area} />
                        </div>
                      </div>
                      <span className="neighborhood-label">{area}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Featured Bento Recommendation Card */}
            {topPlace ? (
              <div className="bento-card">
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: 12,
                  }}
                >
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-secondary)' }}>
                    Top recommendation
                  </span>
                  <span
                    style={{
                      fontSize: 11.5,
                      fontWeight: 600,
                      color: topPlace.openNow === false ? 'var(--closed-red)' : 'var(--open-green)',
                      background:
                        topPlace.openNow === false ? 'var(--closed-red-bg)' : 'var(--open-green-bg)',
                      padding: '3px 9px',
                      borderRadius: 9999,
                    }}
                  >
                    {topPlace.openNow === false ? 'Closed' : 'Open now'}
                  </span>
                </div>

                <div className="bento-asymmetric">
                  {/* Left ~55%: Photo tile + title/subtitle */}
                  <div
                    style={{ cursor: 'pointer' }}
                    onClick={() => onOpenDetail(topPlace)}
                  >
                    <div className="bento-photo-tile">
                      <VenueEditorialArt place={topPlace} />
                      <div className="floating-rating-pill">
                        <Star size={12} fill="#FF5B19" color="#FF5B19" />
                        <span>
                          {topPlace.rating?.toFixed(1) ?? '4.5'}
                          {topPlace.userRatingCount
                            ? ` (${topPlace.userRatingCount >= 1000 ? `${(topPlace.userRatingCount / 1000).toFixed(1)}k` : topPlace.userRatingCount})`
                            : ''}
                        </span>
                      </div>
                    </div>

                    <h2 className="bento-place-title">{topPlace.name}</h2>
                    <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                      {topPlace.neighborhood}, Kathmandu
                    </div>
                  </div>

                  {/* Right ~45%: Orange Metric Tile + Mini Map + Circular Arrow CTA */}
                  <div className="bento-right-stack">
                    <div className="orange-metric-tile">
                      <div>
                        <div className="metric-label">Distance</div>
                        <div className="metric-value">{topStopDistance} km</div>
                      </div>
                      <div>
                        <div className="metric-label">Est. Cost</div>
                        <div className="metric-value">रु. {topStopCost}</div>
                      </div>
                    </div>

                    <MiniMapPreview plan={activePlan} spots={activeSpots} />

                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        className="circle-arrow-btn"
                        title="Open stop details & route"
                        onClick={() => onOpenDetail(topPlace)}
                      >
                        <ArrowUpRight size={19} />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="bento-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ fontSize: 16, fontWeight: 700 }}>Start a local Kathmandu plan</div>
                <div style={{ fontSize: 13.5, color: 'var(--ink-secondary)' }}>
                  Tap a neighborhood above or try one of these local prompts:
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                  {QUICK_EXAMPLES.map((q) => (
                    <button
                      key={q}
                      type="button"
                      className="stop-bento-row"
                      style={{ textAlign: 'left', borderRadius: 16 }}
                      onClick={() => onSendMessage(q)}
                    >
                      <Compass size={16} color="#FF5B19" style={{ flexShrink: 0 }} />
                      <span style={{ fontSize: 13, fontWeight: 500 }}>{q}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Remaining Stops / Spots Stack */}
            {restStops.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink-secondary)' }}>
                    Next stops on your route
                  </span>
                  <button
                    type="button"
                    onClick={() => onChangeTab('route')}
                    style={{ fontSize: 12, fontWeight: 600, color: 'var(--accent)' }}
                  >
                    View full timeline
                  </button>
                </div>
                {restStops.map((stop) => (
                  <div
                    key={stop.place.id}
                    className={`stop-bento-row ${selectedPlaceId === stop.place.id ? 'selected' : ''}`}
                    onClick={() => onOpenDetail(stop.place)}
                  >
                    <span className="stop-number-badge">{stop.order}</span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: 14,
                          fontWeight: 700,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {stop.place.name}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                        {stop.place.neighborhood} · {stop.timeWindow} · रु. {stop.place.estimatedCostNpr}
                      </div>
                    </div>
                    <ArrowUpRight size={16} color="#FF5B19" />
                  </div>
                ))}
              </div>
            )}

            {restSpots.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink-secondary)' }}>
                  More matching spots
                </span>
                {restSpots.map((spot, idx) => (
                  <div
                    key={spot.id}
                    className={`stop-bento-row ${selectedPlaceId === spot.id ? 'selected' : ''}`}
                    onClick={() => onOpenDetail(spot)}
                  >
                    <span className="stop-number-badge">{idx + 2}</span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: 14,
                          fontWeight: 700,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {spot.name}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                        {spot.neighborhood} · ★ {spot.rating?.toFixed(1) ?? '4.5'} · रु. {spot.estimatedCostNpr}
                      </div>
                    </div>
                    <ArrowUpRight size={16} color="#FF5B19" />
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {/* TAB 2: ROUTE MAP (Timeline, Commute Legs, Backups, Google Maps) */}
        {activeTab === 'route' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 className="hero-headline" style={{ fontSize: 22 }}>
                Itinerary & route
              </h2>
              {activePlan && (
                <a
                  href={activePlan.fullRouteMapsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="cta-orange-pill"
                  style={{ textDecoration: 'none' }}
                >
                  <Navigation size={13} />
                  Maps
                </a>
              )}
            </div>

            {activePlan ? (
              <>
                <div className="white-card">
                  <div style={{ fontSize: 16, fontWeight: 700 }}>{activePlan.title}</div>
                  <div style={{ fontSize: 13, color: 'var(--ink-secondary)', marginTop: 3 }}>
                    {activePlan.summary}
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
                    <span className="soft-chip">रु. {activePlan.totalEstimatedNpr} / person</span>
                    <span className="soft-chip">{activePlan.totalCommuteMinutes} min transit</span>
                    <span className="soft-chip">{activePlan.commandUsed}</span>
                  </div>
                </div>

                {activePlan.stops.map((stop) => (
                  <div key={`${stop.order}-${stop.place.id}`}>
                    {stop.legFromPrev && (
                      <div
                        style={{
                          marginLeft: 18,
                          padding: '6px 0 6px 14px',
                          borderLeft: '2px dashed #E2DED4',
                          fontSize: 12,
                          color: 'var(--ink-secondary)',
                          display: 'flex',
                          justifyContent: 'space-between',
                          gap: 8,
                        }}
                      >
                        <span>
                          {stop.legFromPrev.distanceKm} km · {stop.legFromPrev.estimatedMinutes} min ·{' '}
                          {stop.legFromPrev.trafficNote}
                        </span>
                        <a
                          href={stop.legFromPrev.mapsDirectionsUrl}
                          target="_blank"
                          rel="noreferrer"
                          style={{ flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: 3 }}
                        >
                          Dir <ExternalLink size={11} />
                        </a>
                      </div>
                    )}

                    <div
                      className={`stop-bento-row ${selectedPlaceId === stop.place.id ? 'selected' : ''}`}
                      onClick={() => {
                        onSelectPlace(stop.place.id);
                        onOpenDetail(stop.place);
                      }}
                    >
                      <span className="stop-number-badge">{stop.order}</span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 14.5, fontWeight: 700 }}>{stop.place.name}</div>
                        <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                          {stop.role} · {stop.timeWindow}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--ink-secondary)', marginTop: 2 }}>
                          Must-order: {stop.place.mustOrder.slice(0, 2).join(', ') || 'House special'}
                        </div>
                      </div>
                      <ArrowUpRight size={16} color="#FF5B19" />
                    </div>
                  </div>
                ))}

                {activePlan.backupOptions.length > 0 && (
                  <div className="white-card">
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        fontSize: 13.5,
                        fontWeight: 700,
                      }}
                    >
                      <ShieldCheck size={15} color="#FF5B19" />
                      Indoor / outdoor backup options
                    </div>
                    <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {activePlan.backupOptions.map((b, i) => (
                        <div key={i} style={{ fontSize: 12.5 }}>
                          <strong>{b.condition}:</strong> {b.name} ({b.neighborhood}) —{' '}
                          <span style={{ color: 'var(--ink-secondary)' }}>{b.reason}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="white-card" style={{ color: 'var(--ink-secondary)' }}>
                No active route yet. Use the search bar on Home or `/plan-outing` in AI Planner to
                sequence 3–4 Valley stops.
              </div>
            )}
          </div>
        )}

        {/* TAB 3: AI PLANNER (Conversation, Custom Skill Pills, Live Tool Trace) */}
        {activeTab === 'planner' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 className="hero-headline" style={{ fontSize: 22 }}>
                AI local guide
              </h2>
              {messages.length > 0 && (
                <button type="button" className="btn-outline-pill" onClick={onClearChat}>
                  <Trash2 size={12} />
                  Clear
                </button>
              )}
            </div>

            {/* Budget & Area Filters */}
            <div style={{ display: 'flex', gap: 8 }}>
              <select
                className="light-select"
                value={activeNeighborhood}
                onChange={(e) => onSelectNeighborhood(e.target.value)}
              >
                <option value="">Any neighborhood</option>
                {neighborhoods.map((n) => (
                  <option key={n.name} value={n.name}>
                    {n.name}
                  </option>
                ))}
              </select>

              <select
                className="light-select"
                value={activeBudgetNpr}
                onChange={(e) =>
                  onChangeBudget(e.target.value ? Number(e.target.value) : '')
                }
              >
                <option value="">Any budget</option>
                <option value={800}>Under रु. 800</option>
                <option value={1500}>Under रु. 1,500</option>
                <option value={2500}>Under रु. 2,500</option>
              </select>
            </div>

            {/* Prompt Input */}
            <form onSubmit={handleSearchSubmit} className="hero-search-pill">
              <Sparkles size={15} color="#FF5B19" style={{ flexShrink: 0 }} />
              <input
                className="hero-search-input"
                placeholder="/plan-outing, /thakali-and-food, or ask..."
                value={heroInput}
                onChange={(e) => setHeroInput(e.target.value)}
              />
              <button
                type="submit"
                className="cta-orange-pill"
                disabled={!heroInput.trim() || isSending}
              >
                Run
              </button>
            </form>

            {/* Custom Skill Chips */}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {SLASH_COMMANDS.map((cmd) => (
                <button
                  key={cmd}
                  type="button"
                  className="soft-chip"
                  onClick={() => setHeroInput(`${cmd} `)}
                >
                  {cmd}
                </button>
              ))}
              {skills.slice(0, 4).map((sk) => (
                <button
                  key={sk.id}
                  type="button"
                  className="soft-chip"
                  onClick={() => onSendMessage(`/${sk.slug}`)}
                >
                  /{sk.slug}
                </button>
              ))}
            </div>

            {/* Message Thread */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {messages.map((m) => (
                <div
                  key={m.id}
                  className="white-card"
                  style={{
                    background: m.role === 'user' ? '#222222' : '#FFFFFF',
                    color: m.role === 'user' ? '#FFFFFF' : 'var(--ink-primary)',
                    borderRadius: 20,
                    padding: '12px 14px',
                    whiteSpace: 'pre-wrap',
                    fontSize: 13.5,
                  }}
                >
                  {m.role === 'assistant' && (
                    <div
                      style={{
                        fontSize: 11.5,
                        fontWeight: 600,
                        color: 'var(--accent)',
                        marginBottom: 4,
                      }}
                    >
                      GhumGham · {m.command ?? 'guide'} ·{' '}
                      {m.mode === 'gemini_live' ? 'Gemini live' : 'Local planner'}
                    </div>
                  )}
                  {m.content}
                  {m.role === 'assistant' &&
                    m.grounding &&
                    m.grounding.sources.length > 0 && (
                      <div
                        style={{
                          marginTop: 8,
                          borderTop: '1px solid var(--border-hairline)',
                          paddingTop: 6,
                        }}
                      >
                        <div
                          style={{
                            fontSize: 10.5,
                            fontWeight: 600,
                            color: 'var(--ink-secondary)',
                            marginBottom: 4,
                          }}
                        >
                          Sources · Map data © OpenStreetMap contributors
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                          {m.grounding.sources.slice(0, 5).map((s) => (
                            <a
                              key={s.uri}
                              href={s.uri}
                              target="_blank"
                              rel="noreferrer"
                              style={{
                                fontSize: 11.5,
                                color: 'var(--accent)',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                              }}
                            >
                              <ExternalLink size={10} />
                              {s.title}
                            </a>
                          ))}
                        </div>
                        {m.grounding.renderedContent && (
                          <div
                            style={{ marginTop: 6 }}
                            dangerouslySetInnerHTML={{ __html: m.grounding.renderedContent }}
                          />
                        )}
                      </div>
                    )}
                </div>
              ))}
              {isSending && (
                <div className="white-card" style={{ color: 'var(--ink-secondary)' }}>
                  Checking Valley cache, live open status, and route order...
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: SAVED (Favorites, Skills CRUD, Preferences, System Prompts, History) */}
        {activeTab === 'saved' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <h2 className="hero-headline" style={{ fontSize: 22 }}>
              Saved & settings
            </h2>

            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`soft-chip ${savedSubTab === 'favorites' ? 'active' : ''}`}
                onClick={() => setSavedSubTab('favorites')}
              >
                Favorites & history ({favorites.length})
              </button>
              <button
                type="button"
                className={`soft-chip ${savedSubTab === 'skills' ? 'active' : ''}`}
                onClick={() => setSavedSubTab('skills')}
              >
                Skills & prompts ({skills.length})
              </button>
              <button
                type="button"
                className={`soft-chip ${savedSubTab === 'prefs' ? 'active' : ''}`}
                onClick={() => setSavedSubTab('prefs')}
              >
                Preferences
              </button>
            </div>

            {savedSubTab === 'skills' ? (
              <SkillsPanel
                skills={skills}
                systemPrompts={systemPrompts}
                onCreateSkill={onCreateSkill}
                onUpdateSkill={onUpdateSkill}
                onDeleteSkill={onDeleteSkill}
                onRunSkill={(slug) => {
                  onSendMessage(`/${slug}`);
                  onChangeTab('home');
                }}
                onSavePrompts={onSavePrompts}
              />
            ) : (
              <PreferencesPanel
                preferences={preferences}
                neighborhoods={neighborhoods}
                favorites={favorites}
                planHistory={planHistory}
                mode={savedSubTab === 'favorites' ? 'favorites' : 'preferences'}
                onSavePreferences={onSavePreferences}
                onRemoveFavorite={onRemoveFavorite}
                onOpenPlace={onOpenDetail}
                onLoadPlan={(plan) => {
                  onLoadPlan(plan);
                  onChangeTab('route');
                }}
              />
            )}
          </div>
        )}
      </div>

      {/* Floating Charcoal Bottom Navigation Dock */}
      <div className="floating-dock-wrap">
        <nav className="floating-dock" aria-label="Primary navigation">
          <button
            type="button"
            className={`dock-tab ${activeTab === 'home' ? 'active' : ''}`}
            onClick={() => onChangeTab('home')}
          >
            <Home size={18} />
            {activeTab === 'home' && <span>Home</span>}
          </button>

          <button
            type="button"
            className={`dock-tab ${activeTab === 'route' ? 'active' : ''}`}
            onClick={() => onChangeTab('route')}
          >
            <MapIcon size={18} />
            {activeTab === 'route' && <span>Route</span>}
          </button>

          <button
            type="button"
            className={`dock-tab ${activeTab === 'planner' ? 'active' : ''}`}
            onClick={() => onChangeTab('planner')}
          >
            <MessageSquareText size={18} />
            {activeTab === 'planner' && <span>Planner</span>}
          </button>

          <button
            type="button"
            className={`dock-tab ${activeTab === 'saved' ? 'active' : ''}`}
            onClick={() => onChangeTab('saved')}
          >
            <Bookmark size={18} />
            {activeTab === 'saved' && <span>Saved</span>}
          </button>
        </nav>
      </div>
    </aside>
  );
}
