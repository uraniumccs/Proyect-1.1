// GET /api/questions → título del juego y preguntas (sin la respuesta correcta).
import { sql, ensure, send, fail } from './_db.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return send(res, 405, { error: 'Método no permitido' });
  try {
    await ensure();
    const rows = await sql`SELECT id, text, options FROM questions ORDER BY position, id`;
    const s = await sql`SELECT key, value FROM settings WHERE key IN ('title', 'subtitle')`;
    const meta = Object.fromEntries(s.map(r => [r.key, r.value]));
    send(res, 200, { title: meta.title || '', subtitle: meta.subtitle || '', questions: rows });
  } catch (e) { fail(res, e); }
}
