import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildPostLinks } from './post-links.mjs';
import { linkedText } from '../../src/lib/linked-text.mjs';

function post(id, title, tags, extra = {}) {
  return { id, title, tags, kind: 'other', summary: title, source_url: `https://example.org/${id}`, ...extra };
}

const guide = post('guide', 'Secure Boot guide', ['secure-boot', 'guide'], { kind: 'idea' });

test('exact text survives punctuation, case, Unicode and repeated mentions', () => {
  const summary = '🚀 Enable sEcUrE‑BoOt, then check Secure Boot again.';
  const source = post('source', 'Boot settings', ['secure-boot'], { summary });
  assert.deepEqual(buildPostLinks([source, guide]).source, [[summary.indexOf('sEcUrE'), 'sEcUrE‑BoOt', 'guide']]);
  assert.deepEqual(buildPostLinks([source]), {});
});

test('requires a shared topic, a matching headline and an active, distinct destination', () => {
  const source = post('source', 'Enable Secure Boot', ['secure-boot'], { source_url: 'https://x.com/a/status/1' });
  const ignored = [
    post('untagged', 'Secure Boot', ['other']),
    post('incidental', 'Other news', ['secure-boot'], { summary: 'Secure Boot' }),
    post('repost', 'Secure Boot', ['secure-boot'], { source_url: 'https://twitter.com/A/status/1/?s=12' }),
    post('empty', 'Secure Boot', ['secure-boot'], { summary: null }),
    ...['replaced', 'unavailable', 'deprecated'].map((status) => ({ ...guide, id: status, status })),
    { ...guide, id: 'retired', replaced_by: 'source' },
  ];
  for (const other of ignored) assert.equal(buildPostLinks([source, other]).source, undefined, other.id);
  assert.deepEqual(buildPostLinks([source, { ...guide, status: 'active' }]).source, [[7, 'Secure Boot', 'guide']]);
});

test('skips generic text, partial words, identifiers, commands, markup and attribution', () => {
  const generic = ['omarchy', 'plugin', 'desktop', 'hardware', 'linux', 'guide'];
  const subject = 'Omarchy desktop plugin guide for Linux hardware';
  const ignored = [
    'Secure Bootloader, Insecure Boot, λSecure Boot, Secure_Boot, non-secure-boot.',
    'https://example.org/secure-boot @secure-boot #secure-boot foo/secure-boot Secure-Boot.org',
    'omarchy theme set secure-boot and `Secure Boot` and ```\nSecure Boot\n```',
    '<a href="/posts/guide/">Secure Boot</a> [Secure Boot](https://example.org)',
    'The hosted image shows Secure Boot.',
  ];
  for (const summary of ignored) {
    const source = post('source', 'Boot settings', ['secure-boot'], { summary });
    assert.equal(buildPostLinks([guide, source]).source, undefined, summary);
  }
  assert.deepEqual(buildPostLinks([post('a', subject, generic), post('b', subject, generic)]), {});
  const attribution = post('author', 'Waybar: New guide', ['waybar', 'guide'], { author: 'Waybar' });
  assert.equal(buildPostLinks([attribution, post('test', 'Waybar', ['waybar'])]).test, undefined);
});

test('the first eligible mention wins even if the phrase appears inside code first', () => {
  const summary = 'Ignore `Secure Boot`, then check secure boot in firmware.';
  const source = post('source', 'Boot settings', ['secure-boot'], { summary });
  assert.deepEqual(buildPostLinks([source, guide]).source, [[summary.indexOf('secure boot'), 'secure boot', 'guide']]);
});

test('prefers helpful guides on a tie, but stronger shared context wins regardless of input order', () => {
  const posts = [
    guide,
    post('casual', 'Secure Boot worked', ['secure-boot']),
    post('source', 'Enable Secure Boot', ['secure-boot']),
    post('intel', 'Intel MacBook Pro guide', ['macbook-pro', 'intel-mac', 'guide']),
    post('m4', 'M4 Pro MacBook Pro audio', ['m4-pro', 'macbook-pro', 'apple-silicon']),
    post('reader', 'An Apple Silicon laptop', ['m4-pro', 'macbook-pro', 'apple-silicon'], {
      summary: 'My MacBook Pro has muted speakers.',
    }),
  ];
  const links = buildPostLinks(posts);
  assert.equal(links.source[0][2], 'guide');
  assert.equal(links.reader[0][2], 'm4');
  assert.deepEqual(buildPostLinks([...posts].reverse()), links);
});

test('explicit shared catalog references outrank loose matches and events stay distinct', () => {
  const theme = post('theme', 'Tokyo Night palette', ['tokyo-night'], { related_theme_ids: ['tokyo-night'] });
  const meetup = post('event', 'Tokyo Night meetup', ['tokyo-night', 'meetup']);
  const setup = post('setup', 'Tokyo Night desktop', ['tokyo-night'], { related_theme_ids: ['tokyo-night'] });
  assert.equal(buildPostLinks([setup, meetup]).setup, undefined);
  const other = post('other', 'Tokyo Night guide', ['tokyo-night', 'guide']);
  assert.equal(buildPostLinks([setup, other, meetup, theme]).setup[0][2], 'theme');
  const calendar = post('calendar', 'Tokyo Night calendar entry', ['tokyo-night', 'event']);
  assert.deepEqual(buildPostLinks([setup, calendar]), {});
});

