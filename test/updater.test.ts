import { describe, expect, it, vi } from "vitest";
import type { AppUpdateStatus } from "../src/shared/types";
import { Updater, type UpdaterBackend } from "../src/main/updater";

function fakeBackend() {
  const listeners: Record<string, (arg: never) => void> = {};
  const backend = {
    autoDownload: false,
    autoInstallOnAppQuit: false,
    logger: console as unknown,
    checks: 0,
    installs: 0,
    fail: false,
    async checkForUpdates() {
      backend.checks++;
      if (backend.fail) {
        // Like electron-updater: emit "error", then reject.
        const err = new Error("offline");
        listeners.error!(err as never);
        throw err;
      }
    },
    quitAndInstall() {
      backend.installs++;
    },
    on(event: string, listener: (arg: never) => void) {
      listeners[event] = listener;
    },
    emit(event: string, arg: unknown) {
      listeners[event]!(arg as never);
    },
  };
  return backend;
}

describe("Updater", () => {
  it("does nothing where updates aren't supported", () => {
    const u = new Updater(null, "0.1.0", () => true, () => {});
    u.start();
    u.install();
    expect(u.status()).toMatchObject({ current: "0.1.0", ready: null, notes: null, supported: false, phase: "idle" });
  });

  it("checks when enabled, reports a downloaded update, and installs it on request", async () => {
    const backend = fakeBackend();
    const seen: AppUpdateStatus[] = [];
    const u = new Updater(backend as UpdaterBackend, "0.1.0", () => true, (s) => seen.push(s), () => {}, () => true);
    expect(backend).toMatchObject({ autoDownload: true, autoInstallOnAppQuit: true, logger: null });
    u.install(); // nothing downloaded yet
    expect(backend.installs).toBe(0);
    await u.check();
    expect(backend.checks).toBe(1);
    backend.emit("update-downloaded", { version: "0.2.0", releaseNotes: "<h3>Fixed</h3><ul><li>Faster &amp; safer</li></ul>" });
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ current: "0.1.0", ready: "0.2.0", notes: "Fixed\n- Faster & safer", supported: true, phase: "ready" });
    await u.check(); // an update is already waiting
    expect(backend.checks).toBe(1);
    u.install();
    expect(backend.installs).toBe(1);
  });

  it("follows the setting, and logs failures instead of throwing", async () => {
    const backend = fakeBackend();
    let enabled = false;
    const logs: string[] = [];
    const u = new Updater(backend as UpdaterBackend, "0.1.0", () => enabled, () => {}, (m) => logs.push(m));
    expect(backend.autoInstallOnAppQuit).toBe(false);
    await u.check();
    expect(backend.checks).toBe(0);
    enabled = true;
    backend.fail = true;
    u.refresh();
    await new Promise((r) => setTimeout(r, 0));
    expect(backend.autoInstallOnAppQuit).toBe(true);
    expect(logs).toEqual(["update: offline"]);
    backend.emit("error", new Error("unsigned"));
    expect(logs.at(-1)).toBe("update: unsigned");
  });

  it("reports checking, downloading progress (throttled), up to date and errors", async () => {
    const backend = fakeBackend();
    const seen: AppUpdateStatus[] = [];
    let now = 1000;
    const timers = { setTimeout, clearTimeout, now: () => now };
    const u = new Updater(backend as UpdaterBackend, "0.1.0", () => false, (s) => seen.push(s), () => {}, () => true, timers);
    backend.emit("checking-for-update", undefined);
    expect(u.status().phase).toBe("checking");
    backend.emit("update-available", { version: "0.2.0" });
    expect(u.status()).toMatchObject({ phase: "downloading", available: "0.2.0", progress: null });
    backend.emit("download-progress", { percent: 10.4 });
    now += 100;
    backend.emit("download-progress", { percent: 20 }); // under 500 ms: dropped
    now += 600;
    backend.emit("download-progress", { transferred: 50, total: 200 });
    expect(seen.map((s) => s.progress).filter((p) => p != null)).toEqual([10, 25]);
    backend.emit("update-not-available", undefined);
    expect(u.status()).toMatchObject({ phase: "latest", checkedAt: now });
    backend.emit("error", new Error("offline"));
    expect(u.status()).toMatchObject({ phase: "error", error: "offline" });
  });

  it("checks on request even when Auto-update is off", async () => {
    const backend = fakeBackend();
    const u = new Updater(backend as UpdaterBackend, "0.1.0", () => false, () => {});
    await u.check();
    expect(backend.checks).toBe(0);
    expect(await u.checkNow()).toMatchObject({ current: "0.1.0" });
    expect(backend.checks).toBe(1);
  });

  it("restarts by itself after a countdown once no agent is busy, and Later cancels it", () => {
    vi.useFakeTimers();
    try {
      const backend = fakeBackend();
      let busy = true;
      const u = new Updater(backend as UpdaterBackend, "0.1.0", () => true, () => {}, () => {}, () => busy, {
        setTimeout,
        clearTimeout,
        now: () => Date.now(),
      });
      backend.emit("update-downloaded", { version: "0.2.0" });
      expect(u.status().restartAt).toBeNull(); // an agent is working: wait
      vi.advanceTimersByTime(30_000);
      expect(u.status().restartAt).toBeNull();
      u.refresh(); // toggling the setting doesn't stack another wait
      busy = false;
      vi.advanceTimersByTime(30_000);
      expect(u.status().restartAt).toBe(Date.now() + 10_000);
      busy = true; // busy again at the deadline: back to waiting
      vi.advanceTimersByTime(10_000);
      expect(backend.installs).toBe(0);
      expect(u.status().restartAt).toBeNull();
      busy = false;
      vi.advanceTimersByTime(30_000);
      expect(u.status().restartAt).not.toBeNull();
      vi.advanceTimersByTime(10_000);
      expect(backend.installs).toBe(1);

      const later = fakeBackend();
      const v = new Updater(later as UpdaterBackend, "0.1.0", () => true, () => {}, () => {}, () => false, {
        setTimeout,
        clearTimeout,
        now: () => Date.now(),
      });
      later.emit("update-downloaded", { version: "0.2.0" });
      expect(v.status().restartAt).not.toBeNull();
      expect(v.postpone().restartAt).toBeNull();
      vi.advanceTimersByTime(60_000);
      expect(later.installs).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
