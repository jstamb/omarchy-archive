import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';

/** First-party plugins in data/plugins.json — upstream adds bundled ones, so never hardcode. */
function firstPartyPluginCount() {
  const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../data/plugins.json');
  return JSON.parse(readFileSync(file, 'utf8')).filter((plugin) => plugin.first_party).length;
}

/** Last record in posts.json that carries the newest added_at — ingest appends. */
function mostRecentlyIndexedPost() {
  const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../data/posts.json');
  const posts = JSON.parse(readFileSync(file, 'utf8'));
  const newest = posts.reduce((max, post) => (post.added_at > max ? post.added_at : max), '');
  return [...posts].reverse().find((post) => post.added_at === newest);
}

// These tests exercise the actual built Pagefind index, not substituted results.
test('a preview exposes all matches beyond its eight visible links', async ({ page }) => {
  await page.goto('/');
  const search = page.locator('[data-search]').filter({ has: page.locator('#site-search') });
  await search.locator('input').fill('tailscale');
  await expect(search.locator('[data-search-note]')).toContainText(/matches/);
  const total = Number((await search.locator('[data-search-note]').innerText()).match(/\d+/)?.[0]);
  expect(total).toBeGreaterThan(8);
  const continuation = search.getByRole('link', { name: /view all/i });
  await expect(continuation).toBeVisible();
  await continuation.click();
  await expect(page).toHaveURL(/\/search\/\?q=tailscale/);
  const pageSize = Math.min(20, total);
  await expect(page.locator('main [data-search-results] > li')).toHaveCount(pageSize);
  if (total > 20) {
    await expect(page.getByRole('link', { name: /next/i })).toBeVisible();
  }
});

test('pagination and entity filters restore from shared URLs', async ({ page }) => {
  const response = await page.goto('/search/?q=omarchy&type=plugin&page=2');
  expect(response.status()).toBe(200);
  const hits = page.locator('main [data-search-results] > li');
  await expect(hits).toHaveCount(20);
  const readHrefs = () => hits.locator('a').evaluateAll(nodes => nodes.map(node => node.getAttribute('href')));
  // A page is identified by which records it holds, not the order they sit in:
  // Pagefind leaves equally scored hits in whatever order the index chunks
  // resolve in, so two loads of the same query can shuffle a tie.
  const readPage = async () => (await readHrefs()).sort();
  const secondPage = await readPage();
  expect(secondPage.every(url => url.startsWith('/plugins/'))).toBe(true);
  await page.reload();
  await expect(hits).toHaveCount(20);
  expect(await readPage()).toEqual(secondPage);
  await page.getByRole('link', { name: /previous/i }).click();
  await expect(page).not.toHaveURL(/page=2/);
  await expect.poll(readPage).not.toEqual(secondPage);
  await expect(hits).toHaveCount(20);
  await page.goBack();
  await expect(page).toHaveURL(/page=2/);
  await expect.poll(readPage).toEqual(secondPage);
  await expect(hits).toHaveCount(20);
});

test('failed index loading offers retry and recovers without a reload', async ({ page }) => {
  await page.route('**/api/search.json*', route => route.abort());
  const response = await page.goto('/search/?q=tailscale');
  expect(response.status()).toBe(200);
  const retry = page.getByRole('button', { name: /retry|try again/i });
  await expect(retry).toBeVisible();
  await page.unroute('**/api/search.json*');
  await retry.click();
  await expect(page.locator('main [data-search-results] > li').first()).toBeVisible();
});

test('mobile detail pages keep global search visible outside the navigation drawer', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/themes/aetheria/');
  const search = page.locator('header').getByRole('link', { name: /search/i });
  await expect(search).toBeVisible();
  await expect(search).toBeInViewport();
  await search.click();
  await expect(page).toHaveURL(/\/search\//);
  await expect(page.locator('main').getByRole('searchbox')).toBeVisible();
});

test('the mobile drawer opens the full archive navigation and closes again', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/themes/');
  const drawer = page.locator('[data-nav-drawer]');
  const toggle = page.getByRole('button', { name: /menu/i });
  const plugins = drawer.getByRole('link', { name: /^Plugins/ });

  // Closed: off-canvas and out of reach, not merely translated off screen.
  await expect(drawer).toBeHidden();
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(plugins).toBeInViewport();
  // The header stays on top, so the toggle is still the visible close control.
  await expect(toggle).toBeInViewport();

  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');

  // A link both navigates and leaves the drawer closed behind it.
  await toggle.click();
  await plugins.click();
  await expect(page).toHaveURL(/\/plugins\/$/);
  await expect(drawer).toBeHidden();
});

