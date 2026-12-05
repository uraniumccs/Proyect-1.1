// GET /api/series → título del juego y series activas en competencia.
import { sql, ensure, send, fail, getMeta } from './_db.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return send(res, 405, { error: 'Método no permitido' });
  try {
    await ensure();
    const series = await sql`SELECT id, name, platform, year, image_url AS image FROM series WHERE active ORDER BY id`;
    send(res, 200, { ...(await getMeta()), series });
  } catch (e) { fail(res, e); }
}
