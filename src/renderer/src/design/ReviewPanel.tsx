import { useEffect, useRef, useState } from "react";
import type { ApprovedDesign, DesignReview, SizeReview } from "../../../shared/types";
import { api } from "../api";
import { useStore } from "../store";

interface Props {
  threadId: string; page: string; revision: string; mode: "sizes" | "build";
  pick(width: number, selector: string): void; close(): void;
}

export function ReviewPanel({ threadId, page, revision, mode, pick, close }: Props) {
  const [review, setReview] = useState<DesignReview | null>(null);
  const [sizes, setSizes] = useState<SizeReview[]>([]);
  const [snapshot, setSnapshot] = useState<ApprovedDesign | null>(null);
  const [approvals, setApprovals] = useState<ApprovedDesign[]>([]);
  const [approvalError, setApprovalError] = useState("");
  const [size, setSize] = useState({ width: 280, height: 200 });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [checked, setChecked] = useState(revision);
  const latest = useRef(revision);
  latest.current = revision;
  const stale = revision !== checked;
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => { closeButton.current?.focus(); }, []);
  useEffect(() => {
    let current = true;
    const start = latest.current;
    setChecked(start); setBusy(true); setError(""); setSizes([]); setReview(null);
    const load = mode === "sizes" ? api().designReviewSizes(threadId, page).then((r) => { if (current && start === latest.current) setSizes(r); })
      : api().designReview(threadId, page).then((r) => { if (current && start === latest.current) setReview(r); });
    void load.catch((err) => { if (current) setError(String(err)); }).finally(() => { if (current) setBusy(false); });
    if (mode === "build") {
      setApprovalError("");
      void api().designApprovals(threadId, page).then((saved) => { if (current) setApprovals(saved); })
        .catch((err) => { if (current) setApprovalError(String(err)); });
    }
    return () => { current = false; };
  }, [threadId, page, mode, attempt]);
  const approve = async () => {
    if (!review) return;
    setBusy(true); setError("");
    try {
      const path = await api().designApprove(threadId, review);
      const saved = { path, digest: review.digest, approvedAt: Date.now() };
      setApprovals((prior) => [saved, ...prior]);
      setSnapshot(saved);
    }
    catch (err) { setError(String(err)); }
    finally { setBusy(false); }
  };
  const build = async () => {
    if (!snapshot) return;
    setBusy(true); setError("");
    try {
      await api().designValidateApproval(threadId, page, snapshot.path);
      close();
      void useStore.getState().buildDesignInCode(threadId, snapshot.path, page);
    } catch (err) { setError(String(err)); }
    finally { setBusy(false); }
  };
  const convert = async () => {
    if (!snapshot) return;
    setBusy(true); setError("");
    try {
      const { thread, app } = await api().designToCreator(threadId, snapshot.path, size);
      const state = useStore.getState();
      state.apply({ type: "thread", thread });
      await state.selectProject(thread.projectId);
      await state.selectThread(thread.id);
      state.setComposerDraft(`Continue the reviewed design in the app draft ${app.name}. `);
      state.openApp(app);
    } catch (err) { setError(String(err)); }
    finally { setBusy(false); }
  };
  return <section className="design-review-panel" aria-label={mode === "sizes" ? "Review sizes" : "Review build inputs"} onKeyDown={(e) => {
    if (e.key === "Escape" && (!snapshot || !busy)) { e.stopPropagation(); close(); }
  }}>
    <button ref={closeButton} className="button ghost" onClick={close} disabled={!!snapshot && busy}>Close review</button>
    {snapshot ? <><p>Approved revision {snapshot.digest.slice(0, 12)} · {page}</p>
      <button className="button primary" disabled={busy} onClick={() => void build()}>Build approved revision</button>
      <label>Widget width <input type="number" min="160" max="480" value={size.width} onChange={(e) => setSize({ ...size, width: Number(e.target.value) })} /></label>
      <label>Height <input type="number" min="80" max="600" value={size.height} onChange={(e) => setSize({ ...size, height: Number(e.target.value) })} /></label>
      <button className="button ghost" disabled={busy} onClick={() => void convert()}>Open in Creator</button>
      {error && <p role="alert">{error}</p>}
      <button className="button ghost" disabled={busy} onClick={() => { setSnapshot(null); setAttempt((n) => n + 1); }}>Review current files</button></>
      : stale || error ? <><p role="status">{error || "Files changed since this review."}</p><button className="button ghost" onClick={() => setAttempt((n) => n + 1)}>Review again</button></>
      : busy ? <p role="status">Checking saved files…</p> : mode === "sizes" ? sizes.map(({ width, findings }) => <details key={width} open={findings.length > 0}>
        <summary>{width} px · {findings.length ? `${findings.length} findings` : "No findings"}</summary>
        {findings.map((f, i) => <button className="button ghost" key={i} onClick={() => pick(width, f.selector)}>{f.id ?? f.selector}: {f.detail}</button>)}
    </details>) : review && <><p>{page} · {review.files.length} build inputs</p>
        <ul>{review.files.map((f) => <li key={f.path}>{f.path} <code>{f.sha256.slice(0, 12)}</code></li>)}</ul>
      <button className="button primary" onClick={() => void approve()}>Approve these files</button></>}
    {mode === "build" && !snapshot && approvals.length > 0 && <details>
      <summary>Approved revisions</summary>
      {approvals.map((saved) => <button className="button ghost" key={saved.path} disabled={busy} onClick={() => {
        setError(""); setSnapshot(saved);
      }}>Open {saved.digest.slice(0, 12)} · {new Date(saved.approvedAt).toLocaleString()}</button>)}
    </details>}
    {!snapshot && approvalError && <p role="alert">Could not load approved revisions: {approvalError}</p>}
  </section>;
}
