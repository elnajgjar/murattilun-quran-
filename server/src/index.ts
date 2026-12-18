export interface Env {
  DB: D1Database;
  FILES: R2Bucket;
  PUBLISHING_ENABLED?: string;
  ADMIN_TOKEN?: string;
}

const QDC = 'https://api.quran.com/api/v4';
const MAX_STYLE = 2 * 1024 * 1024;
const MAX_PREVIEW = 1536 * 1024;

const CORS: Record<string, string> = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,PUT,OPTIONS',
  'access-control-allow-headers': 'content-type,x-qc-device-id,authorization'
};

function json(data: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...CORS, ...extra }
  });
}
const fail = (status: number, error: string) => json({ error }, status);

function orientationOf(w: number, h: number): 'landscape' | 'portrait' | 'square' {
  return w === h ? 'square' : w > h ? 'landscape' : 'portrait';
}
const clean = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);
const int = (v: string | null, d: number, min: number, max: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(Math.max(Math.trunc(n), min), max) : d;
};

type Row = {
  id: string; name: string; author_name: string; description: string; width: number; height: number;
  orientation: string; download_count: number; like_count: number; created_at: string; updated_at: string;
};

async function present(env: Env, origin: string, rows: Row[]) {
  if (!rows.length) return [];
  const marks = rows.map(() => '?').join(',');
  const tagRows = await env.DB.prepare(`SELECT preset_id, tag FROM preset_tags WHERE preset_id IN (${marks})`)
    .bind(...rows.map((r) => r.id)).all<{ preset_id: string; tag: string }>();
  const tags = new Map<string, string[]>();
  for (const t of tagRows.results) tags.set(t.preset_id, [...(tags.get(t.preset_id) ?? []), t.tag]);
  return rows.map((r) => ({
    id: r.id, name: r.name, authorName: r.author_name, description: r.description,
    tags: tags.get(r.id) ?? [], resolution: { width: r.width, height: r.height },
    orientation: r.orientation, previewUrl: `${origin}/presets/${r.id}/preview`,
    downloadCount: r.download_count, likeCount: r.like_count, createdAt: r.created_at, updatedAt: r.updated_at
  }));
}

async function listPresets(env: Env, url: URL) {
  const q = url.searchParams;
  const where: string[] = []; const args: unknown[] = [];
  const search = clean(q.get('search'), 80);
  if (search) { where.push('(name LIKE ? OR author_name LIKE ? OR description LIKE ?)'); const s = `%${search}%`; args.push(s, s, s); }
  const tag = clean(q.get('tag'), 40).toLowerCase();
  if (tag) { where.push('id IN (SELECT preset_id FROM preset_tags WHERE tag = ?)'); args.push(tag); }
  const o = q.get('orientation');
  if (o === 'landscape' || o === 'portrait' || o === 'square') { where.push('orientation = ?'); args.push(o); }
  const order = { most_downloaded: 'download_count DESC, created_at DESC', most_liked: 'like_count DESC, created_at DESC' }[q.get('sort') ?? ''] ?? 'created_at DESC';
  const sql = `SELECT * FROM presets ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${order} LIMIT ? OFFSET ?`;
  const rows = await env.DB.prepare(sql).bind(...args, int(q.get('limit'), 100, 1, 200), int(q.get('offset'), 0, 0, 100000)).all<Row>();
  return { presets: await present(env, url.origin, rows.results) };
}

