// GET /api/results?playerId=... → conteo de votos, ranking y los votos propios.
// La respuesta correcta solo se entrega para las preguntas que ese jugador ya respondió.
import { sql, ensure, send, fail, validPlayer } from './_db.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return send(res, 405, { error: 'Método no permitido' });
  try {
    await ensure();
    const pid = validPlayer(req.query.playerId) ? req.query.playerId : '';

    const counts = await sql`SELECT question_id, option, count(*)::int AS n
      FROM votes GROUP BY question_id, option`;
    const [{ players }] = await sql`SELECT count(DISTINCT player_id)::int AS players FROM votes`;
    const [{ graded }] = await sql`SELECT count(*)::int AS graded FROM questions WHERE correct IS NOT NULL`;

    let board = [];
    if (graded > 0) {
      const rows = await sql`SELECT p.id, p.alias,
          count(*) FILTER (WHERE v.option = q.correct)::int AS points
        FROM votes v
        JOIN players p ON p.id = v.player_id
        JOIN questions q ON q.id = v.question_id
        WHERE q.correct IS NOT NULL
        GROUP BY p.id, p.alias
        ORDER BY points DESC, min(v.updated_at) ASC
        LIMIT 20`;
      board = rows.map(r => ({ alias: r.alias || 'Sin nombre', points: r.points, me: r.id === pid }));
    }

    let mine = { alias: '', answers: {} }, correct = {};
    if (pid) {
      const p = await sql`SELECT alias FROM players WHERE id = ${pid}`;
      const mv = await sql`SELECT v.question_id, v.option, q.correct
        FROM votes v JOIN questions q ON q.id = v.question_id WHERE v.player_id = ${pid}`;
      mine.alias = p[0]?.alias || '';
      for (const r of mv) {
        mine.answers[r.question_id] = r.option;
        if (r.correct !== null) correct[r.question_id] = r.correct;
      }
    }

    const c = {};
    for (const r of counts) (c[r.question_id] ||= {})[r.option] = r.n;
    send(res, 200, { counts: c, players, graded, board, mine, correct });
  } catch (e) { fail(res, e); }
}
