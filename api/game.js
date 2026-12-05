// POST /api/game
//   { playerId, alias }                              → guarda o cambia el nombre
//   { playerId, alias, duels: [{ w, l }, ...] }      → guarda una partida terminada
// La serie campeona es la ganadora del último duelo. Si el jugador ya había jugado,
// su partida anterior se reemplaza.
import { sql, ensure, send, fail, body, validPlayer, cleanText, intArray } from './_db.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Método no permitido' });
  try {
    await ensure();
    const b = body(req);
    if (!validPlayer(b.playerId)) return send(res, 400, { error: 'Jugador no válido' });
    const alias = cleanText(b.alias, 30);

    await sql`INSERT INTO players (id, alias) VALUES (${b.playerId}, ${alias})
      ON CONFLICT (id) DO UPDATE SET alias = CASE WHEN ${alias}::text = '' THEN players.alias ELSE ${alias}::text END`;

    if (b.duels === undefined) return send(res, 200, { ok: true });

    const duels = Array.isArray(b.duels) ? b.duels.slice(0, 300) : [];
    const ws = duels.map(d => Number(d?.w)), ls = duels.map(d => Number(d?.l));
    if (!duels.length || [...ws, ...ls].some(n => !Number.isInteger(n)) || ws.some((w, i) => w === ls[i])) {
      return send(res, 400, { error: 'Partida no válida' });
    }
    const ids = [...new Set([...ws, ...ls])];
    const found = await sql`SELECT count(*)::int AS n FROM series WHERE id = ANY(${intArray(ids)}::int[])`;
    if (found[0].n !== ids.length) return send(res, 400, { error: 'Alguna serie ya no existe. Recarga la página y juega de nuevo.' });

    const winner = ws[ws.length - 1];
    await sql`DELETE FROM duels WHERE player_id = ${b.playerId}`;
    await sql`INSERT INTO duels (player_id, round, winner_id, loser_id)
      SELECT ${b.playerId}, t.r, t.w, t.l
      FROM unnest(${intArray(ws)}::int[], ${intArray(ls)}::int[]) WITH ORDINALITY AS t(w, l, r)`;
    await sql`INSERT INTO games (player_id, winner_id, rounds) VALUES (${b.playerId}, ${winner}, ${duels.length})
      ON CONFLICT (player_id) DO UPDATE SET winner_id = ${winner}, rounds = ${duels.length}, updated_at = now()`;
    send(res, 200, { ok: true, winner });
  } catch (e) { fail(res, e); }
}
