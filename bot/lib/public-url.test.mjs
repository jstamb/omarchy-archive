import assert from 'node:assert/strict';
import { test } from 'node:test';
import { archiveRedirect } from '../../src/lib/public-url.mjs';

test('all production aliases point directly to HTTPS apex', () => {
  const canonical = 'https://omarchyarchive.com';
  for (const origin of ['http://omarchyarchive.com', 'http://www.omarchyarchive.com', 'https://www.omarchyarchive.com']) {
    for (const path of ['/', '/plugins/', '/posts/example/?q=a%20b&from=1', '/sitemap.xml?part=posts-2', '/robots.txt', '//another.example/']) {
      for (const method of ['GET', 'HEAD']) {
        const target = archiveRedirect(new URL(origin + path), method);
        assert.equal(target, canonical + path);
        assert.equal(new URL(target).origin, canonical);
        assert.equal(archiveRedirect(new URL(target), method), null);
      }
    }
    assert.equal(archiveRedirect(new URL(origin + '/feed/?a=1'), 'GET'), canonical + '/feed.xml?a=1');
    assert.equal(archiveRedirect(new URL(origin + '/api/'), 'POST'), null);
  }
});

test('previews, localhost and unrelated hosts never redirect to production', () => {
  for (const url of ['http://localhost:4321/', 'https://omarchy-archive-staging.jordan-05f.workers.dev/', 'https://omarchyarchive.com.example/']) {
    assert.equal(archiveRedirect(new URL(url), 'GET'), null);
  }
});
