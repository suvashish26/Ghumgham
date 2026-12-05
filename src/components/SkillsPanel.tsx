import { Pencil, Play, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { CustomSkill, SystemPromptsConfig } from '../../shared/types.js';

interface SkillsPanelProps {
  skills: CustomSkill[];
  systemPrompts: SystemPromptsConfig;
  onCreateSkill: (skill: Omit<CustomSkill, 'id' | 'updatedAt'>) => Promise<void>;
  onUpdateSkill: (id: string, skill: Partial<CustomSkill>) => Promise<void>;
  onDeleteSkill: (id: string) => Promise<void>;
  onRunSkill: (slug: string) => void;
  onSavePrompts: (prompts: Partial<SystemPromptsConfig> & { reset?: boolean }) => Promise<void>;
}

const EMPTY_FORM = {
  slug: '',
  name: '',
  description: '',
  neighborhoodsText: 'Jhamsikhel',
  vibe: 'chill',
  budgetNpr: '1500',
  categoriesText: 'cafe, dinner',
  constraintsText: 'open-now',
  promptTemplate: '',
};

export function SkillsPanel({
  skills,
  systemPrompts,
  onCreateSkill,
  onUpdateSkill,
  onDeleteSkill,
  onRunSkill,
  onSavePrompts,
}: SkillsPanelProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  const [promptsDraft, setPromptsDraft] = useState<SystemPromptsConfig>(systemPrompts);
  const [savingPrompts, setSavingPrompts] = useState(false);
  const [promptsMsg, setPromptsMsg] = useState('');

  const startCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setShowForm(true);
  };

  const startEdit = (sk: CustomSkill) => {
    setEditingId(sk.id);
    setForm({
      slug: sk.slug,
      name: sk.name,
      description: sk.description,
      neighborhoodsText: sk.neighborhoods.join(', '),
      vibe: sk.vibe,
      budgetNpr: sk.budgetNpr ? String(sk.budgetNpr) : '',
      categoriesText: sk.categories.join(', '),
      constraintsText: sk.constraints.join(', '),
      promptTemplate: sk.promptTemplate,
    });
    setShowForm(true);
  };

  const handleSaveSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.slug.trim() || !form.name.trim() || !form.promptTemplate.trim()) return;

    const payload: Omit<CustomSkill, 'id' | 'updatedAt'> = {
      slug: form.slug.trim(),
      name: form.name.trim(),
      description: form.description.trim(),
      neighborhoods: form.neighborhoodsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      vibe: form.vibe.trim() || 'chill',
      budgetNpr: form.budgetNpr ? Number(form.budgetNpr) : null,
      categories: form.categoriesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      constraints: form.constraintsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      promptTemplate: form.promptTemplate.trim(),
    };

    if (editingId) {
      await onUpdateSkill(editingId, payload);
    } else {
      await onCreateSkill(payload);
    }
    setShowForm(false);
    setEditingId(null);
  };

  const handleSavePrompts = async () => {
    setSavingPrompts(true);
    setPromptsMsg('');
    try {
      await onSavePrompts({
        mainGuidePrompt: promptsDraft.mainGuidePrompt,
        routePlannerPrompt: promptsDraft.routePlannerPrompt,
        foodDiscoveryPrompt: promptsDraft.foodDiscoveryPrompt,
      });
      setPromptsMsg('Saved');
      setTimeout(() => setPromptsMsg(''), 2000);
    } finally {
      setSavingPrompts(false);
    }
  };

  const handleResetPrompts = async () => {
    setSavingPrompts(true);
    try {
      await onSavePrompts({ reset: true });
      setPromptsMsg('Reset');
      setTimeout(() => setPromptsMsg(''), 2000);
    } finally {
      setSavingPrompts(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 700 }}>Custom skills & presets</div>
          <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
            Invoke with /slug in Search or AI Planner.
          </div>
        </div>
        <button type="button" className="cta-orange-pill" onClick={startCreate}>
          <Plus size={13} />
          New
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleSaveSkill}
          className="white-card"
          style={{ display: 'flex', flexDirection: 'column', gap: 9 }}
        >
          <div style={{ fontWeight: 700, fontSize: 14 }}>
            {editingId ? 'Edit custom skill' : 'Create custom skill'}
          </div>

          <input
            className="light-input"
            placeholder="Slash slug (e.g. friday-momo)"
            value={form.slug}
            onChange={(e) => setForm({ ...form, slug: e.target.value })}
            required
          />
          <input
            className="light-input"
            placeholder="Display name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            required
          />
          <input
            className="light-input"
            placeholder="Short description"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <input
              className="light-input"
              placeholder="Neighborhoods"
              value={form.neighborhoodsText}
              onChange={(e) => setForm({ ...form, neighborhoodsText: e.target.value })}
            />
            <input
              className="light-input"
              type="number"
              placeholder="Budget NPR"
              value={form.budgetNpr}
              onChange={(e) => setForm({ ...form, budgetNpr: e.target.value })}
            />
          </div>
          <textarea
            className="light-textarea"
            rows={3}
            placeholder="Prompt template..."
            value={form.promptTemplate}
            onChange={(e) => setForm({ ...form, promptTemplate: e.target.value })}
            required
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button
              type="button"
              className="btn-outline-pill"
              onClick={() => {
                setShowForm(false);
                setEditingId(null);
              }}
            >
              Cancel
            </button>
            <button type="submit" className="cta-orange-pill">
              <Save size={12} />
              Save
            </button>
          </div>
        </form>
      )}

      {skills.map((sk) => (
        <div key={sk.id} className="white-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                /{sk.slug} · {sk.name}
              </div>
              <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>{sk.description}</div>
            </div>
            <div style={{ display: 'flex', gap: 4 }}>
              <button
                type="button"
                className="soft-chip"
                title="Run skill"
                onClick={() => onRunSkill(sk.slug)}
              >
                <Play size={11} />
              </button>
              <button
                type="button"
                className="soft-chip"
                title="Edit skill"
                onClick={() => startEdit(sk)}
              >
                <Pencil size={11} />
              </button>
              <button
                type="button"
                className="soft-chip"
                title="Delete skill"
                onClick={() => onDeleteSkill(sk.id)}
              >
                <Trash2 size={11} />
              </button>
            </div>
          </div>
        </div>
      ))}

      {/* Editable System Prompts */}
      <div className="white-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontSize: 13.5, fontWeight: 700 }}>System prompts</div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            {promptsMsg && (
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--open-green)' }}>
                {promptsMsg}
              </span>
            )}
            <button
              type="button"
              className="btn-outline-pill"
              disabled={savingPrompts}
              onClick={handleResetPrompts}
            >
              <RotateCcw size={11} />
              Reset
            </button>
            <button
              type="button"
              className="cta-orange-pill"
              disabled={savingPrompts}
              onClick={handleSavePrompts}
            >
              <Save size={11} />
              Save
            </button>
          </div>
        </div>

        <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-secondary)' }}>
          Main local guide prompt
        </label>
        <textarea
          className="light-textarea"
          rows={3}
          value={promptsDraft.mainGuidePrompt}
          onChange={(e) =>
            setPromptsDraft({ ...promptsDraft, mainGuidePrompt: e.target.value })
          }
        />

        <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-secondary)' }}>
          Route & traffic prompt
        </label>
        <textarea
          className="light-textarea"
          rows={3}
          value={promptsDraft.routePlannerPrompt}
          onChange={(e) =>
            setPromptsDraft({ ...promptsDraft, routePlannerPrompt: e.target.value })
          }
        />

        <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-secondary)' }}>
          Thakali, Newari & cafe prompt
        </label>
        <textarea
          className="light-textarea"
          rows={3}
          value={promptsDraft.foodDiscoveryPrompt}
          onChange={(e) =>
            setPromptsDraft({ ...promptsDraft, foodDiscoveryPrompt: e.target.value })
          }
        />
      </div>
    </div>
  );
}
