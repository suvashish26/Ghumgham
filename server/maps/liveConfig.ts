export interface LiveServicesConfig {
  nominatimUserAgent: string;
  osrmBaseUrl: string;
  offline: boolean;
}

const DEFAULT_NOMINATIM_USER_AGENT =
  'GhumGhamKTM/1.0 (Kathmandu Valley trip planner; contact: ghumgham@example.com)';

let runtimeOverride: Partial<LiveServicesConfig> = {};

export function setLiveServicesOverride(next: Partial<LiveServicesConfig>): void {
  runtimeOverride = { ...runtimeOverride, ...next };
}

export function resolveLiveConfig(): LiveServicesConfig {
  const env =
    typeof process !== 'undefined' && process.env ? process.env : ({} as Record<string, string>);
  const offline = env.GHUMGHAM_OFFLINE === '1';
  return {
    nominatimUserAgent:
      runtimeOverride.nominatimUserAgent ||
      env.NOMINATIM_USER_AGENT?.trim() ||
      DEFAULT_NOMINATIM_USER_AGENT,
    osrmBaseUrl:
      runtimeOverride.osrmBaseUrl ??
      (offline ? '' : env.OSRM_BASE_URL?.trim() || 'https://routing.openstreetmap.de'),
    offline: runtimeOverride.offline ?? offline,
  };
}
