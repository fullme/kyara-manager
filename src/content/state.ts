import { KyaraSettings, DEFAULT_SETTINGS, normalizeSettings } from '../types/settings';
import { ActiveListingInfo, PullEventDetail } from './types';
import { setLanguage } from '../lib/i18n';

export const state = {
  currentSettings: { ...DEFAULT_SETTINGS } as KyaraSettings,
  isCycleRunning: false,
  isMarketWatchRunning: false,
  isOperationRunning: false,
  updatePending: false,
  disposed: false,
  isLiveOpening: false,
  isGamesRunning: false,
  spaPilotOwner: null as string | null,
  /** Set by scheduled cycles only: lets long loops stop as soon as the user turns the autopilot off. */
  abortWhenMasterOff: false,
  loopTimer: null as any,
  previousActiveListings: new Map<string, ActiveListingInfo>(),
  lastPullEvents: [] as PullEventDetail[],
  lastManualPullAt: 0,
  apiCooldownUntil: 0,
  apiRateLimitStreak: 0
};

export async function loadSettings(): Promise<KyaraSettings> {
  try {
    const stored = (await chrome.storage.local.get(['settings', 'kmSafetyDefaultsV1'])) as {
      settings?: Partial<KyaraSettings>;
      kmSafetyDefaultsV1?: boolean;
    };
    const settings = stored.settings;
    state.currentSettings = normalizeSettings(settings);

    // One-time safety migration: older releases enabled destructive/market automation by default.
    // Stop the autopilot, selling and recycling once after upgrade; the user must opt in again.
    if (!stored.kmSafetyDefaultsV1) {
      state.currentSettings = {
        ...state.currentSettings,
        masterEnabled: false,
        autoSellEnabled: false,
        autoRecycleEnabled: false,
        dryRun: true
      };
      await chrome.storage.local.set({ kmSafetyDefaultsV1: true, settings: state.currentSettings });
    } else if (!settings) {
      await chrome.storage.local.set({ settings: state.currentSettings });
    }
    setLanguage(state.currentSettings.language || 'auto');
  } catch {
    state.currentSettings = { ...DEFAULT_SETTINGS, masterEnabled: false, dryRun: true };
  }
  return state.currentSettings;
}

export function restartLoopTimer(onTick: () => void): void {
  if (state.loopTimer) clearInterval(state.loopTimer);
  const intervalMs = Math.max(20, Number(state.currentSettings.loopIntervalSec || 45)) * 1000;
  state.loopTimer = setInterval(() => {
    if (!chrome.runtime?.id) {
      clearInterval(state.loopTimer);
      return;
    }
    if (state.currentSettings.masterEnabled && !state.updatePending) {
      onTick();
    }
  }, intervalMs);
}
