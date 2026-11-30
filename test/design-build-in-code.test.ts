import { describe, expect, it } from "vitest";
import { buildInCodePrompt, buildThreadPatch, handoffPath } from "../src/shared/design";
import { captureDesign, creatorFilesFromReview, listDesignApprovals, readDesignApproval, writeDesignSnapshot } from "../src/main/design/review";
import { mkdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tempDir } from "./helpers";

describe("Build in code", () => {
  it("pins the reviewed page, linked CSS, artwork and handoff across later edits", async () => {
    const source = tempDir(), snapshot = tempDir(), project = tempDir();
    for (const dir of [source, project]) {
      writeFileSync(join(dir, "index.html"), '<link rel="stylesheet" href="card.css"><h1>v2</h1>');
      writeFileSync(join(dir, "card.css"), '.card { background:url("card.svg") }');
      writeFileSync(join(dir, "card.svg"), dir === source ? '<svg id="v2"/>' : '<svg id="wrong"/>');
      writeFileSync(join(dir, "handoff.md"), "Approved handoff");
    }
    const capture = await captureDesign(source, "index.html", "build");
    await writeDesignSnapshot(snapshot, capture.contents);
    for (const file of capture.files) writeFileSync(join(source, file.path), "v3");
    expect(readFileSync(join(snapshot, "card.svg"), "utf8")).toBe('<svg id="v2"/>');
    expect(readFileSync(join(snapshot, "handoff.md"), "utf8")).toBe("Approved handoff");
    const draft = await creatorFilesFromReview(snapshot, { ...capture, page: "index.html" }, "my-card", { width: 200, height: 120 });
    expect(JSON.parse(draft.find((f) => f.path === "app.json")!.content)).toMatchObject({ grants: [], placement: "floating", size: { width: 200, height: 120 } });
    expect(draft).toContainEqual({ path: "card.svg", content: '<svg id="v2"/>' });
  });

  it("collects responsive candidates and nested imports without treating markup, CSS comments or navigation as assets", async () => {
    const source = tempDir();
    mkdirSync(join(source, "styles"));
    writeFileSync(join(source, "index.html"), `<!-- <img src="example.png"> -->
      <link rel="canonical" href="/reference">
      <link rel="stylesheet" href="styles/outer.css">
      <picture><source srcset="data:image/png;base64,AAAA 1x, large.svg 2x"><img alt="a > b" srcset="small.svg 1x, large.svg 2x"></picture>
      <script>const markup = '<img src="not-an-asset.png">';</script>
      <a href="missing-destination.html">Visit a page</a>`);
    writeFileSync(join(source, "styles/outer.css"), `/* @import 'example.css'; */ @import url('inner.css') (min-width: 600px);`);
    writeFileSync(join(source, "styles/inner.css"), `@import './outer.css'; .picture { background: url('../art%20one.svg?v=2#drawing') }`);
    for (const f of ["small.svg", "large.svg", "art one.svg"]) writeFileSync(join(source, f), "<svg/>");
    const capture = await captureDesign(source, "index.html", "sizes");
    expect(capture.files.map((f) => f.path)).toEqual(["art one.svg", "index.html", "large.svg", "small.svg", "styles/inner.css", "styles/outer.css"]);
    writeFileSync(join(source, "large.svg"), "<svg><title>replacement</title></svg>");
    expect((await captureDesign(source, "index.html", "sizes")).digest).not.toBe(capture.digest);
    unlinkSync(join(source, "small.svg"));
    await expect(captureDesign(source, "index.html", "sizes")).rejects.toThrow("Missing design inputs: small.svg");
  });

  it("names root-relative assets that the design frame cannot resolve", async () => {
    const source = tempDir();
    writeFileSync(join(source, "index.html"), '<img src=" /picture.svg ">');
    await expect(captureDesign(source, "index.html", "sizes")).rejects.toThrow("index.html uses a root-relative reference: /picture.svg");
  });

  it("reopens older approval manifests for their design and refuses missing or changed snapshot bytes", async () => {
    const profile = tempDir(), source = tempDir(), snapshot = join(profile, "approved-design-old");
    writeFileSync(join(source, "index.html"), `<img src="art.svg">`);
    writeFileSync(join(source, "art.svg"), "<svg/>");
    writeFileSync(join(source, "handoff.md"), "Original design");
    const { digest, files, contents } = await captureDesign(source, "index.html", "build");
    const review = { digest, files, page: "index.html", threadId: "design-1" };
    await writeDesignSnapshot(snapshot, contents);
    writeFileSync(join(snapshot, ".review.json"), JSON.stringify(review));
    writeFileSync(join(source, "art.svg"), "new live artwork");
    const versions = await listDesignApprovals(profile, "design-1", "index.html");
    expect(versions).toEqual([{ digest, path: snapshot, approvedAt: expect.any(Number) }]);
    expect(await listDesignApprovals(profile, "design-2", "index.html")).toEqual([]);
    expect(await readDesignApproval(profile, snapshot, "design-1")).toEqual(review);
    await expect(readDesignApproval(profile, snapshot, "design-1", "variant.html")).rejects.toThrow("another design page");
    const art = join(snapshot, "art.svg");
    if (process.platform !== "win32") expect(statSync(art).mode & 0o222).toBe(0);
    unlinkSync(art);
    await expect(readDesignApproval(profile, snapshot, "design-1")).rejects.toThrow("Missing approved input: art.svg");
    writeFileSync(art, "different bytes");
    await expect(readDesignApproval(profile, snapshot, "design-1")).rejects.toThrow("Changed since approval: art.svg");
  });

  it("points at the handoff beside the design's pages", () => {
    expect(handoffPath("designs/ab12cd34")).toBe("designs/ab12cd34/handoff.md");
  });

  it("asks for the codebase's real components and checks, not a copy of the prototype", () => {
    const prompt = buildInCodePrompt("designs/ab12cd34");
    expect(prompt.startsWith("Build the design in `designs/ab12cd34/` into this codebase.")).toBe(true);
    expect(prompt).toContain("`designs/ab12cd34/handoff.md`");
    expect(prompt).toContain("`designs/ab12cd34/index.html`");
    expect(prompt).toContain("real components, styles and tokens");
    expect(prompt).toContain("Don't copy the prototype's HTML or CSS wholesale");
    expect(prompt).toContain("Run the project's checks");
    // A live Codex run replaced the site's home page with the pricing design; existing pages stay unless the handoff says otherwise.
    expect(prompt).toContain("Don't remove or rewrite existing pages or content unless the handoff says the design replaces them.");
  });
});

describe("buildThreadPatch", () => {
  const fresh = { model: "default", effort: null, contextWindow: null };
  it("gives the build thread the design's model, effort and context window", () => {
    expect(buildThreadPatch({ model: "opencode/big-pickle", effort: "high", contextWindow: 200_000 }, fresh)).toEqual({
      model: "opencode/big-pickle",
      effort: "high",
      contextWindow: 200_000,
    });
  });

  it("changes nothing when they already match (a design on the agent's default)", () => {
    expect(buildThreadPatch(fresh, fresh)).toEqual({});
    expect(buildThreadPatch({ model: "default", effort: null }, fresh)).toEqual({});
  });
});
