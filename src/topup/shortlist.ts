import type { Candidate } from "./types.js";

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Defense-in-depth URL scheme allowlist for `<img src>`. Only `https:` and
 * `http:` URLs are emitted; `javascript:`, `data:`, `file:`, or unparseable
 * values collapse to an empty string.
 */
export function sanitizeThumbnailUrl(raw: string): string {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return "";
    }
    return escapeHtml(raw);
  } catch {
    return "";
  }
}

function card(c: Candidate & { softDuplicateOf?: number }): string {
  const dims = c.width && c.height ? `${c.width}×${c.height}` : "";
  const creator = c.creatorName ? escapeHtml(c.creatorName) : "";
  const warn =
    c.softDuplicateOf !== undefined
      ? `<p class="warn">Similar to owned asset ${c.softDuplicateOf}</p>`
      : "";
  return `<label class="card">
  <input type="checkbox" value="${c.assetId}" onchange="update()">
  <img src="${sanitizeThumbnailUrl(c.thumbnailUrl)}" alt="${escapeHtml(c.title)}" loading="lazy">
  <p class="title">${escapeHtml(c.title)}</p>
  <p class="meta">id ${c.assetId} · ${dims} ${creator}</p>
  ${warn}
</label>`;
}

export function renderShortlist(
  candidates: Array<Candidate & { softDuplicateOf?: number }>,
  queueId: string
): string {
  if (candidates.length === 0) {
    throw new Error("Cannot render a shortlist with no candidates");
  }
  const safeQueue = escapeHtml(queueId);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Stock shortlist ${safeQueue}</title>
<style>
  body { font-family: system-ui, sans-serif; margin: 2rem; background: #111; color: #eee; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 1rem; }
  .card { display: block; background: #1c1c1c; border-radius: 8px; padding: .5rem; cursor: pointer; }
  .card img { width: 100%; height: 150px; object-fit: cover; border-radius: 4px; }
  .title { font-size: .9rem; margin: .4rem 0 .2rem; }
  .meta { font-size: .75rem; color: #999; margin: 0; }
  .warn { font-size: .75rem; color: #e0a030; margin: .3rem 0 0; }
  #cmd { width: 100%; font-family: ui-monospace, monospace; padding: .6rem; margin-top: .5rem; }
  .bar { position: sticky; top: 0; background: #111; padding: 1rem 0; border-bottom: 1px solid #333; }
  .note { font-size: .8rem; color: #888; }
</style>
</head>
<body>
<div class="bar">
  <h1>Shortlist ${safeQueue}</h1>
  <p class="note">Thumbnails load from Adobe's CDN, so this page needs network access.
     Tick what you want, then run the command below. Licensing spends real credits.</p>
  <input id="cmd" readonly data-queue="${safeQueue}" value="npm run approve -- ${safeQueue}">
</div>
<div class="grid">
${candidates.map(card).join("\n")}
</div>
<script>
function update() {
  var el = document.getElementById('cmd');
  var queue = el.dataset.queue;
  var picks = Array.from(document.querySelectorAll('input:checked')).map(function (i) { return i.value; });
  el.value = 'npm run approve -- ' + queue + (picks.length ? ' --picks ' + picks.join(',') : '');
}
</script>
</body>
</html>
`;
}
