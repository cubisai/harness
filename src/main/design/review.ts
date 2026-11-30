import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { basename, dirname, extname, join } from "node:path";
import { parse, parseFragment, type DefaultTreeAdapterMap } from "parse5";
import type { ApprovedDesign, DesignReview } from "../../shared/types";
import { resolveInside } from "../artifacts";
import { resolveRef } from "./inline";
import { listDesignPages } from "./pages";
import { APP_ALLOWED_EXTENSIONS, validateApp } from "../apps/manifest";

const hash = (bytes: Buffer | string) => createHash("sha256").update(bytes).digest("hex");

// CSS comments and ordinary strings are consumed as tokens so examples inside them are not dependencies.
function cssReferences(css: string): string[] {
  const refs: string[] = [];
  for (const match of css.matchAll(/\/\*[\s\S]*?\*\/|@import\s+(?:"([^"]*)"|'([^']*)')|\burl\(\s*(?:"([^"]*)"|'([^']*)'|([^\s)]+))\s*\)|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'/gi)) {
    const ref = match[1] ?? match[2] ?? match[3] ?? match[4] ?? match[5];
    if (ref) refs.push(ref);
  }
  return refs;
}

/** In srcset a URL runs to the first whitespace; a comma within a data URL is part of that URL. */
function srcsetReferences(srcset: string): string[] {
  const refs: string[] = [];
  let rest = srcset;
  while ((rest = rest.replace(/^[\t\n\f\r ,]+/, ""))) {
    const url = /^[^\t\n\f\r ]+/.exec(rest)![0];
    refs.push(url.replace(/,+$/, ""));
    rest = rest.slice(url.length);
    if (url.endsWith(",")) continue;
    const separator = /^(?:\([^)]*\)|[^,(])*?,/.exec(rest);
    rest = separator ? rest.slice(separator[0].length) : "";
  }
  return refs;
}

