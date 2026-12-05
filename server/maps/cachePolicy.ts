import type { CacheDecision, PlaceRecord } from '../../shared/types.js';

export const HOURS_TTL_MS = 3 * 60 * 60 * 1000; // 3 hours
export const METADATA_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export interface FreshnessCheck {
  needsMetadataRefresh: boolean;
  needsHoursRefresh: boolean;
  decision: CacheDecision;
}

export function evaluatePlaceFreshness(
  place: Pick<PlaceRecord, 'hoursFetchedAt' | 'metadataFetchedAt' | 'source'>,
  now: number = Date.now(),
): FreshnessCheck {
  if (place.source === 'local_seed') {
    return {
      needsMetadataRefresh: true,
      needsHoursRefresh: true,
      decision: 'LOCAL_SEED',
    };
  }

  const metadataAge = now - place.metadataFetchedAt;
  const hoursAge = now - place.hoursFetchedAt;

  const needsMetadataRefresh = metadataAge >= METADATA_TTL_MS;
  const needsHoursRefresh = needsMetadataRefresh || hoursAge >= HOURS_TTL_MS;

  if (needsMetadataRefresh) {
    return {
      needsMetadataRefresh: true,
      needsHoursRefresh: true,
      decision: 'LIVE_FETCH',
    };
  }

  if (needsHoursRefresh) {
    return {
      needsMetadataRefresh: false,
      needsHoursRefresh: true,
      decision: 'REFRESH_HOURS',
    };
  }

  return {
    needsMetadataRefresh: false,
    needsHoursRefresh: false,
    decision: 'HIT',
  };
}

export function normalizeQueryKey(params: {
  query: string;
  neighborhood?: string;
  category?: string;
}): string {
  const parts = [
    params.neighborhood?.trim().toLowerCase() || 'valley',
    params.category?.trim().toLowerCase() || 'all',
    params.query.trim().toLowerCase().replace(/\s+/g, ' '),
  ];
  return parts.join('::');
}