async function publish(env: Env, req: Request, origin: string) {
  if (env.PUBLISHING_ENABLED === 'false') return fail(403, 'Publishing is disabled.');
  const form = await req.formData();
  const name = clean(form.get('name'), 80), author = clean(form.get('authorName'), 60);
  if (!name || !author) return fail(400, 'Name and author are required.');
  let res: { width: number; height: number }; let tags: string[] = [];
  try {
    res = JSON.parse(String(form.get('resolution')));
    tags = JSON.parse(String(form.get('tags') ?? '[]'));
  } catch { return fail(400, 'Invalid resolution or tags.'); }
  if (!Number.isInteger(res?.width) || !Number.isInteger(res?.height) || res.width < 1 || res.height < 1 || res.width > 10000 || res.height > 10000)
    return fail(400, 'Invalid resolution.');
  const style = form.get('style'), preview = form.get('preview');
  if (!(style instanceof File) || !(preview instanceof File)) return fail(400, 'Style and preview files are required.');
  if (style.size > MAX_STYLE || preview.size > MAX_PREVIEW) return fail(413, 'File too large.');
  const styleText = await style.text();
  try { JSON.parse(styleText); } catch { return fail(400, 'Style is not valid JSON.'); }

  const id = crypto.randomUUID(); const now = new Date().toISOString();
  await env.FILES.put(`presets/${id}/style.json`, styleText, { httpMetadata: { contentType: 'application/json' } });
  await env.FILES.put(`presets/${id}/preview.jpg`, await preview.arrayBuffer(), { httpMetadata: { contentType: 'image/jpeg' } });
  const desc = clean(form.get('description'), 500);
  const stmts = [env.DB.prepare('INSERT INTO presets (id,name,author_name,description,width,height,orientation,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)')
    .bind(id, name, author, desc, res.width, res.height, orientationOf(res.width, res.height), now, now)];
  for (const t of [...new Set((Array.isArray(tags) ? tags : []).map((t) => clean(t, 30).toLowerCase()).filter(Boolean))].slice(0, 10))
    stmts.push(env.DB.prepare('INSERT INTO preset_tags (preset_id, tag) VALUES (?,?)').bind(id, t));
  await env.DB.batch(stmts);
  const row = await env.DB.prepare('SELECT * FROM presets WHERE id = ?').bind(id).first<Row>();
  return json((await present(env, origin, [row!]))[0], 201);
}

async function like(env: Env, id: string, device: string | null) {
  device = clean(device, 100);
  if (!device) return fail(400, 'Missing device id.');
  if (!(await env.DB.prepare('SELECT 1 FROM presets WHERE id = ?').bind(id).first())) return fail(404, 'Not found.');
  const had = await env.DB.prepare('SELECT 1 FROM preset_likes WHERE preset_id = ? AND device_id = ?').bind(id, device).first();
  await env.DB.batch(had
    ? [env.DB.prepare('DELETE FROM preset_likes WHERE preset_id = ? AND device_id = ?').bind(id, device)]
    : [env.DB.prepare('INSERT INTO preset_likes (preset_id, device_id) VALUES (?,?)').bind(id, device)]);
  await env.DB.prepare('UPDATE presets SET like_count = (SELECT COUNT(*) FROM preset_likes WHERE preset_id = ?1) WHERE id = ?1').bind(id).run();
  const r = await env.DB.prepare('SELECT like_count FROM presets WHERE id = ?').bind(id).first<{ like_count: number }>();
  return json({ likeCount: r?.like_count ?? 0, liked: !had });
}

const EMPTY_HOME = { enabled: false, title: '', description: '', playStoreUrl: null, qrCodeUrl: null, imageUrls: [], fingerprint: '', updatedAt: '' };

