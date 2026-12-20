// The anchor must be a topic both posts name, and appear in the destination
// headline. Section labels, formats and boilerplate are poor destinations.
const generic = new Set(`
  omarchy linux arch arch-linux desktop setup setups hardware laptop computer software
  themes theme plugin plugins bar bar-widget bar-plugin widget widgets marketplace plugin-marketplace
  install installer installation release update news review guide how-to tutorial other idea
  article post video photo screenshot screenshots image wallpaper wallpapers community
  open-source github pull-request pull-requests youtube dhh meetup event blog blog-post daily-driver
  terminal keyboard app apps project tool tip config custom build agent agents ai-agents
  performance security gaming game phone tablet mobile device display screen monitor
  audio camera battery browser mouse shortcut shortcuts keybindings settings coding-agent
  language english japanese chinese german spanish portuguese workspace workspaces work desktop-app old-hardware
  top-bar menu-bar desktop-setup desk logo icons dark-mode light-mode beta preview
  release-candidate omarchy-update x-article old-laptop files reboot first-impressions
  alpha digest omarchy-store explaining-omarchy today-in-omarchy omarchy-upstream
  omarchy-evangelist omarchy-byte first-plugin community-plugin dev-branch rc-channel ai-agent coding-agents
  progress work-in-progress next-update second-life workflow work-flow reviews episode series
  vibe-coded github-stars intro live omarchy-themes linux-omarchy dark-theme
  weekly evangelist self-hosted keyboard-first ai-generated sudo packages updates offline floating
`.trim().split(/\s+/));

// Useful for comparing two posts (e.g. printer drivers), weak as link text.
const contextOnly = new Set(`
  driver drivers port ports theme-aware dark light blue green orange fork merge merged
  record recording script usage local
`.trim().split(/\s+/));

// These terms have unrelated meanings even in a small sample. Treat them
// like popular topics so a terminal setting can't point to a TV remote.
const ambiguous = new Set(['remote-control', 'field-notes', 'window-management']);

const MAX_PER_CONTEXT = 48;
const MIN_GAP = 48;
const SECOND_LINK_MIN_LENGTH = 240;
const versionTag = /^omarchy-\d+-\d+$/;
const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

