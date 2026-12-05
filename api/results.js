// GET /api/results?playerId=...
// Los resultados del grupo solo se entregan a quien ya terminó su partida.
import { sql, ensure, send, fail, validPlayer } from './_db.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return send(res, 405, { error: 'Método no permitido' });
  try {
    await ensure();
    const pid = validPlayer(req.query.playerId) ? req.query.playerId : '';
    const [{ players }] = await sql`SELECT count(*)::int AS players FROM games`;
    const me = pid ? await sql`SELECT p.alias, g.winner_id, g.rounds, g.updated_at
      FROM games g JOIN players p ON p.id = g.player_id WHERE g.player_id = ${pid}` : [];
    const alias = pid ? ((await sql`SELECT alias FROM players WHERE id = ${pid}`)[0]?.alias || '') : '';

    if (!me.length) return send(res, 200, { played: false, players, alias });

    // Cuántas personas eligieron cada serie como su favorita.
    const champions = await sql`SELECT s.id, s.name, s.platform, s.year, s.image_url AS image, count(g.player_id)::int AS votes
      FROM series s LEFT JOIN games g ON g.winner_id = s.id
      GROUP BY s.id HAVING s.active OR count(g.player_id) > 0
      ORDER BY votes DESC, s.name`;

    // Duelos ganados y perdidos por cada serie, sumando a todos los jugadores.
    const duelStats = await sql`SELECT s.id,
        coalesce(w.n, 0)::int AS wins, coalesce(l.n, 0)::int AS losses
      FROM series s
      LEFT JOIN (SELECT winner_id AS id, count(*) AS n FROM duels GROUP BY winner_id) w ON w.id = s.id
      LEFT JOIN (SELECT loser_id AS id, count(*) AS n FROM duels GROUP BY loser_id) l ON l.id = s.id`;

    const platforms = await sql`SELECT s.platform, count(*)::int AS votes
      FROM games g JOIN series s ON s.id = g.winner_id
      GROUP BY s.platform ORDER BY votes DESC, s.platform`;

    const picks = await sql`SELECT p.alias, s.name, s.platform, g.player_id = ${pid} AS me
      FROM games g JOIN players p ON p.id = g.player_id JOIN series s ON s.id = g.winner_id
      ORDER BY g.updated_at DESC LIMIT 100`;

    // El camino del jugador: con cuántos duelos ganados terminó cada serie que pasó por su partida.
    const path = await sql`SELECT round, winner_id, loser_id FROM duels WHERE player_id = ${pid} ORDER BY round`;

    send(res, 200, {
      played: true, players, alias,
      mine: { winner: me[0].winner_id, rounds: me[0].rounds, path },
      champions, duelStats, platforms,
      picks: picks.map(p => ({ alias: p.alias || 'Sin nombre', name: p.name, platform: p.platform, me: p.me })),
    });
  } catch (e) { fail(res, e); }
}