test('ambiguous phrases need corroboration and incidental wording cannot act as a topic', () => {
  const kitty = post('kitty', 'Kitty remote control', ['remote-control', 'kitty']);
  const tv = post('tv', 'TV Remote Control', ['remote-control', 'uber-tv']);
  assert.deepEqual(buildPostLinks([kitty, tv]), {});
  const setting = post('setting', 'Remote control over a socket', ['kitty', 'remote-control']);
  assert.deepEqual(buildPostLinks([tv, setting, kitty]).kitty, [[6, 'remote control', 'setting']]);
  for (const word of ['progress', 'driver', 'work in progress']) {
    const tags = ['apple-silicon', word.replaceAll(' ', '-')];
    assert.deepEqual(buildPostLinks([post('a', 'iOS ' + word, tags), post('b', 'Kernel ' + word, tags)]), {});
  }
});

test('a passing phrase across categories needs a stronger reason to link', () => {
  const source = post('machine', 'A portable setup', ['disk-encryption'], {
    kind: 'setup', summary: 'I enabled disk encryption.',
  });
  const target = post('utility', 'Disk encryption status', ['disk-encryption'], { kind: 'plugin' });
  assert.equal(buildPostLinks([source, target]).machine, undefined);
  const links = buildPostLinks([source, { ...target, tags: [...target.tags, 'guide'] }]);
  assert.deepEqual(links.machine, [[10, 'disk encryption', 'utility']]);
});

test('an update favors the original author over another project with the same name', () => {
  const posts = [
    post('update', 'Task Manager v2', ['task-manager'], { author: 'alex' }),
    post('alternative', 'Task Manager for Omarchy', ['task-manager'], { author: 'sam' }),
    post('original', 'Task Manager v1', ['task-manager'], { author: 'alex' }),
  ];
  assert.deepEqual(buildPostLinks(posts).update, [[0, 'Task Manager', 'original']]);
});

test('popular topics require a second signal and retain matches beyond the first candidates', () => {
  const frequent = Array.from({ length: 100 }, (_, i) =>
    post(`article-${i}`, 'MacBook Pro', ['macbook-pro', 'intel-mac']));
  const source = post('source', 'Testing a MacBook Pro', ['macbook-pro', 'm4-pro']);
  const match = post('z-match', 'MacBook Pro audio', ['macbook-pro', 'm4-pro']);
  assert.equal(buildPostLinks([...frequent, source]).source, undefined);
  assert.equal(buildPostLinks([...frequent, source, match]).source[0][2], match.id);
});

test('stable release mentions only lead to the matching release announcement', () => {
  const tags = ['omarchy-4-6', 'release'];
  const release = post('release', 'Omarchy 4.6 is here', tags, { author: 'omarchy' });
  const source = post('source', 'Trying Omarchy v4.6.0', ['omarchy-4-6']);
  const unrelated = post('other', 'An app for Omarchy 4.6', tags);
  assert.deepEqual(buildPostLinks([source, unrelated]), {});
  assert.deepEqual(buildPostLinks([source, release]).source, [[7, 'Omarchy v4.6.0', 'release']]);
  for (const summary of ['Omarchy 4.6 RC1', 'Omarchy 4.6.0-rc2', 'Omarchy 4.6.1', 'Omarchy 4.60']) {
    assert.equal(buildPostLinks([{ ...source, summary }, release]).source, undefined);
  }
});

test('short summaries get one link, longer summaries get up to two spaced, distinct links', () => {
  const tags = ['secure-boot', 'disk-encryption', 'dual-boot'];
  const targets = [guide, post('disk', 'Disk encryption', [tags[1]]), post('dual', 'Dual boot', [tags[2]])];
  const source = post('source', 'Boot settings', tags);
  const matches = (summary) => buildPostLinks([...targets, { ...source, summary }]).source;
  const filler = ' More context for readers.'.repeat(6);
  assert.equal(matches('Secure Boot, disk encryption and dual boot').length, 1);
  assert.equal(matches('Secure Boot and dual boot.' + filler + filler).length, 1);
  const long = `Secure Boot.${filler} Disk encryption.${filler} Dual boot.`;
  const links = matches(long);
  assert.equal(links.length, 2);
  assert.ok(links[0][0] < links[1][0]);
  assert.notEqual(links[0][2], links[1][2]);
});

test('the real archive renders losslessly and all generated links resolve to other active posts', () => {
  const posts = JSON.parse(readFileSync(new URL('../../data/posts.json', import.meta.url), 'utf8'));
  const byId = new Map(posts.map((p) => [p.id, p]));
  const index = buildPostLinks(posts);
  assert.ok(Object.keys(index).length > 0);
  for (const post of posts) {
    const links = Object.hasOwn(index, post.id) ? index[post.id] : [];
    const parts = linkedText(post, links);
    assert.equal(parts.map((part) => part.text).join(''), post.summary ?? '', post.id);
    assert.equal(parts.filter((part) => part.targetId).length, links.length, post.id);
    assert.ok(links.length <= 2);
    assert.equal(new Set(links.map(([, text]) => text.toLowerCase())).size, links.length);
    for (const [, , id] of links) {
      const target = byId.get(id);
      assert.ok(target && !target.replaced_by && (!target.status || target.status === 'active'), id);
      assert.notEqual(id, post.id);
      assert.notEqual(target.source_url, post.source_url);
      assert.ok(post.tags.some((tag) => target.tags.includes(tag)));
    }
  }
});
