/* 城市与地铁 · 社区改版云存档服务（Cloudflare Worker + D1）
   无账号体系：客户端生成的同步码经 SHA-256 后作为 account_id，服务端不保存明文同步码。
   存档内容原样保存为原版信封文本，服务端不解析、不参与任何游戏计算。 */

const MAX_SAVE_BYTES = 8 * 1024 * 1024;
const MAX_SAVES = 50;
const MAX_ACCOUNT_BYTES = 100 * 1024 * 1024;
const SLOT_RE = /^[A-Za-z0-9._-]{1,120}$/;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, If-Match',
  'Access-Control-Max-Age': '86400',
};

function reply(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS },
  });
}
function fail(message, status = 400) { return reply({ error: message }, status); }

async function accountId(code) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code));
  return [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return fail('Not found', 404);
    if (!env.DB) return fail('D1 数据库未绑定：请把 [[d1_databases]] 的 binding 设为 DB（代码用 env.DB 访问）', 500);

    if (url.pathname === '/api/health' && request.method === 'GET') {
      return reply({ ok: true, service: 'city-and-metro-cloud-save', version: 1, d1: true });
    }

    const auth = request.headers.get('Authorization') || '';
    const code = auth.replace(/^Bearer\s+/i, '').trim();
    if (code.length < 20 || code.length > 200) return fail('同步码无效', 401);
    const account = await accountId(code);

    if (url.pathname === '/api/saves' && request.method === 'GET') {
      const { results } = await env.DB.prepare(
        'SELECT slot_id, name, game_id, map_id, mode, size_bytes, saved_at, version, updated_at FROM saves WHERE account_id = ? ORDER BY saved_at DESC LIMIT 200'
      ).bind(account).all();
      return reply({
        saves: results.map(r => ({
          slotId: r.slot_id, name: r.name, gameId: r.game_id, map: r.map_id, mode: r.mode,
          size: r.size_bytes, savedAt: r.saved_at, version: r.version, updatedAt: r.updated_at,
        })),
      });
    }

    const match = url.pathname.match(/^\/api\/saves\/([^/]+)$/);
    if (!match) return fail('Not found', 404);
    let slotId;
    try { slotId = decodeURIComponent(match[1]); } catch (e) { return fail('存档编号无效', 400); }
    if (!SLOT_RE.test(slotId)) return fail('存档编号无效', 400);

    if (request.method === 'GET') {
      const row = await env.DB.prepare(
        'SELECT slot_id, name, game_id, map_id, mode, size_bytes, saved_at, version, updated_at, body FROM saves WHERE account_id = ? AND slot_id = ?'
      ).bind(account, slotId).first();
      if (!row) return fail('云端没有该存档', 404);
      return reply({
        slotId: row.slot_id,
        meta: { name: row.name, gameId: row.game_id, map: row.map_id, mode: row.mode, savedAt: row.saved_at, size: row.size_bytes },
        text: row.body, version: row.version, updatedAt: row.updated_at,
      });
    }

    if (request.method === 'DELETE') {
      await env.DB.prepare('DELETE FROM saves WHERE account_id = ? AND slot_id = ?').bind(account, slotId).run();
      return reply({ ok: true, slotId });
    }

    if (request.method === 'PUT') {
      let payload;
      try { payload = await request.json(); } catch (e) { return fail('请求体不是合法 JSON', 400); }
      const text = typeof payload.text === 'string' ? payload.text : '';
      if (!text) return fail('存档内容为空', 400);
      if (text.length > MAX_SAVE_BYTES) return fail('单个存档超过 8 MB 上限', 413);
      try { JSON.parse(text); } catch (e) { return fail('存档信封格式错误', 400); }
      const meta = payload.meta && typeof payload.meta === 'object' ? payload.meta : {};
      const savedAt = Number(meta.savedAt) > 0 ? Math.floor(Number(meta.savedAt)) : Date.now();

      const existing = await env.DB.prepare('SELECT size_bytes, version FROM saves WHERE account_id = ? AND slot_id = ?').bind(account, slotId).first();
      const ifMatch = request.headers.get('If-Match');
      if (ifMatch && existing && String(existing.version) !== ifMatch) return fail('云端存档已被其他设备更新', 409);
      const totals = await env.DB.prepare('SELECT COUNT(*) AS n, COALESCE(SUM(size_bytes), 0) AS bytes FROM saves WHERE account_id = ?').bind(account).first();
      if (!existing && totals.n >= MAX_SAVES) return fail('云端存档数量已达上限', 409);
      if (totals.bytes - (existing ? existing.size_bytes : 0) + text.length > MAX_ACCOUNT_BYTES) return fail('云端容量已达上限', 413);

      const now = Date.now();
      await env.DB.prepare(`
        INSERT INTO saves (account_id, slot_id, name, game_id, map_id, mode, size_bytes, saved_at, version, updated_at, body)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
        ON CONFLICT(account_id, slot_id) DO UPDATE SET
          name = excluded.name, game_id = excluded.game_id, map_id = excluded.map_id, mode = excluded.mode,
          size_bytes = excluded.size_bytes, saved_at = excluded.saved_at, version = saves.version + 1,
          updated_at = excluded.updated_at, body = excluded.body
      `).bind(
        account, slotId, String(meta.name || '').slice(0, 200), String(meta.gameId || '').slice(0, 120),
        String(meta.map || 'gz').slice(0, 40), String(meta.mode || '').slice(0, 40),
        text.length, savedAt, now, text
      ).run();
      const row = await env.DB.prepare('SELECT version FROM saves WHERE account_id = ? AND slot_id = ?').bind(account, slotId).first();
      return reply({ ok: true, slotId, version: row.version, updatedAt: now });
    }

    return fail('Method not allowed', 405);
  },
};