test('the wide layout shows the navigation rail with no drawer toggle', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/themes/');
  await expect(page.locator('[data-nav-drawer]')).toBeVisible();
  await expect(page.getByRole('button', { name: /menu/i })).toBeHidden();
  await expect(page.locator('[data-nav-scrim]')).toBeHidden();
});

test('mobile plugin filters leave the first result accessible without a wall of chips', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/plugins/');
  const first = page.locator('main article').first();
  await expect(first).toBeVisible();
  const box = await first.boundingBox();
  expect(box.y).toBeLessThan(844);
  const toggle = page.getByRole('button', { name: /filters/i });
  await expect(toggle).toBeVisible();
  await toggle.click();
  await page.locator('button[data-facet="ownership"][data-value="first-party"]').click();
  await expect(page).toHaveURL(/ownership=first-party/);
  await expect(page.locator('main article:visible')).toHaveCount(firstPartyPluginCount());
});

test('filter changes do not detach and reinsert gallery cards', async ({ page }) => {
  await page.goto('/plugins/');
  await page.evaluate(() => {
    const parent = document.querySelector('main article').parentElement;
    window.__cardMutations = 0;
    new MutationObserver(records => {
      window.__cardMutations += records.filter(record => record.type === 'childList').length;
    }).observe(parent, { childList: true });
  });
  await page.locator('button[data-facet="ownership"][data-value="first-party"]').click();
  await expect(page.locator('main article:visible')).toHaveCount(firstPartyPluginCount());
  expect(await page.evaluate(() => window.__cardMutations)).toBe(0);
});

test('the full plugin table filters all records and restores its query', async ({ page }) => {
  await page.goto('/plugins/all/');
  const input = page.locator('main').getByRole('searchbox');
  await expect(input).toBeVisible();
  await input.fill('tailscale');
  await expect(page).toHaveURL(/q=tailscale/);
  const rows = page.locator('main tbody tr:visible');
  await expect(rows.first()).toBeVisible();
  const count = await rows.count();
  expect(count).toBeGreaterThan(0);
  expect(count).toBeLessThan(100);
  await page.reload();
  await expect(input).toHaveValue('tailscale');
  await expect(rows).toHaveCount(count);
  await input.fill('no-such-plugin-archive-regression');
  await expect(rows).toHaveCount(0);
  await expect(page.locator('main').getByRole('status')).toContainText(/0|no/i);
});

test('copy feedback matches what actually reached the clipboard', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read'], { origin: 'http://127.0.0.1:4322' });
  const session = await context.newCDPSession(page);
  const origin = 'http://127.0.0.1:4322';
  await session.send('Browser.setPermission', {
    permission: { name: 'clipboard-write' },
    setting: 'denied',
    origin,
  });
  await page.goto('/themes/aetheria/');
  const button = page.locator('main [data-copy]').first();
  const command = await button.getAttribute('data-copy');
  await button.evaluate(node => node.click());
  await page.waitForFunction(() => {
    const button = document.querySelector('main [data-copy]');
    return button?.dataset.copied === 'true' || Boolean(document.querySelector('[data-copy-status]')?.textContent);
  });
  if ((await button.getAttribute('data-copied')) === 'true') {
    // The UI claims success with the Clipboard API denied, so the fallback
    // must have really copied: the clipboard holds the exact command.
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(command);
  } else {
    // Honest failure: manual-copy guidance and the command still selectable.
    await expect(page.locator('[data-copy-status]').filter({ hasText: /./ }).first()).toContainText(/copy/i);
    await expect(page.locator('main')).toContainText(command);
  }
});

test('the complete index discovers a plugin absent from the browsing subset', async ({ page }) => {
  await page.goto('/plugins/');
  const browsed = await page.locator('main article a[href^="/plugins/"]').evaluateAll(links => links.map(link => link.getAttribute('href')));
  await page.goto('/plugins/all/');
  const candidate = await page.locator('main tbody tr a[href^="/plugins/"]').evaluateAll((links, browsed) => {
    const link = links.find(link => !browsed.includes(link.getAttribute('href')));
    return link ? { href: link.getAttribute('href'), name: link.textContent.trim() } : null;
  }, browsed);
  expect(candidate).not.toBeNull();
  await page.locator('main').getByRole('searchbox').fill(candidate.name);
  await expect(page.locator(`main tbody tr:visible a[href="${candidate.href}"]`)).toBeVisible();
});

