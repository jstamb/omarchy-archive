import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { buildPostFeed, feedPage, pageSize } from '../../src/lib/post-feed.mjs';

const posts = JSON.parse(readFileSync(new URL('../../data/posts.json', import.meta.url)));
const index = buildPostFeed(posts);
const page = (query) => feedPage(index, new URLSearchParams(query));

test('the complete archive is reachable once each in newest order', () => {
  const all = [];
  for (let n = 1; n <= page('').pages; n++) {
    const current = page('page=' + n);
    assert.equal(current.canonical, current.href(n));
    assert.equal(current.href(1), '/posts/');
    assert.ok(current.ids.length && current.ids.length <= pageSize);
    all.push(...current.ids);
  }
  assert.equal(new Set(all).size, posts.length);
  assert.deepEqual(all, [...posts].reverse().sort((a, b) => b.added_at.localeCompare(a.added_at)).map(p => p.id));
  assert.equal(page('page=9999999'), null);
  assert.equal(page('page=1.5'), null);
  assert.equal(page('page=0'), null);
});

test('filter, sort, paginate and clear independently of tracking parameters', () => {
  const view = page('kind=idea&kind=setup&platform=x&sort=posted&utm_source=demo');
  const exact = posts.filter(p => ['idea','setup'].includes(p.kind) && p.source_platform === 'x');
  assert.equal(view.total, exact.length);
  assert.equal(view.canonical, '/posts/');
  assert.equal(view.href(2), '/posts/?sort=posted&kind=idea&kind=setup&platform=x&page=2');
  const more = page(view.href(2).split('?')[1]);
  assert.equal(more.page, 2);
  assert(!more.ids.some(id => view.ids.includes(id)));
  const rare = posts.at(0).tags[0];
  assert.equal(page('tag=' + encodeURIComponent(rare)).total, posts.filter(p => p.tags.includes(rare)).length);
  assert.equal(page('tag=constructor&sort=__proto__').total, 0);
  assert.equal(page('sort=name').ids[0], [...posts].sort((a, b) => a.title.toLowerCase().localeCompare(b.title.toLowerCase()))[0].id);
  assert.equal(page('sort=featured').ids[0], index.ids.find(id => posts.find(p => p.id === id).featured));
});

test('each directory keeps its original membership and in-section counts across every page', () => {
  const sections = {
    '/resources/': p => p.kind !== 'setup',
    '/setups/': p => p.kind === 'setup',
    '/hardware/': p => p.form_factor || p.device || p.kind === 'hardware',
  };
  for (const [path, matches] of Object.entries(sections)) {
    const expected = posts.filter(matches);
    const browse = query => feedPage(index, new URLSearchParams(query), path);
    const view = browse('');
    assert.equal(view.total, expected.length);
    assert.equal(view.href(1), path);
    assert.equal(view.href(2), path + '?page=2');
    const all = Array.from({ length: view.pages }, (_, i) => browse('page=' + (i + 1)).ids).flat();
    assert.equal(all.length, expected.length);
    assert.deepEqual(new Set(all), new Set(expected.map(p => p.id)));
    for (const option of view.counts['form-factor'] ?? []) {
      const subset = expected.filter(p => (p.form_factor || 'unspecified') === option.value);
      assert.equal(subset.length, option.count);
      assert.equal(browse('form-factor=' + option.value + '&sort=name').total, subset.length);
    }
    const [first] = view.counts.tag;
    assert.equal(browse('tag=' + encodeURIComponent(first.value)).total, first.count);
    assert.equal(browse('sort=posted').total, expected.length);
  }
});
