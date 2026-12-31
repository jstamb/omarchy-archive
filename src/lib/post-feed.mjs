// A page stays below the 90-id D1 lookup limit. Build only a compact index of
// IDs and facet membership. The Worker reads full documents for one page.
export const pageSize = 72;

export function buildPostFeed(posts) {
  const newest = posts.map((_, i) => i).sort((a, b) =>
    posts[b].added_at.localeCompare(posts[a].added_at) || b - a);
  const sorted = newest.map(i => posts[i]);
  const order = sorted.map((_, i) => i);
  const posted = (i) => sorted[i].created_at ?? sorted[i].added_at;
  const facets = {};
  for (const key of ['kind', 'platform', 'tag', 'form-factor']) {
    const groups = new Map();
    sorted.forEach((post, i) => {
      const values = {
        tag: post.tags,
        platform: [post.source_platform],
        kind: [post.kind],
        'form-factor': [post.form_factor || 'unspecified'],
      }[key];
      for (const value of new Set(values)) {
        if (!value) continue;
        if (!groups.has(value)) groups.set(value, []);
        groups.get(value).push(i);
      }
    });
    facets[key] = Object.fromEntries([...groups].sort(([a, aa], [b, bb]) => bb.length - aa.length || a.localeCompare(b)));
  }
  // Keep a single list of source records. Each section owns its membership
  // and counts so, for example, a tag on a setup cannot leak into Resources.
  function section(ids, keys) {
    const scope = new Set(ids);
    /** @type {Record<string, {value:string, count:number}[]>} */
    const counts = {};
    for (const key of keys) {
      counts[key] = Object.entries(facets[key])
        .map(([value, rows]) => ({ value, count: rows.filter(i => scope.has(i)).length }))
        .filter(option => option.count)
        .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
    }
    return { ids, counts };
  }
  const general = ['kind', 'platform', 'tag'];
  const devices = ['form-factor', 'platform', 'tag'];
  return {
    sections: {
      '/posts/': section(order, general),
      '/resources/': section(order.filter(i => sorted[i].kind !== 'setup'), general),
      '/setups/': section(order.filter(i => sorted[i].kind === 'setup'), devices),
      '/hardware/': section(order.filter(i => {
        const p = sorted[i];
        return p.form_factor || p.device || p.kind === 'hardware';
      }), devices),
    },
    ids: sorted.map(post => post.id),
    facets,
    orders: {
      posted: [...order].sort((a, b) => posted(b).localeCompare(posted(a))),
      featured: [...order].sort((a, b) => Number(!!sorted[b].featured) - Number(!!sorted[a].featured)),
      name: [...order].sort((a, b) => sorted[a].title.toLowerCase().localeCompare(sorted[b].title.toLowerCase())),
    },
  };
}

/**
 * Match any selected value within one facet and all selected facets together.
 * Query values can select known records only. They never enter a database query.
 * @param {ReturnType<typeof buildPostFeed>} index
 * @param {URLSearchParams} params
 */
export function feedPage(index, params, path = '/posts/') {
  const section = index.sections[path];
  if (!section || params.size > 50) return null;
  const value = params.get('page') || '1';
  if (!/^[1-9]\d*$/.test(value)) return null;
  const page = Number(value);
  const sort = params.get('sort') ?? '';
  const filters = new URLSearchParams();
  let order = section.ids;
  if (Object.hasOwn(index.orders, sort)) {
    filters.set('sort', sort);
    const allowed = new Set(order);
    order = index.orders[sort].filter(i => allowed.has(i));
  }
  for (const key of Object.keys(section.counts)) {
    const options = index.facets[key];
    const selected = new Set(params.getAll(key).filter(Boolean));
    if (!selected.size) continue;
    const alternatives = new Set();
    for (const option of selected) {
      if (!Object.hasOwn(options, option)) continue;
      filters.append(key, option);
      for (const i of options[option]) alternatives.add(i);
    }
    order = order.filter(i => alternatives.has(i));
  }
  const total = order.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (page > pages) return null;
  const offset = (page - 1) * pageSize;
  const ids = order.slice(offset, offset + pageSize).map(i => index.ids[i]);
  const href = (number) => {
    const q = new URLSearchParams(filters);
    if (number > 1) q.set('page', String(number));
    return path + (q.size ? '?' + q : '');
  };
  return {
    ids, page, pages, offset, total, filters, href, path, counts: section.counts,
    canonical: filters.size || page === 1 ? path : href(page),
  };
}