test('creator pages link from a named theme author', async ({ page }) => {
  await page.goto('/themes/nord/');
  const author = page.locator('.facts a[href^="/creators/"]');
  await expect(author).toBeVisible();
  await author.click();
  await expect(page).toHaveURL(/\/creators\//);
  await expect(page.locator('main h1')).not.toHaveText('');
  await expect(page.locator('main article, main .grid .card').first()).toBeVisible();
});

test('theme compare restores ids from the URL', async ({ page }) => {
  const response = await page.goto('/themes/compare/?ids=nord,gruvbox');
  expect(response.status()).toBe(200);
  await expect(page.locator('[data-compare-grid] article')).toHaveCount(2);
  await expect(page).toHaveURL(/ids=nord,gruvbox/);
});

test('saved collections persist in this browser', async ({ page }) => {
  await page.goto('/themes/');
  const card = page.locator('article[data-card]').first();
  const href = await card.locator('.card__title a').getAttribute('href');
  await card.locator('[data-save]').click();
  await expect(card.locator('[data-save]')).toHaveAttribute('aria-pressed', 'true');
  await expect(card.locator('[data-save-dest]')).toBeVisible();
  await card.locator('[data-save-dest]').click();
  await expect(page).toHaveURL(/\/saved\//);
  await expect(page.locator(`[data-saved-list] a[href="${href}"]`)).toBeVisible();
});

test('the masthead shows when the index last ran, in Pacific Time', async ({ page }) => {
  await page.goto('/');
  const live = page.locator('.index-live');
  await expect(live).toBeVisible();
  await expect(live).toContainText(/last indexed:/i);
  await expect(live).toContainText(/Pacific Time/);
});

test('the masthead index stamp stays on one line', async ({ page }) => {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/');
    const live = page.locator('.index-live');
    await expect(live).toBeVisible();
    const box = await live.boundingBox();
    expect(box, `index stamp missing at ${width}px`).not.toBeNull();
    expect(box.height, `index stamp wrapped at ${width}px`).toBeLessThan(28);
  }
});

test('the feed leads with the most recently indexed post', async ({ page }) => {
  const latest = mostRecentlyIndexedPost();
  expect(latest).toBeTruthy();
  await page.goto('/posts/');
  const first = page.locator('main article[data-card]').first();
  await expect(first.locator('.card__title a')).toHaveAttribute('href', `/posts/${latest.id}/`);
});

test('the homepage just-indexed strip leads with the most recently indexed post', async ({ page }) => {
  const latest = mostRecentlyIndexedPost();
  await page.goto('/');
  const first = page.locator('main article[data-card]').first();
  await expect(first.locator('.card__title a')).toHaveAttribute('href', `/posts/${latest.id}/`);
});

test('the homepage leads with recently indexed posts, not a static featured strip', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('main h2').first()).toContainText(/just indexed/i);
  await expect(page.locator('main h2', { hasText: 'Featured' })).toHaveCount(0);
});

test('start and install pages link the official ISO, not a fabricated /download path', async ({ page }) => {
  for (const path of ['/start/', '/install/']) {
    await page.goto(path);
    await expect(page.locator('a[href="https://omarchy.org/download"]')).toHaveCount(0);
    await expect(page.locator('a[href="https://omarchy.org/#install"]').first()).toBeVisible();
    const iso = page.locator('a[href^="https://iso.omarchy.org/"][href$=".iso"]');
    await expect(iso.first()).toBeVisible();
    await expect(page.locator('a[href$=".iso.sha256"]').first()).toBeVisible();
    await expect(page.locator('a[href$=".iso.sig"]').first()).toBeVisible();
  }
});

test('an out of range search page recovers to a reachable results page', async ({ page }) => {
  const response = await page.goto('/search/?q=tailscale&type=plugin&page=99999');
  expect(response.status()).toBe(200);
  await expect(page.locator('main [data-search-results] > li').first()).toBeVisible();
  await expect(page).not.toHaveURL(/page=99999/);
  expect(await page.locator('main [data-search-results] a').evaluateAll(links => links.every(link => link.getAttribute('href').startsWith('/plugins/')))).toBe(true);
});