function markupReferences(node: DefaultTreeAdapterMap["node"], refs: string[]): void {
  if ("attrs" in node) {
    const tag = node.tagName;
    const svg = node.namespaceURI.endsWith("/svg");
    const resourceLink = tag === "link" && /(?:^|\s)(?:stylesheet|(?:[\w-]+-)?icon|preload|modulepreload|prefetch|manifest)(?:\s|$)/i.test(node.attrs.find((a) => a.name === "rel")?.value ?? "");
    for (const { name, value } of node.attrs) {
      if (name === "srcset" || (tag === "link" && name === "imagesrcset")) refs.push(...srcsetReferences(value));
      else if (name === "src" || name === "poster" || (name === "data" && tag === "object") ||
        (name === "href" && (resourceLink || (svg && tag !== "a")))) refs.push(value);
      else if (name === "style" || (svg && /url\(/i.test(value))) refs.push(...cssReferences(value));
    }
    if (tag === "style") {
      for (const child of node.childNodes) if ("value" in child) refs.push(...cssReferences(child.value));
    }
    if ("content" in node) markupReferences(node.content as DefaultTreeAdapterMap["documentFragment"], refs);
  }
  if ("childNodes" in node) for (const child of node.childNodes) markupReferences(child, refs);
}

/** Collect local page and stylesheet dependencies without rewriting the reviewed bytes. */
function references(rel: string, bytes: Buffer): string[] {
  if (!/\.(html?|css|svg)$/i.test(rel)) return [];
  const source = bytes.toString("utf8");
  const refs = /\.css$/i.test(rel) ? cssReferences(source) : [];
  if (!/\.css$/i.test(rel)) {
    markupReferences(/\.svg$/i.test(rel) ? parseFragment(source) : parse(source), refs);
  }
  return refs.map((ref) => ref.trim()).filter((ref) => ref && !/^(?:#|\?|[a-z][a-z\d+.-]*:|\/\/)/i.test(ref)).map((ref) => {
    // The preview serves /<thread>/<path>. A leading slash drops the thread, so it cannot load this asset.
    if (ref.startsWith("/")) throw new Error(`${rel} uses a root-relative reference: ${ref}. Use a path relative to ${rel}.`);
    const path = resolveRef(rel, ref);
    if (!path) throw new Error(`${rel} references a file outside the design: ${ref}`);
    return path;
  });
}

export async function captureDesign(root: string, page: string, mode: "sizes" | "build" | "creator") {
  const pages = listDesignPages(root);
  if (!pages.includes(page)) throw new Error(`Missing design page: ${page}`);
  const pending = new Set(mode === "build" ? [...pages, "handoff.md"] : [page]);
  if (mode === "sizes" && existsSync(join(root, "system/DESIGN.md"))) pending.add("system/DESIGN.md");
  if (mode === "build") {
    if (existsSync(join(root, "comments.json"))) pending.add("comments.json");
    const walkKit = async (rel: string): Promise<void> => {
      for (const e of await readdir(join(root, rel), { withFileTypes: true })) {
        const path = `${rel}/${e.name}`;
        if (e.name.startsWith(".")) continue;
        if (e.isDirectory()) await walkKit(path);
        else pending.add(path);
      }
    };
    if (existsSync(join(root, "system"))) await walkKit("system");
  }
  const contents = new Map<string, Buffer>();
  const missing: string[] = [];
  for (const rel of pending) {
    const safe = resolveInside(root, rel);
    if (!safe) { missing.push(rel); continue; }
    const bytes = await readFile(join(root, safe)).catch(() => null);
    if (!bytes) { missing.push(rel); continue; }
    contents.set(rel, bytes);
    for (const ref of references(rel, bytes)) pending.add(ref);
  }
  if (missing.length) throw new Error(`Missing design inputs: ${missing.join(", ")}`);
  const files = [...contents.keys()].sort().map((path) => ({ path, sha256: hash(contents.get(path)!) }));
  return { contents, files, digest: hash(JSON.stringify([page, files])) };
}

type ReviewManifest = DesignReview & { threadId: string };

function approvedManifest(profile: string, folder: string): Promise<ReviewManifest> {
  const rel = `${folder}/.review.json`;
  if (!/^approved-design-[\w-]+$/.test(folder) || resolveInside(profile, rel) !== rel) throw new Error("Not an approved design.");
  return readFile(join(profile, rel), "utf8").then((text) => JSON.parse(text) as ReviewManifest);
}

export async function listDesignApprovals(profile: string, threadId: string, page: string): Promise<ApprovedDesign[]> {
  const entries = await readdir(profile, { withFileTypes: true });
  const approved = await Promise.all(entries.filter((e) => e.isDirectory() && e.name.startsWith("approved-design-")).map(async ({ name }) => {
    try {
      const saved = await approvedManifest(profile, name);
      if (saved.threadId !== threadId || saved.page !== page || !/^[a-f0-9]{64}$/.test(saved.digest)) return null;
      const path = join(profile, name);
      return { path, digest: saved.digest, approvedAt: (await stat(join(path, ".review.json"))).mtimeMs };
    } catch { return null; }
  }));
  return approved.filter((item) => item !== null).sort((a, b) => b.approvedAt - a.approvedAt);
}

/** Confirm the snapshot still contains every reviewed input before handing its path to another thread. */
export async function readDesignApproval(profile: string, snapshot: string, threadId: string, page?: string): Promise<DesignReview> {
  if (typeof snapshot !== "string" || dirname(snapshot) !== profile) throw new Error("Not an approved design.");
  const review = await approvedManifest(profile, basename(snapshot));
  if (review.threadId !== threadId || (page !== undefined && review.page !== page)) throw new Error("This revision belongs to another design page.");
  if (hash(JSON.stringify([review.page, review.files])) !== review.digest) throw new Error("The approval manifest has changed.");
  for (const file of review.files) {
    const path = resolveInside(snapshot, file.path);
    const bytes = path === file.path ? await readFile(join(snapshot, path)).catch(() => null) : null;
    if (!bytes) throw new Error(`Missing approved input: ${file.path}`);
    if (hash(bytes) !== file.sha256) throw new Error(`Changed since approval: ${file.path}`);
  }
  return review;
}

/** The caller supplies a new, private directory. Snapshots never link back to editable source files. */
export async function writeDesignSnapshot(dir: string, files: Map<string, Buffer>): Promise<void> {
  for (const [rel, bytes] of files) {
    const path = join(dir, rel);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, bytes, { flag: "wx", mode: 0o444 });
  }
}

export async function creatorFilesFromReview(dir: string, review: DesignReview, name: string, size: { width: number; height: number }) {
  const { contents } = await captureDesign(dir, review.page, "creator");
  const errors: string[] = [];
  const files: { path: string; content: string }[] = [];
  for (const [path, bytes] of contents) {
    if (!APP_ALLOWED_EXTENSIONS.has(extname(path).toLowerCase())) { errors.push(`Unsupported dependency: ${path}`); continue; }
    if (hash(bytes) !== review.files.find((f) => f.path === path)?.sha256) { errors.push(`Changed since approval: ${path}`); continue; }
    try { files.push({ path, content: new TextDecoder("utf-8", { fatal: true }).decode(bytes) }); }
    catch { errors.push(`Not UTF-8: ${path}`); }
  }
  if (errors.length) throw new Error(errors.join("\n"));
  files.push({ path: "app.json", content: JSON.stringify({ name, title: review.page, description: `From reviewed design ${review.digest}`, entry: review.page, placement: "floating", size, grants: [] }, null, 2) });
  files.push({ path: "design-source.md", content: `Source revision: ${review.digest}\nReviewed page: ${review.page}\n` });
  const result = validateApp(name, files);
  if (!result.ok) throw new Error(result.errors.join("\n"));
  return result.files;
}
