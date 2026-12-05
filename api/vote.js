// POST /api/vote
//   { playerId, alias }                         → guarda o cambia el nombre del jugador
//   { playerId, alias, questionId, option }     → guarda o cambia su voto en una pregunta
import { sql, ensure, send, fail, body, validPlayer, cleanText } from './_db.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Método no permitido' });
  try {
    await ensure();
    const b = body(req);
    if (!validPlayer(b.playerId)) return send(res, 400, { error: 'Jugador no válido' });
    const alias = cleanText(b.alias, 30);

    await sql`INSERT INTO players (id, alias) VALUES (${b.playerId}, ${alias})
      ON CONFLICT (id) DO UPDATE SET alias = CASE WHEN ${alias}::text = '' THEN players.alias ELSE ${alias}::text END`;

    if (b.questionId === undefined) return send(res, 200, { ok: true });

    const qid = Number(b.questionId), opt = Number(b.option);
    if (!Number.isInteger(qid) || !Number.isInteger(opt)) return send(res, 400, { error: 'Voto no válido' });
    const q = await sql`SELECT options, correct FROM questions WHERE id = ${qid}`;
    if (!q.length) return send(res, 404, { error: 'La pregunta ya no existe' });
    if (opt < 0 || opt >= q[0].options.length) return send(res, 400, { error: 'Alternativa no válida' });

    await sql`INSERT INTO votes (player_id, question_id, option) VALUES (${b.playerId}, ${qid}, ${opt})
      ON CONFLICT (player_id, question_id) DO UPDATE SET option = ${opt}, updated_at = now()`;
    send(res, 200, { ok: true, correct: q[0].correct });
  } catch (e) { fail(res, e); }
}