test.describe('in-content post links', () => {
  test.use({ javaScriptEnabled: false });

  test('summary links are rendered on the server and lead to the intended posts', async ({ page }) => {
    const posts = JSON.parse(readFileSync(new URL('../../data/posts.json', import.meta.url), 'utf8'));
    const index = JSON.parse(readFileSync(new URL('../../src/generated/post-links.json', import.meta.url), 'utf8'));
    const post = posts.find((p) => index[p.id]?.length === 2);
    expect(post).toBeTruthy();
    await page.goto(`/posts/${post.id}/`);
    const lede = page.locator('main .pagehead__lede');
    expect(await lede.textContent()).toBe(post.summary);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', post.summary);
    await expect(page.locator('main h1 a')).toHaveCount(0);
    const anchors = lede.locator('a');
    await expect(anchors).toHaveCount(2);
    for (const [i, [, text, id]] of index[post.id].entries()) {
      await expect(anchors.nth(i)).toHaveText(text);
      await expect(anchors.nth(i)).toHaveAttribute('href', `/posts/${id}/`);
      await expect(page.locator(`main [data-card] a[href="/posts/${id}/"]`)).toHaveCount(0);
    }
    const target = posts.find((p) => p.id === index[post.id][0][2]);
    await anchors.first().click();
    await expect(page.locator('main h1')).toHaveText(target.title);
    await expect(page.locator('footer').first()).toBeVisible();
  });
});

test('post pages link related plugins by dashed slug, and the link resolves', async ({ page }) => {
  const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../data/posts.json');
  const post = JSON.parse(readFileSync(file, 'utf8')).find((record) => (record.related_plugin_ids ?? []).some((id) => id.includes('.')));
  const dotted = post.related_plugin_ids.find((id) => id.includes('.'));
  const slug = dotted.replace(/\./g, '-');
  await page.goto(`/posts/${post.id}/`);
  const section = page.locator('main section', { has: page.locator('h2', { hasText: 'Plugins in this post' }) });
  const hrefs = await section.locator('.panel__title a').evaluateAll((links) => links.map((link) => link.getAttribute('href')));
  expect(hrefs).toContain(`/plugins/${slug}/`);
  expect(hrefs.some((href) => href.includes('.'))).toBe(false);
  const response = await page.request.get(`/plugins/${slug}/`);
  expect(response.status()).toBe(200);
});

test('/feed and /feed/ permanently redirect to /feed.xml', async ({ request }) => {
  for (const guess of ['/feed', '/feed/']) {
    const response = await request.get(guess, { maxRedirects: 0 });
    expect(response.status()).toBe(301);
    expect(response.headers().location).toBe('/feed.xml');
  }
  const feed = await request.get('/feed.xml');
  expect(feed.status()).toBe(200);
});

test('community feed filters all pages and resets the page when changing facets', async ({ page }) => {
  await page.goto('/posts/?page=2');
  await expect(page.locator('a[rel=prev]')).toHaveAttribute('href', '/posts/');
  const chip = page.locator('[data-facet=kind][data-value=setup]');
  await chip.click();
  await expect(page).toHaveURL(/\/posts\/\?kind=setup#feed$/);
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await page.locator('a[rel=next]').click();
  await expect(page).toHaveURL(/kind=setup&page=2$/);
  await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', 'https://omarchyarchive.com/posts/');
  await expect(page.locator('[data-card]:not([data-facet-kind="setup"])')).toHaveCount(0);
  await page.locator('[data-post-filters] a.filters__reset').click();
  await expect(page).toHaveURL(/\/posts\/#feed$/);
  await expect(page.locator('a[rel=next]')).toHaveAttribute('href', '/posts/?page=2');
});

test('mobile feed directories have usable filters and linked pages without horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  for (const route of ['/posts/', '/resources/', '/hardware/', '/setups/']) {
    const response = await page.goto(route);
    expect(response.status()).toBe(200);
    expect((await response.body()).byteLength).toBeLessThan(1_500_000);
    const first = page.locator('[data-card]').first();
    await expect(first).toBeVisible();
    await expect(page.locator('a[rel=next]')).toHaveAttribute('href', route + '?page=2');
    await page.locator('[data-post-filters] summary').click();
    await expect(page.locator('#post-tag')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  }
});
