import { Activity, ChevronDown, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import type { CacheDecision, ToolTraceEntry } from '../../shared/types.js';

interface ToolTraceProps {
  trace: ToolTraceEntry[];
}

function decisionLabel(decision: CacheDecision): string {
  switch (decision) {
    case 'HIT':
      return 'Cache hit (0 API calls)';
    case 'REFRESH_HOURS':
      return 'Hours refreshed (>3h)';
    case 'LIVE_FETCH':
      return 'Live Google Places';
    case 'GROUNDED':
      return 'Grounded live search';
    case 'LOCAL_SEED':
      return 'Valley dataset';
    case 'COMPUTED':
      return 'Computed';
  }
}

export function ToolTrace({ trace }: ToolTraceProps) {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  if (trace.length === 0) {
    return (
      <div className="white-card" style={{ color: 'var(--ink-secondary)', fontSize: 13 }}>
        <div style={{ fontWeight: 700, color: 'var(--ink-primary)', marginBottom: 4 }}>
          Tool execution trace
        </div>
        Tool calls log SQLite cache freshness (3h open hours / 7d static metadata), compact JSON
        responses, and token estimates.
      </div>
    );
  }

  const totalTokens = trace.reduce((sum, t) => sum + t.tokenEstimate, 0);
  const totalMs = trace.reduce((sum, t) => sum + t.durationMs, 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div
        className="white-card"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '11px 14px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700, fontSize: 13 }}>
          <Activity size={14} color="#FF5B19" />
          {trace.length} tool steps
        </div>
        <span style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
          {totalMs} ms · ~{totalTokens} tokens
        </span>
      </div>

      {trace.map((item) => {
        const open = Boolean(expandedIds[item.id]);
        return (
          <div key={item.id} className="white-card" style={{ padding: '11px 14px' }}>
            <button
              type="button"
              onClick={() =>
                setExpandedIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
              }
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                textAlign: 'left',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                <span style={{ fontWeight: 700, fontSize: 13 }}>{item.toolName}</span>
                <span className="soft-chip" style={{ padding: '2px 8px', fontSize: 11 }}>
                  {decisionLabel(item.cacheDecision)}
                </span>
              </div>
              <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                {item.durationMs}ms
              </span>
            </button>

            {open && (
              <div style={{ marginTop: 8 }}>
                <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--ink-secondary)' }}>
                  Arguments
                </div>
                <pre className="trace-code">{JSON.stringify(item.args, null, 2)}</pre>
                <div
                  style={{
                    fontSize: 11.5,
                    fontWeight: 600,
                    color: 'var(--ink-secondary)',
                    marginTop: 8,
                  }}
                >
                  Compact JSON response
                </div>
                <pre className="trace-code">{JSON.stringify(item.compactResult, null, 2)}</pre>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