async function homepage(env: Env, req: Request) {
  if (req.method === 'PUT') {
    if (!env.ADMIN_TOKEN || req.headers.get('authorization') !== `Bearer ${env.ADMIN_TOKEN}`) return fail(401, 'Unauthorized.');
    const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const msg = {
      enabled: Boolean(b.enabled), title: clean(b.title, 120), description: clean(b.description, 1000),
      playStoreUrl: null, qrCodeUrl: null,
      imageUrls: Array.isArray(b.imageUrls) ? b.imageUrls.map((u) => clean(u, 500)).filter(Boolean).slice(0, 5) : [],
      updatedAt: new Date().toISOString(), fingerprint: ''
    };
    msg.fingerprint = `${msg.updatedAt}:${msg.title.length}`;
    await env.DB.prepare('INSERT INTO kv (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind('homepage', JSON.stringify(msg)).run();
    return json(msg);
  }
  const row = await env.DB.prepare('SELECT value FROM kv WHERE key = ?').bind('homepage').first<{ value: string }>();
  return json(row ? JSON.parse(row.value) : EMPTY_HOME, 200, { 'cache-control': 'public, max-age=60' });
}

// Public Quran.com content API, cached at the edge. No secrets needed.
async function proxy(path: string, params: Record<string, string>, ttl: number): Promise<Response> {
  const u = new URL(QDC + path);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  const r = await fetch(u, { headers: { accept: 'application/json' }, cf: { cacheTtl: ttl, cacheEverything: true } } as RequestInit);
  if (!r.ok) return fail(r.status === 404 ? 404 : 502, 'Upstream error.');
  return new Response(r.body, { status: 200, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': `public, max-age=${ttl}`, ...CORS } });
}
const digits = (v: string | null) => (v && /^\d{1,4}$/.test(v) ? v : null);

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const url = new URL(req.url); const p = url.pathname.replace(/\/+$/, '') || '/';
    try {
      if (p === '/') return json({ name: 'Murattilun Quran server', ok: true });
      if (p === '/presets' && req.method === 'GET') return json(await listPresets(env, url));
      if (p === '/presets' && req.method === 'POST') return await publish(env, req, url.origin);
      if (p === '/tags/popular') {
        const r = await env.DB.prepare('SELECT tag AS name, COUNT(*) AS count FROM preset_tags GROUP BY tag ORDER BY count DESC, tag LIMIT ?').bind(int(url.searchParams.get('limit'), 24, 1, 100)).all();
        return json({ tags: r.results });
      }
      const m = p.match(/^\/presets\/([0-9a-f-]{36})\/(style|preview|like)$/);
      if (m) {
        const [, id, what] = m;
        if (what === 'like' && req.method === 'POST') return await like(env, id, req.headers.get('x-qc-device-id'));
        if (what === 'style' && req.method === 'GET') {
          const o = await env.FILES.get(`presets/${id}/style.json`);
          if (!o) return fail(404, 'Not found.');
          await env.DB.prepare('UPDATE presets SET download_count = download_count + 1 WHERE id = ?').bind(id).run();
          return new Response(o.body, { headers: { 'content-type': 'application/json; charset=utf-8', ...CORS } });
        }
        if (what === 'preview' && req.method === 'GET') {
          const o = await env.FILES.get(`presets/${id}/preview.jpg`);
          if (!o) return fail(404, 'Not found.');
          return new Response(o.body, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=86400', ...CORS } });
        }
      }
      if (p === '/homepage-message') return await homepage(env, req);
      if (p === '/api/quran/content/recitations') return await proxy('/resources/recitations', { language: 'en' }, 86400);
      if (p === '/api/quran/content/chapter-translations') {
        const ch = digits(url.searchParams.get('chapterId')), tr = digits(url.searchParams.get('translationId'));
        if (!ch || !tr) return fail(400, 'chapterId and translationId are required.');
        return await proxy(`/quran/translations/${tr}`, { chapter_number: ch }, 86400);
      }
      if (p === '/api/quran/content/chapter-audio') {
        const ch = digits(url.searchParams.get('chapterId')), rec = digits(url.searchParams.get('recitationId'));
        if (!ch || !rec) return fail(400, 'chapterId and recitationId are required.');
        return await proxy(`/chapter_recitations/${rec}/${ch}`, url.searchParams.get('segments') === 'true' ? { segments: 'true' } : {}, 86400);
      }
      return fail(404, 'Not found.');
    } catch (e) {
      console.error(e);
      return fail(500, 'Server error.');
    }
  }
};
