import type { z } from 'zod';
import type { AppSettings } from '@shared/types';
import type { settingsPatchSchema } from '@shared/schemas';
import type { DB } from './database/db';
import { json } from './database/db';

export const DEFAULT_SETTINGS: AppSettings = {
  essenceMode: 'earthbound',
  animationIntensity: 0.7,
  reducedMotion: false,
  lowPerformance: false,
  effects: { fog: true, particles: true, grain: true, glow: true, cursorParticles: false },
  audio: { ambient: false, ui: false, volume: 0.4 },
  startupCinematicSeen: false,
  skipStartupCinematic: false,
  defaultLevel: 'intermediate',
  defaultSupervisorId: 'medium',
  routingProviderId: null,
  orchestration: { maxConcurrency: 2, maxSteps: 8, maxDelegationDepth: 1, executionTimeoutMs: 600_000, requestTokenBudget: 60_000 },
  budgets: { dailyUsd: 1, monthlyUsd: 10, dailyTokens: null },
  indexing: { maxFileSizeKb: 2048, maxFiles: 20_000, ocr: false, embeddings: true },
  privacy: { telemetry: false, allowWebRetrieval: false, confirmCloudSend: true },
  hermesToolServer: { enabled: false, port: 47321 },
  shortcuts: { palette: 'Ctrl+K', cancel: 'Ctrl+.', soulMap: 'Ctrl+Shift+M', search: 'Ctrl+P' },
  onboardingComplete: false,
};

export class SettingsService {
  private cache: AppSettings | null = null;
  constructor(private readonly db: DB) {}

  get(): AppSettings {
    if (this.cache) return this.cache;
    const row = this.db.prepare("SELECT value FROM settings WHERE key = 'app'").get() as { value: string } | undefined;
    const stored = json<Partial<AppSettings>>(row?.value, {});
    this.cache = deepMerge(DEFAULT_SETTINGS, stored);
    this.cache.privacy.telemetry = false; // telemetry is not implemented and stays off
    return this.cache;
  }

  update(patch: z.infer<typeof settingsPatchSchema>): AppSettings {
    const next = deepMerge(this.get(), patch as Partial<AppSettings>);
    next.privacy.telemetry = false;
    this.db.prepare("INSERT INTO settings (key, value) VALUES ('app', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(JSON.stringify(next));
    this.cache = next;
    return next;
  }
}

function deepMerge<T>(base: T, patch: Partial<T>): T {
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [k, v] of Object.entries(patch as Record<string, unknown>)) {
    if (v === undefined) continue;
    const b = out[k];
    out[k] = v && typeof v === 'object' && !Array.isArray(v) && b && typeof b === 'object' && !Array.isArray(b)
      ? deepMerge(b, v as Partial<typeof b>)
      : v;
  }
  return out as T;
}
