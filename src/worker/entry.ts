// Worker entry: images straight from R2, everything else through Astro.
import type { ExecutionContext } from '@cloudflare/workers-types';
import type { SSRManifest } from 'astro';
import { App } from 'astro/app';
import { handle } from '@astrojs/cloudflare/handler';
import type { Env } from '../lib/db';
import { archiveRedirect } from '../lib/public-url.mjs';
import { serveImage } from './images';

export function createExports(manifest: SSRManifest) {
  const app = new App(manifest);
  return {
    default: {
      async fetch(request: unknown, env: Env, ctx: ExecutionContext) {
        const url = new URL((request as Request).url);
        const destination = archiveRedirect(url, (request as Request).method);
        if (destination) return Response.redirect(destination, 301) as never;
        if (url.pathname.startsWith('/images/')) return serveImage(request as never, env.IMAGES, ctx) as never;
        // The feed lives at /feed.xml; send the common guess there in one hop.
        if (url.pathname === '/feed' || url.pathname === '/feed/') {
          return new Response(null, { status: 301, headers: { Location: `/feed.xml${url.search}` } }) as never;
        }
        return handle(manifest, app, request as never, env as never, ctx as never);
      },
    },
  };
}
