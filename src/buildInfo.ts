declare const __APP_ENV__: string | undefined;
declare const __DEPLOYED_AT__: string | undefined;

export type AppEnvironment = 'DEV' | 'PRD' | 'LOCAL';

export interface BuildInfo {
  env: AppEnvironment;
  deployedAt: string | null;
  formattedTime: string | null;
}

const BANGKOK_TIMEZONE = 'Asia/Bangkok';

const bangkokFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: BANGKOK_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function normalizeBuildEnv(raw?: string | null): AppEnvironment {
  const upper = (raw ?? '').trim().toUpperCase();
  if (upper === 'DEV' || upper === 'PRD' || upper === 'LOCAL') {
    return upper;
  }
  return 'LOCAL';
}

/**
 * Formats an ISO timestamp in Asia/Bangkok (UTC+7) using 24-hour time
 * and `dd/MM/yyyy` date order (`dd/MM/yyyy HH:mm`).
 */
export function formatBangkokDateTime24h(isoTimestamp?: string | null): string | null {
  if (!isoTimestamp) return null;
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return null;

  const parts = bangkokFormatter.formatToParts(date);
  const byType: Record<string, string> = {};
  for (const part of parts) {
    byType[part.type] = part.value;
  }

  if (!byType.day || !byType.month || !byType.year || !byType.hour || !byType.minute) {
    return null;
  }

  return `${byType.day}/${byType.month}/${byType.year} ${byType.hour}:${byType.minute}`;
}

export function getBuildInfo(): BuildInfo {
  const rawEnv = typeof __APP_ENV__ !== 'undefined' ? __APP_ENV__ : undefined;
  const rawDeployedAt = typeof __DEPLOYED_AT__ !== 'undefined' ? __DEPLOYED_AT__ : undefined;
  const env = normalizeBuildEnv(rawEnv);
  const formattedTime = formatBangkokDateTime24h(rawDeployedAt);

  return {
    env,
    deployedAt: rawDeployedAt ?? null,
    formattedTime,
  };
}
