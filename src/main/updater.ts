import type { AppUpdateStatus } from "../shared/types";
import { notesText } from "./mac-swap-updater";

/** The part of electron-updater's autoUpdater this module uses, so tests can fake it. */
export interface UpdaterBackend {
  autoDownload: boolean;
  autoInstallOnAppQuit: boolean;
  logger: unknown;
  checkForUpdates(): Promise<unknown>;
  quitAndInstall(): void | Promise<void>;
  on(event: "update-downloaded", listener: (info: { version: string; releaseNotes?: unknown }) => void): unknown;
  on(event: "error", listener: (err: Error) => void): unknown;
  on(event: "checking-for-update", listener: () => void): unknown;
  on(event: "update-available", listener: (info: { version: string }) => void): unknown;
  on(event: "update-not-available", listener: () => void): unknown;
  on(event: "download-progress", listener: (p: { percent?: number; transferred?: number; total?: number }) => void): unknown;
}

const CHECK_EVERY_MS = 4 * 60 * 60 * 1000;
const PROGRESS_EVERY_MS = 500;
const RESTART_DELAY_MS = 10_000;
const WAIT_FOR_IDLE_MS = 30_000;

type Phase = "idle" | "checking" | "downloading" | "ready" | "latest" | "error";

/**
 * Background updates from GitHub releases: check at start and every few
 * hours, download quietly while reporting progress, and install on quit, or
 * right away when the user clicks Restart. Once a download is ready it also
 * restarts by itself after a short countdown when no agent turn is running.
 */
export class Updater {
  private ready: string | null = null;
  private notes: string | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private phase: Phase = "idle";
  private available: string | null = null;
  private progress: number | null = null;
  private checkedAt: number | null = null;
  private error: string | null = null;
  private restartAt: number | null = null;
  private postponed = false;
  private lastProgressAt = 0;
  private restartTimer: ReturnType<typeof setTimeout> | null = null;
  private busyTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private backend: UpdaterBackend | null, // null: not supported here (dev build, smoke run, deb/rpm)
    private current: string,
    private enabled: () => boolean,
    private onReady: (status: AppUpdateStatus) => void,
    private log: (message: string) => void = () => {},
    private busy: () => boolean = () => false, // true while an agent turn runs or waits
    private timers: { setTimeout: typeof setTimeout; clearTimeout: typeof clearTimeout; now: () => number } = {
      setTimeout,
      clearTimeout,
      now: Date.now,
    },
  ) {
    if (!backend) return;
    backend.autoDownload = true;
    backend.autoInstallOnAppQuit = enabled();
    backend.logger = null; // its progress chatter; failures still come through "error"
    backend.on("checking-for-update", () => {
      this.phase = "checking";
      this.error = null;
      this.log("update: checking");
      this.changed();
    });
    backend.on("update-available", (info) => {
      this.phase = "downloading";
      this.available = info.version;
      this.progress = null;
      this.log(`update: available ${info.version}`);
      this.changed();
    });
    backend.on("download-progress", (p) => {
      const next = Math.round(p.percent ?? (p.total ? (100 * (p.transferred ?? 0)) / p.total : NaN));
      const percent = Number.isFinite(next) ? next : null;
      if (percent === this.progress) return;
      const now = this.timers.now();
      if (now - this.lastProgressAt < PROGRESS_EVERY_MS) return;
      this.progress = percent;
      this.lastProgressAt = now;
      if (percent !== null && percent > 0 && percent % 10 === 0) this.log(`update: ${percent}%`);
      this.changed();
    });
    backend.on("update-not-available", () => {
      this.phase = "latest";
      this.checkedAt = this.timers.now();
      this.log("update: up to date");
      this.changed();
    });
    backend.on("update-downloaded", (info) => {
      this.ready = info.version;
      this.notes = notesText(info.releaseNotes);
      this.phase = "ready";
      this.progress = 100;
      this.checkedAt = this.timers.now();
      this.log(`update: downloaded ${info.version}`);
      this.changed();
      this.armRestart();
    });
    // An unsigned macOS build, a network hiccup, or a release without update
    // metadata all land here. None of them is worth interrupting the user for.
    backend.on("error", (err) => {
      this.log(`update: ${err.message}`);
      this.phase = "error";
      this.error = err.message;
      this.checkedAt = this.timers.now();
      this.changed();
    });
  }

  status(): AppUpdateStatus {
    return {
      current: this.current,
      ready: this.ready,
      notes: this.notes,
      supported: this.backend !== null,
      phase: this.phase,
      available: this.available,
      progress: this.progress,
      checkedAt: this.checkedAt,
      error: this.error,
      restartAt: this.restartAt,
    };
  }

  private changed(): void {
    this.onReady(this.status());
  }

  start(): void {
    if (!this.backend || this.timer) return;
    this.refresh();
    this.timer = setInterval(() => void this.check(), CHECK_EVERY_MS);
    this.timer.unref?.();
  }

  /** After the setting changes: follow it for install-on-quit, and check now if it's on. */
  refresh(): void {
    if (!this.backend) return;
    this.backend.autoInstallOnAppQuit = this.enabled();
    if (!this.enabled()) {
      const hadRestart = this.restartAt !== null;
      this.clearTimers();
      this.restartAt = null;
      if (hadRestart) this.changed();
    } else {
      this.armRestart();
    }
    void this.check();
  }

  async check(manual = false): Promise<void> {
    if (!this.backend || this.ready) return;
    if (!manual && !this.enabled()) return;
    try {
      await this.backend.checkForUpdates();
    } catch {
      // Already reported through the "error" event.
    }
  }

  /** A check the user asked for, which runs even when Auto-update is off. */
  async checkNow(): Promise<AppUpdateStatus> {
    await this.check(true);
    return this.status();
  }

  async install(): Promise<void> {
    if (this.backend && this.ready) await this.backend.quitAndInstall();
  }

  /** A ready update waits for an idle moment, then restarts to install it. */
  private armRestart(): void {
    if (!this.ready || this.postponed || !this.enabled() || this.restartAt || this.busyTimer) return;
    if (this.busy()) {
      this.busyTimer = this.timers.setTimeout(() => {
        this.busyTimer = null;
        this.armRestart();
      }, WAIT_FOR_IDLE_MS);
      this.busyTimer.unref?.();
      return;
    }
    this.restartAt = this.timers.now() + RESTART_DELAY_MS;
    this.changed();
    this.restartTimer = this.timers.setTimeout(() => {
      this.restartTimer = null;
      this.restartAt = null;
      if (this.busy()) {
        this.changed();
        this.armRestart();
      } else {
        void this.install();
      }
    }, RESTART_DELAY_MS);
    this.restartTimer.unref?.();
  }

  /** Cancel the countdown; the ready update installs when CubiQ quits. */
  postpone(): AppUpdateStatus {
    this.postponed = true;
    this.clearTimers();
    this.restartAt = null;
    this.changed();
    return this.status();
  }

  private clearTimers(): void {
    if (this.restartTimer) this.timers.clearTimeout(this.restartTimer);
    if (this.busyTimer) this.timers.clearTimeout(this.busyTimer);
    this.restartTimer = null;
    this.busyTimer = null;
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.clearTimers();
  }
}