// Mask code, links, handles and paths without moving UTF-16 offsets. Ignore
// incidental mentions in the stock image description that ends many posts.
function prose(summary) {
  const mask = (span) => '•'.repeat(span.length);
  return summary.split(/\bThe hosted image\b/i, 1)[0]
    .replace(/```[\s\S]*?(?:```|$)|`[^`\n]*(?:`|$)/g, mask)
    .replace(/\[[^\]\n]*\]\([^)]*\)|<(a|code|pre)\b[^>]*>[\s\S]*?<\/\1>|<[^>\n]+>/gi, mask)
    .replace(/\bomarchy(?:-[\w-]+| (?:theme|plugin|pkg) (?:set|add|enable|install))\s+[\w.=-]+/g, mask)
    .replace(/(?<!\S)\S*(?:@|#|\/|\w\.[a-z])\S*/gi, mask);
}

function sourceKey(url) {
  return url?.split(/[?#]/, 1)[0].toLowerCase().replace(/\/+$/, '')
    .replace(/^https?:\/\/(?:www\.)?(?:twitter|x)\.com\//, 'x.com/');
}

// Compare whole words, keeping hyphenated compounds intact. Walk only the
// prefixes of this post's tags, never the complete archive vocabulary.
function mentions(text, topics) {
  const found = new Map();
  const words = [...text.matchAll(/[\p{L}\p{M}\p{N}_]+(?:[-‐‑][\p{L}\p{M}\p{N}_]+)*/gu)];
  for (let i = 0; i < words.length; i++) {
    const start = words[i].index;
    let tag = '';
    let end = start;
    for (let j = i; j < words.length; j++) {
      const word = words[j];
      if (j > i && !/^[ \t]+$/.test(text.slice(end, word.index))) break;
      tag += (tag ? '-' : '') + word[0].toLowerCase().replace(/[‐‑]/g, '-');
      end = word.index + word[0].length;
      if (topics.includes(tag) && !versionTag.test(tag) && !found.has(tag)) {
        found.set(tag, { start, end, text: text.slice(start, end) });
      }
      if (!topics.some((t) => t.startsWith(tag + '-'))) break;
    }
  }
  // Match a whole stable release only, never the prefix of a patch or RC.
  for (const match of text.matchAll(/\bOmarchy v?(\d+)\.(\d+)(?:\.0)?(?![\w-]|\.\d|\s+RC(?:\b|\d))/gi)) {
    const tag = `omarchy-${match[1]}-${match[2]}`;
    if (topics.includes(tag) && !found.has(tag)) {
      found.set(tag, { start: match.index, end: match.index + match[0].length, text: match[0] });
    }
  }
  return found;
}

function record(post) {
  const topics = post.tags.filter((tag) =>
    tag.length >= 4 && /[a-z]/.test(tag) && !generic.has(tag) &&
    !/^omarchy-\d+$|^\d+-(days?|months?|years?|inch)$/.test(tag) && tag !== post.author?.toLowerCase()
  );
  const headline = post.title.replace(/^@?([\w.-]+):\s+/, (prefix, name) =>
    name.toLowerCase() === post.author?.toLowerCase() ? '' : prefix);
  const guide = post.tags.some((tag) => /^(guide|tutorial|how-to|tip|install-guide)$/.test(tag)) ||
    /\b(how to|guide|walkthrough|tutorial)\b/i.test(headline);
  const context = [
    ...topics.filter((tag) => !versionTag.test(tag)),
    ...(post.related_theme_ids ?? []).map((id) => `theme:${id}`),
    ...(post.related_plugin_ids ?? []).map((id) => `plugin:${id}`),
  ];
  return {
    ...post,
    topics,
    context,
    sourceKey: sourceKey(post.source_url),
    named: mentions(prose(headline), topics),
    guide,
    event: /\b(meetup|conference|lightning[ -]talk)\b/i.test(headline) ||
      post.tags.some((tag) => tag === 'meetup' || tag === 'event'),
  };
}

function rank(source, target, tag, text) {
  // Release references are a fallback to the announcement, never a random
  // article that happened to be running that version.
  if (versionTag.test(tag)) return 1;
  const shared = source.context.filter((key) => key !== tag && target.context.includes(key));
  const sameItem = shared.some((key) => key.includes(':'));
  const phrase = tag.includes('-');
  const sameAuthor = source.author && source.author === target.author;
  if (!shared.length) {
    if (source.event !== target.event) return 0;
    // A passing phrase across different kinds needs a guide, a related
    // author, or the distinctive spelling of a name or model like RTX 3090.
    const focused = source.named.has(tag) || sameAuthor || source.guide || target.guide || source.kind === target.kind;
    if (phrase && !focused && !/\d|[A-Z].*[A-Z]/.test(text)) return 0;
    if (!phrase && (!source.named.has(tag) || !(sameAuthor || target.guide) || !/[A-Z0-9]/.test(text))) return 0;
  }
  // Strong shared context outranks a generic guide. Prefer a headline's
  // main subject to a passing reference near the end.
  return 2 + (sameItem ? 5 : 0) + 5 * shared.length + (phrase ? 2 : 0) +
    (target.guide ? 3 : 0) + (sameAuthor ? 1 : 0) + (source.kind === target.kind ? 2 : 0) +
    (target.named.get(tag).start < 32 ? 2 : 0) + (source.named.has(tag) ? 1 : 0);
}

// A common platform alone (e.g. Hyprland) connects unrelated stories.
// For popular terms, look up candidates by a second topic or catalog ID
// before applying the cap, so niche combinations stay discoverable.
function candidatesFor(tag, targets) {
  if (!ambiguous.has(tag) && targets.length <= (tag.includes('-') ? 24 : 12)) return () => targets;
  const groups = new Map();
  targets.sort((a, b) => Number(b.guide) - Number(a.guide) || byId(a, b));
  for (const target of targets) {
    for (const key of target.context) {
      if (key === tag) continue;
      if (!groups.has(key)) groups.set(key, []);
      const group = groups.get(key);
      if (group.length < MAX_PER_CONTEXT) group.push(target);
    }
  }
  return (source) => new Set(source.context.flatMap((key) => groups.get(key) ?? []));
}

function targetIndex(records) {
  const index = new Map();
  for (const post of records) {
    for (const tag of post.named.keys()) {
      if (contextOnly.has(tag)) continue;
      if (versionTag.test(tag) && (post.author?.toLowerCase() !== 'omarchy' ||
          !post.tags.includes('release') || post.tags.includes('release-candidate'))) continue;
      if (!index.has(tag)) index.set(tag, []);
      index.get(tag).push(post);
    }
  }
  return new Map(Array.from(index, ([tag, targets]) => [tag, candidatesFor(tag, targets)]));
}

/** @returns {Record<string, import('../../src/lib/linked-text.mjs').PostLink[]>} */
export function buildPostLinks(posts) {
  const records = posts
    .filter((p) => (!p.status || p.status === 'active') && !p.replaced_by && p.summary)
    .map(record);
  const index = targetIndex(records);
  const links = {};
  for (const source of records) {
    const text = prose(source.summary);
    const candidates = [];
    for (const [tag, match] of mentions(text, source.topics)) {
      for (const target of index.get(tag)?.(source) ?? []) {
        if (target.id === source.id || (source.sourceKey && target.sourceKey === source.sourceKey)) continue;
        const score = rank(source, target, tag, match.text);
        if (score) candidates.push({ id: target.id, tag, ...match, score });
      }
    }
    candidates.sort((a, b) => b.score - a.score || b.text.length - a.text.length || a.start - b.start || byId(a, b));

    const selected = [];
    for (const candidate of candidates) {
      if (selected.some((link) =>
        link.id === candidate.id || link.tag.includes(candidate.tag) || candidate.tag.includes(link.tag) ||
        (link.start < candidate.end + MIN_GAP && candidate.start < link.end + MIN_GAP)
      )) continue;
      selected.push(candidate);
      if (selected.length === 2 || text.length < SECOND_LINK_MIN_LENGTH) break;
    }
    if (selected.length) {
      links[source.id] = selected.sort((a, b) => a.start - b.start).map(({ start, text, id }) => [start, text, id]);
    }
  }
  return links;
}
