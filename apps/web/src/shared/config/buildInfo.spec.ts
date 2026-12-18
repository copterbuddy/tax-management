import {
  formatBangkokDateTime24h,
  getBuildInfo,
  normalizeBuildEnv,
} from '@/shared/config/buildInfo';

describe('buildInfo', () => {
  it('normalizes known environments and falls back to LOCAL', () => {
    expect(normalizeBuildEnv('DEV')).toBe('DEV');
    expect(normalizeBuildEnv('dev')).toBe('DEV');
    expect(normalizeBuildEnv('PRD')).toBe('PRD');
    expect(normalizeBuildEnv('local')).toBe('LOCAL');
    expect(normalizeBuildEnv('')).toBe('LOCAL');
    expect(normalizeBuildEnv(undefined)).toBe('LOCAL');
    expect(normalizeBuildEnv('STAGING')).toBe('LOCAL');
  });

  it('formats timestamps in Asia/Bangkok 24h dd/MM/yyyy HH:mm format', () => {
    // 05:35 UTC = 12:35 UTC+7
    expect(formatBangkokDateTime24h('2026-12-10T05:35:00.000Z')).toBe('10/12/2026 12:35');
    // 17:00 UTC on Dec 9 = 00:00 on Dec 10 in Bangkok (h23 -> 00:00, not 24:00)
    expect(formatBangkokDateTime24h('2026-12-09T17:00:00.000Z')).toBe('10/12/2026 00:00');
    // 16:59 UTC = 23:59 Bangkok
    expect(formatBangkokDateTime24h('2026-12-09T16:59:00.000Z')).toBe('09/12/2026 23:59');
  });

  it('returns null for missing or invalid timestamps', () => {
    expect(formatBangkokDateTime24h(undefined)).toBeNull();
    expect(formatBangkokDateTime24h('')).toBeNull();
    expect(formatBangkokDateTime24h('not-a-date')).toBeNull();
  });

  it('returns safe LOCAL fallback in Jest where Vite defines are not injected', () => {
    const info = getBuildInfo();
    expect(info.env).toBe('LOCAL');
    expect(info.formattedTime).toBeNull();
  });
});
