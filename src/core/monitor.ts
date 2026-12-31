import { ActivityItem, Snapshot } from '../activity';
import { t } from '../i18n';
import { PoweroffResult } from './power';

export type Phase = 'off' | 'armed' | 'shutting-down';

export interface MonitorConfig {
  quietSeconds: number;
}

export interface IdleMonitorDeps {
  now: () => number;
  snapshot: () => Promise<Snapshot>;
  poweroff: () => Promise<PoweroffResult>;
}

export interface MonitorState {
  phase: Phase;
  busy: boolean;
  quietSeconds: number;
  quietTarget: number;
  items: ActivityItem[];
  idleCount: number;
  lastError: string | null;
}

export interface MonitorListener {
  onState?: (state: MonitorState) => void;
  onDisarmed?: (state: MonitorState) => void;
  onPoweringOff?: (state: MonitorState) => void;
  onPoweroffFailed?: (state: MonitorState) => void;
}

export function hasActivity(snapshot: Snapshot): boolean {
  return snapshot.items.length > 0;
}

const EMPTY_SNAPSHOT: Snapshot = { items: [], idleCount: 0 };

export class IdleMonitor {
  private phase: Phase = 'off';
  private snapshot: Snapshot = EMPTY_SNAPSHOT;
  private quietStartMs: number | null = null;
  private lastError: string | null = null;
  private poweringOff = false;
  private ticking = false;

  constructor(
    private readonly deps: IdleMonitorDeps,
    private config: MonitorConfig,
    private readonly listener: MonitorListener = {},
  ) {}

  setConfig(config: MonitorConfig): void {
    this.config = config;
  }

  getState(): MonitorState {
    const now = this.deps.now();
    const busy = hasActivity(this.snapshot);
    const quietTarget = this.config.quietSeconds;
    let quietSeconds = 0;
    if (this.phase === 'shutting-down') {
      quietSeconds = quietTarget;
    } else if (this.phase === 'armed' && this.quietStartMs !== null) {
      quietSeconds = Math.min(quietTarget, Math.max(0, (now - this.quietStartMs) / 1000));
    }
    return {
      phase: this.phase,
      busy,
      quietSeconds,
      quietTarget,
      items: this.snapshot.items,
      idleCount: this.snapshot.idleCount,
      lastError: this.lastError,
    };
  }

  arm(): void {
    if (this.phase !== 'off') {
      return;
    }
    this.phase = 'armed';
    this.quietStartMs = null;
    this.lastError = null;
    this.emit();
  }

  disarm(): void {
    if (this.phase !== 'armed') {
      return;
    }
    this.phase = 'off';
    this.quietStartMs = null;
    this.lastError = null;
    const state = this.getState();
    this.listener.onDisarmed?.(state);
    this.listener.onState?.(state);
  }

  async tick(): Promise<void> {
    if (this.poweringOff || this.ticking) {
      return;
    }
    this.ticking = true;
    try {
      const snapshot = await this.deps.snapshot();
      const now = this.deps.now();
      this.snapshot = snapshot;
      const activity = hasActivity(snapshot);

      if (this.phase === 'armed') {
        if (activity) {
          this.quietStartMs = null;
        } else {
          if (this.quietStartMs === null) {
            this.quietStartMs = now;
          }
          const quiet = (now - this.quietStartMs) / 1000;
          if (quiet >= this.config.quietSeconds) {
            await this.beginPoweroff();
            return;
          }
        }
      } else if (this.phase === 'off') {
        this.quietStartMs = null;
      }
      this.emit();
    } finally {
      this.ticking = false;
    }
  }

  private async beginPoweroff(): Promise<void> {
    this.poweringOff = true;
    this.phase = 'shutting-down';
    this.lastError = null;
    this.listener.onPoweringOff?.(this.getState());
    this.emit();

    let result: PoweroffResult;
    try {
      result = await this.deps.poweroff();
    } catch (error) {
      result = { ok: false, detail: error instanceof Error ? error.message : String(error) };
    }
    this.poweringOff = false;

    if (result.ok) {
      this.emit();
      return;
    }
    this.phase = 'off';
    this.quietStartMs = null;
    this.lastError = result.detail ?? t('error.poweroffCommandFailed');
    const state = this.getState();
    this.listener.onPoweroffFailed?.(state);
    this.emit();
  }

  private emit(): void {
    this.listener.onState?.(this.getState());
  }
}
