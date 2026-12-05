import { Database, KeyRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import type {
  AppConfigStatus,
  ChatMessage,
  CustomSkill,
  FavoriteSpot,
  OutingPlan,
  PlaceRecord,
  SystemPromptsConfig,
  UserPreferences,
} from '../shared/types.js';
import { apiClient, type NeighborhoodItem } from './api/client.js';
import { LeftColumn, type DockTab } from './components/LeftColumn.js';
import { PlaceDetailSheet } from './components/PlaceDetailSheet.js';
import { SettingsModal } from './components/SettingsModal.js';
import { ValleyMap } from './components/ValleyMap.js';

const DEFAULT_CONFIG: AppConfigStatus = {
  hasGeminiKey: false,
  hasGoogleMapsKey: false,
  geminiModel: 'gemini-2.5-flash',
  placesCacheCount: 0,
  hoursTtlHours: 3,
  metadataTtlDays: 7,
  liveMode: 'local',
};

export function App() {
  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState<AppConfigStatus>(DEFAULT_CONFIG);
  const [preferences, setPreferences] = useState<UserPreferences | null>(null);
  const [skills, setSkills] = useState<CustomSkill[]>([]);
  const [favorites, setFavorites] = useState<FavoriteSpot[]>([]);
  const [systemPrompts, setSystemPrompts] = useState<SystemPromptsConfig | null>(null);
  const [neighborhoods, setNeighborhoods] = useState<NeighborhoodItem[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [planHistory, setPlanHistory] = useState<OutingPlan[]>([]);

  const [activePlan, setActivePlan] = useState<OutingPlan | undefined>(undefined);
  const [activeSpots, setActiveSpots] = useState<PlaceRecord[]>([]);
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);
  const [detailPlace, setDetailPlace] = useState<PlaceRecord | null>(null);

  const [activeNeighborhood, setActiveNeighborhood] = useState('');
  const [activeBudgetNpr, setActiveBudgetNpr] = useState<number | ''>('');
  const [dockTab, setDockTab] = useState<DockTab>('home');
  const [isSending, setIsSending] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  useEffect(() => {
    apiClient
      .bootstrap()
      .then((data) => {
        setConfig(data.config);
        setPreferences(data.preferences);
        setSkills(data.skills);
        setFavorites(data.favorites);
        setSystemPrompts(data.systemPrompts);
        setNeighborhoods(data.neighborhoods);
        setMessages(data.chatHistory);
        setPlanHistory(data.planHistory);

        const lastAssistant = [...data.chatHistory]
          .reverse()
          .find((m) => m.role === 'assistant');
        if (lastAssistant) {
          setActivePlan(lastAssistant.plan);
          setActiveSpots(lastAssistant.spots ?? []);
          const first = lastAssistant.plan?.stops[0]?.place ?? lastAssistant.spots?.[0] ?? null;
          if (first) {
            setSelectedPlaceId(first.id);
          }
        } else if (data.planHistory[0]) {
          setActivePlan(data.planHistory[0]);
          const first = data.planHistory[0].stops[0]?.place ?? null;
          if (first) setSelectedPlaceId(first.id);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const handleSendMessage = async (text: string) => {
    const userMsg: ChatMessage = {
      id: `local-u-${Date.now()}`,
      role: 'user',
      content: text,
      createdAt: Date.now(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setIsSending(true);

    try {
      const historyPayload = messages.slice(-6).map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const res = await apiClient.sendChat({
        message: text,
        history: historyPayload,
        activeNeighborhood: activeNeighborhood || undefined,
        activeBudgetNpr: typeof activeBudgetNpr === 'number' ? activeBudgetNpr : undefined,
      });

      const assistantMsg: ChatMessage = {
        id: `local-a-${Date.now()}`,
        role: 'assistant',
        content: res.reply,
        command: res.command,
        plan: res.plan,
        spots: res.spots,
        trace: res.trace,
        mode: res.mode,
        grounding: res.grounding,
        createdAt: Date.now(),
      };

      setMessages((prev) => [...prev, assistantMsg]);
      setActivePlan(res.plan);
      setActiveSpots(res.spots ?? []);
      setConfig(res.config);

      if (res.plan) {
        setPlanHistory((prev) => [res.plan!, ...prev.filter((p) => p.id !== res.plan!.id)]);
        const first = res.plan.stops[0]?.place ?? null;
        setSelectedPlaceId(first?.id ?? null);
        setDetailPlace(first);
      } else if (res.spots && res.spots[0]) {
        setSelectedPlaceId(res.spots[0].id);
        setDetailPlace(res.spots[0]);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Request failed';
      setMessages((prev) => [
        ...prev,
        {
          id: `local-err-${Date.now()}`,
          role: 'assistant',
          content: `Could not process request: ${message}`,
          createdAt: Date.now(),
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  const handleToggleFavorite = async (place: PlaceRecord) => {
    const exists = favorites.some((f) => f.placeId === place.id);
    if (exists) {
      const res = await apiClient.removeFavorite(place.id);
      setFavorites(res.favorites);
    } else {
      const res = await apiClient.addFavorite(place);
      setFavorites(res.favorites);
    }
  };

  const findPlaceById = (id: string): PlaceRecord | null => {
    const fromPlan = activePlan?.stops.find((s) => s.place.id === id)?.place;
    if (fromPlan) return fromPlan;
    const fromSpots = activeSpots.find((s) => s.id === id);
    if (fromSpots) return fromSpots;
    const fromFav = favorites.find((f) => f.placeId === id)?.place;
    return fromFav ?? null;
  };

  const activeLegForDetail = detailPlace
    ? activePlan?.stops.find((s) => s.place.id === detailPlace.id)?.legFromPrev
    : undefined;

  if (loading || !preferences || !systemPrompts) {
    return (
      <div
        style={{
          height: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'var(--bg-canvas)',
          color: 'var(--ink-secondary)',
          fontWeight: 600,
        }}
      >
        Loading GhumGham KTM...
      </div>
    );
  }

  return (
    <div className="workspace-shell">
      <LeftColumn
        activeTab={dockTab}
        onChangeTab={setDockTab}
        neighborhoods={neighborhoods}
        activeNeighborhood={activeNeighborhood}
        onSelectNeighborhood={setActiveNeighborhood}
        activeBudgetNpr={activeBudgetNpr}
        onChangeBudget={setActiveBudgetNpr}
        activePlan={activePlan}
        activeSpots={activeSpots}
        selectedPlaceId={selectedPlaceId}
        onSelectPlace={(id) => {
          setSelectedPlaceId(id);
          const found = findPlaceById(id);
          if (found) setDetailPlace(found);
        }}
        onOpenDetail={(place) => {
          setSelectedPlaceId(place.id);
          setDetailPlace(place);
        }}
        messages={messages}
        skills={skills}
        systemPrompts={systemPrompts}
        preferences={preferences}
        favorites={favorites}
        planHistory={planHistory}
        isSending={isSending}
        onSendMessage={handleSendMessage}
        onClearChat={async () => {
          await apiClient.clearChat();
          setMessages([]);
        }}
        onOpenSettings={() => setShowSettings(true)}
        onToggleFavorite={handleToggleFavorite}
        onRemoveFavorite={async (placeId) => {
          const res = await apiClient.removeFavorite(placeId);
          setFavorites(res.favorites);
        }}
        onCreateSkill={async (skill) => {
          const res = await apiClient.createSkill(skill);
          setSkills(res.skills);
        }}
        onUpdateSkill={async (id, skill) => {
          const res = await apiClient.updateSkill(id, skill);
          setSkills(res.skills);
        }}
        onDeleteSkill={async (id) => {
          const res = await apiClient.deleteSkill(id);
          setSkills(res.skills);
        }}
        onSavePrompts={async (prompts) => {
          const res = await apiClient.savePrompts(prompts);
          setSystemPrompts(res.systemPrompts);
        }}
        onSavePreferences={async (prefs) => {
          const res = await apiClient.savePreferences(prefs);
          setPreferences(res.preferences);
        }}
        onLoadPlan={(plan) => {
          setActivePlan(plan);
          const spots = plan.stops.map((s) => s.place);
          setActiveSpots(spots);
          const first = spots[0] ?? null;
          setSelectedPlaceId(first?.id ?? null);
          setDetailPlace(first);
        }}
      />

      <main className="right-column">
        {/* Top Floating Status & Action Pills */}
        <div className="right-top-overlay">
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <span className="overlay-pill-white">
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '9999px',
                  background: config.hasGeminiKey ? '#16A34A' : '#FF5B19',
                }}
              />
              {config.hasGeminiKey ? `Gemini (${config.geminiModel})` : 'Local Planner'}
              {' · '}
              {config.liveMode === 'places'
                ? 'Live Places API'
                : config.liveMode === 'grounding'
                  ? 'Grounded Search + OSM'
                  : 'Curated Valley'}
            </span>

            <span className="overlay-pill-white">
              <Database size={13} color="#FF5B19" />
              {config.placesCacheCount} cached ({config.hoursTtlHours}h / {config.metadataTtlDays}d)
            </span>
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="overlay-pill-dark"
              onClick={() => setShowSettings(true)}
            >
              <KeyRound size={13} />
              API Keys
            </button>
          </div>
        </div>

        <ValleyMap
          neighborhoods={neighborhoods}
          plan={activePlan}
          spots={activeSpots}
          selectedPlaceId={selectedPlaceId}
          onSelectPlace={(id) => {
            setSelectedPlaceId(id);
            const found = findPlaceById(id);
            if (found) setDetailPlace(found);
          }}
          onSelectNeighborhood={(area) => {
            setActiveNeighborhood(area);
            handleSendMessage(`/find-spots open now in ${area}`);
          }}
        />

        {detailPlace && (
          <PlaceDetailSheet
            place={detailPlace}
            legInfo={activeLegForDetail}
            isFavorite={favorites.some((f) => f.placeId === detailPlace.id)}
            onClose={() => setDetailPlace(null)}
            onToggleFavorite={handleToggleFavorite}
          />
        )}
      </main>

      {showSettings && (
        <SettingsModal
          config={config}
          onClose={() => setShowSettings(false)}
          onSaveKeys={async (keys) => {
            const res = await apiClient.saveKeys(keys);
            setConfig(res.config);
          }}
          onClearCache={async () => {
            const res = await apiClient.clearCache();
            setConfig(res.config);
          }}
        />
      )}
    </div>
  );
}

export default App;
