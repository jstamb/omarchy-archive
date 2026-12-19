/** @typedef {[start: number, text: string, targetId: string]} PostLink */

/**
 * Split plain text into Astro children. Offsets refer to the build snapshot,
 * so check each slice against the live D1 summary before turning it into a link.
 *
 * @param {{id: string, summary: string | null}} post
 * @param {PostLink[]} [links]
 * @returns {{text: string, targetId?: string}[]}
 */
export function linkedText({ id, summary }, links = []) {
  if (!summary) return [];
  const parts = [];
  const targets = new Set();
  let cursor = 0;
  for (const [start, text, target] of links) {
    if (targets.size >= 2) break;
    if (!Number.isInteger(start) || start < cursor || !text.trim() || !summary.startsWith(text, start)) continue;
    if (target === id || targets.has(target) || !/^[a-z0-9][a-z0-9-]*$/.test(target)) continue;

    if (cursor < start) parts.push({ text: summary.slice(cursor, start) });
    parts.push({ text, targetId: target });
    targets.add(target);
    cursor = start + text.length;
  }
  if (cursor < summary.length) parts.push({ text: summary.slice(cursor) });
  return parts;
}
