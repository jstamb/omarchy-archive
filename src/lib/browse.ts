import index from '../generated/post-feed.json';
import { cacheHeaders, env, feedPosts } from './db';
import { feedPage } from './post-feed.mjs';

/** Load the requested slice or fail cleanly if a deployment is out of sync. */
export async function browse(path: keyof typeof index.sections, url: URL, locals: App.Locals, headers: Headers) {
  const view = feedPage(index, url.searchParams, path);
  if (!view) return new Response('Feed page not found', { status: 404 });
  const items = await feedPosts(env(locals).DB, view.ids);
  if (items.length !== view.ids.length) {
    return new Response('The archive is updating. Try again shortly.', {
      status: 503, headers: { 'Retry-After': '60', 'Cache-Control': 'no-store' },
    });
  }
  cacheHeaders(headers, ['posts', ...items.map(post => 'post:' + post.id)]);
  return { items, view, suffix: view.page > 1 ? ' · Page ' + view.page : '' };
}
