import { describe, it, expect } from "vitest";
import { renderShortlist, escapeHtml, sanitizeThumbnailUrl } from "./shortlist.js";
import type { Candidate } from "./types.js";

const candidates: Candidate[] = [
  {
    assetId: 68166086,
    title: "Mountain sunrise",
    thumbnailUrl: "https://t3.ftcdn.net/jpg/a.jpg",
    width: 6388,
    height: 3952,
    creatorName: "denis_333",
  },
  {
    assetId: 299481227,
    title: "Team reviewing plans",
    thumbnailUrl: "https://t3.ftcdn.net/jpg/b.jpg",
  },
];

describe("escapeHtml", () => {
  it("escapes the characters that break markup", () => {
    expect(escapeHtml(`<img src="x" onerror='y'>&`)).toBe(
      "&lt;img src=&quot;x&quot; onerror=&#39;y&#39;&gt;&amp;"
    );
  });
});

describe("renderShortlist", () => {
  it("includes every candidate id and title", () => {
    const html = renderShortlist(candidates, "2026-08");
    for (const c of candidates) {
      expect(html).toContain(String(c.assetId));
      expect(html).toContain(c.title);
    }
  });

  it("includes each thumbnail url", () => {
    const html = renderShortlist(candidates, "2026-08");
    expect(html).toContain("https://t3.ftcdn.net/jpg/a.jpg");
  });

  it("embeds the queue id in the approve command", () => {
    expect(renderShortlist(candidates, "2026-08")).toContain("npm run approve -- 2026-08");
  });

  it("is self-contained: no external css or js", () => {
    const html = renderShortlist(candidates, "2026-08");
    expect(html).not.toMatch(/<link[^>]+stylesheet/i);
    expect(html).not.toMatch(/<script[^>]+src=/i);
  });

  it("escapes titles so a crafted title cannot inject markup", () => {
    const html = renderShortlist(
      [{ assetId: 1, title: `<script>alert(1)</script>`, thumbnailUrl: "https://x.test/a.jpg" }],
      "q"
    );
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("marks soft duplicates", () => {
    const html = renderShortlist([{ ...candidates[0], softDuplicateOf: 111 }], "2026-08");
    expect(html).toMatch(/similar to.*111/i);
  });

  it("throws on an empty candidate list", () => {
    expect(() => renderShortlist([], "2026-08")).toThrow(/no candidates/i);
  });

  it("keeps the queue id out of the inline script entirely", () => {
    const html = renderShortlist(candidates, "2026-08\\");
    const script = html.slice(html.indexOf("<script>"));
    expect(script).not.toContain("2026-08");
  });

  it("escapes a thumbnail url that tries to break out of the src attribute", () => {
    const html = renderShortlist(
      [{ assetId: 1, title: "t", thumbnailUrl: `https://x.test/a.jpg" onerror="alert(1)` }],
      "q"
    );
    expect(html).not.toContain(`onerror="alert(1)"`);
    expect(html).toContain("&quot;");
  });

  it("escapes a creator name containing markup", () => {
    const html = renderShortlist(
      [{ assetId: 1, title: "t", thumbnailUrl: "https://x.test/a.jpg", creatorName: "<b>x</b>" }],
      "q"
    );
    expect(html).not.toContain("<b>x</b>");
    expect(html).toContain("&lt;b&gt;");
  });

  it("escapes a queue id containing markup", () => {
    const html = renderShortlist(candidates, `q"><script>alert(1)</script>`);
    expect(html).not.toContain("<script>alert(1)</script>");
  });

  it("blocks non-http(s) thumbnail URL schemes such as javascript: and data:", () => {
    expect(sanitizeThumbnailUrl("javascript:alert(1)")).toBe("");
    expect(sanitizeThumbnailUrl("data:text/html,<script>alert(1)</script>")).toBe("");
    expect(sanitizeThumbnailUrl("file:///etc/passwd")).toBe("");
    expect(sanitizeThumbnailUrl("not a url")).toBe("");

    const html = renderShortlist(
      [{ assetId: 1, title: "t", thumbnailUrl: "javascript:alert(1)" }],
      "2026-08"
    );
    expect(html).not.toContain("javascript:");
    expect(html).toContain(`<img src=""`);
  });
});
