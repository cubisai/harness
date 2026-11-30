import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { DesignEntry, PrototypeFlow } from "../../../shared/types";
import { api } from "../api";
import { Select } from "../components/Select";
import { pageFromPath } from "./frame";

export function FlowPanel({ id, entry, close }: { id: string; entry: DesignEntry; close(): void }) {
  const [flows, setFlows] = useState<PrototypeFlow[]>([]), [name, setName] = useState("");
  const [pages, setPages] = useState([entry.rel, entry.pages.find((p) => p.rel !== entry.rel)?.rel ?? entry.rel]);
  const [play, setPlay] = useState<PrototypeFlow | null>(null), [step, setStep] = useState(0), [error, setError] = useState("");
  const frame = useRef<HTMLIFrameElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const probe = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [started, setStarted] = useState(false);
  const missing = play?.pages.find((p) => !entry.pages.some((v) => v.rel === p));
  useEffect(() => { closeButton.current?.focus(); }, []);
  useEffect(() => {
    let active = true;
    void api().designFlows(id).then((saved) => { if (active) setFlows(saved); }).catch((e) => { if (active) setError(String(e)); });
    return () => { active = false; };
  }, [id]);
  useLayoutEffect(() => {
    if (!play || error || missing || step >= play.pages.length - 1) return;
    const receive = (e: MessageEvent) => {
      if (!frame.current || e.source !== frame.current.contentWindow || e.data?.source !== "cubiq-design" ||
          e.data.type !== "flow-location" || timer.current === undefined || e.data.request !== probe.current || typeof e.data.path !== "string") return;
      clearTimeout(timer.current);
      timer.current = undefined;
      const expected = play.pages[started ? step + 1 : 0];
      const actual = pageFromPath(e.data.path, id);
      if (actual !== expected) setError(`Expected ${expected}; reached ${actual ?? "another page"}.`);
      else if (started) setStep(step + 1);
      else setStarted(true);
    };
    window.addEventListener("message", receive);
    return () => {
      window.removeEventListener("message", receive);
      clearTimeout(timer.current);
      timer.current = undefined;
    };
  }, [play, step, missing, error, id, started]);
  const save = async () => {
    try { setFlows(await api().designFlows(id, { name, pages })); setError(""); }
    catch (err) { setError(String(err)); }
  };
  return <section className="design-review-panel" aria-label="Prototype flows" onKeyDown={(e) => {
    if (e.key === "Escape" && !e.defaultPrevented) { e.stopPropagation(); close(); }
  }}>
    <button ref={closeButton} className="button ghost" onClick={close}>Close flows</button>
    {error && <p role="alert">{error}</p>}
    {play ? <><p role="status">{missing ? `Missing step: ${missing}` : error ? "Playback diverged" : step === play.pages.length - 1 ? `Completed ${play.name}` : !started ? `Opening ${play.pages[0]}…` : `${play.name}: ${play.pages[step]} → ${play.pages[step + 1]}`}</p>
      <button className="button ghost" onClick={() => { setPlay(null); setError(""); }}>End playback</button>
      {!missing && <iframe title={play.name} ref={frame} sandbox="allow-scripts" src={entry.pages.find((p) => p.rel === play.pages[0])?.url} onLoad={() => {
        if (error || step >= play.pages.length - 1) return;
        const request = ++probe.current;
        clearTimeout(timer.current);
        const expected = play.pages[started ? step + 1 : 0];
        timer.current = setTimeout(() => setError(`Expected ${expected}; the destination could not be loaded.`), 1500);
        frame.current?.contentWindow?.postMessage({ source: "cubiq-canvas", type: "read-flow-location", request }, "*");
      }} />}</> : <>
      {flows.map((f) => <button key={f.name} className="button ghost" onClick={() => { setStarted(false); setError(""); setStep(0); setPlay(f); }}>Play {f.name}</button>)}
      <label>Flow name <input value={name} maxLength={100} onChange={(e) => setName(e.target.value)} /></label>
      {pages.map((p, i) => <Select key={i} ariaLabel={i ? `Destination ${i}` : "Starting page"} value={p} options={entry.pages.map((v) => ({ value: v.rel, label: v.rel }))} onChange={(v) => setPages(pages.map((old, j) => i === j ? v : old))} />)}
      <button className="button ghost" onClick={() => setPages([...pages, entry.rel])}>Add step</button>
      <button className="button" disabled={!name.trim()} onClick={() => void save()}>Save flow</button></>}
  </section>;
}
