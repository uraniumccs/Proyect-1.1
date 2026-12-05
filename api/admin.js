// POST /api/admin  (encabezado x-admin-password = variable ADMIN_PASSWORD de Vercel)
// Acciones: check, list, create, update, toggle, delete, meta, export, reset
import { sql, ensure, send, fail, body, cleanText } from './_db.js';
import { timingSafeEqual } from 'node:crypto';

function isAdmin(req) {
  const real = process.env.ADMIN_PASSWORD || '';
  const given = String(req.headers['x-admin-password'] || '');
  if (!real) return false;
  const a = Buffer.from(real), b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

function readSeries(b) {
  const name = cleanText(b.name, 80);
  const platform = cleanText(b.platform, 40);
  const year = b.year === '' || b.year === null || b.year === undefined ? null : Number(b.year);
  if (!name) throw new UserError('Escribe el nombre de la serie.');
  if (year !== null && !(Number.isInteger(year) && year >= 1940 && year <= 2100)) throw new UserError('El año no es válido.');
  return { name, platform, year };
}

class UserError extends Error {}
const csvCell = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Método no permitido' });
  if (!process.env.ADMIN_PASSWORD) return send(res, 500, { error: 'Falta la variable ADMIN_PASSWORD en Vercel.' });
  if (!isAdmin(req)) return send(res, 401, { error: 'Contraseña incorrecta' });
  try {
    await ensure();
    const b = body(req);
    const id = Number(b.id);

    switch (b.action) {
      case 'check':
        return send(res, 200, { ok: true });

      case 'list': {
        const rows = await sql`SELECT s.id, s.name, s.platform, s.year, s.active,
            (SELECT count(*)::int FROM games g WHERE g.winner_id = s.id) AS votes
          FROM series s ORDER BY s.platform, s.name`;
        const [{ players }] = await sql`SELECT count(*)::int AS players FROM games`;
        return send(res, 200, { series: rows, players });
      }

      case 'create': {
        const s = readSeries(b);
        await sql`INSERT INTO series (name, platform, year) VALUES (${s.name}, ${s.platform}, ${s.year})`;
        return send(res, 200, { ok: true });
      }

      case 'update': {
        const s = readSeries(b);
        await sql`UPDATE series SET name = ${s.name}, platform = ${s.platform}, year = ${s.year} WHERE id = ${id}`;
        return send(res, 200, { ok: true });
      }

      case 'toggle':
        await sql`UPDATE series SET active = NOT active WHERE id = ${id}`;
        return send(res, 200, { ok: true });

      case 'delete':
        // Borra también las partidas y duelos donde aparecía esa serie.
        await sql`DELETE FROM series WHERE id = ${id}`;
        return send(res, 200, { ok: true });

      case 'meta': {
        const title = cleanText(b.title, 60), subtitle = cleanText(b.subtitle, 120);
        await sql`INSERT INTO settings (key, value) VALUES ('title', ${title})
          ON CONFLICT (key) DO UPDATE SET value = ${title}`;
        await sql`INSERT INTO settings (key, value) VALUES ('subtitle', ${subtitle})
          ON CONFLICT (key) DO UPDATE SET value = ${subtitle}`;
        return send(res, 200, { ok: true });
      }

      case 'export': {
        const rows = await sql`SELECT p.alias, d.round, w.name AS winner, w.platform AS wp, l.name AS loser, l.platform AS lp,
            c.name AS champion, d.created_at
          FROM duels d
          JOIN players p ON p.id = d.player_id
          JOIN series w ON w.id = d.winner_id
          JOIN series l ON l.id = d.loser_id
          LEFT JOIN games g ON g.player_id = d.player_id
          LEFT JOIN series c ON c.id = g.winner_id
          ORDER BY p.alias, d.player_id, d.round`;
        const lines = [['persona', 'duelo', 'eligió', 'plataforma', 'descartó', 'plataforma descartada', 'favorita final', 'fecha'].map(csvCell).join(',')];
        for (const r of rows) {
          lines.push([r.alias || 'Sin nombre', r.round, r.winner, r.wp, r.loser, r.lp, r.champion || '',
            new Date(r.created_at).toLocaleString('es-CL', { timeZone: 'America/Santiago' })].map(csvCell).join(','));
        }
        return send(res, 200, { csv: lines.join('\n'), count: rows.length });
      }

      case 'reset':
        await sql`DELETE FROM duels`;
        await sql`DELETE FROM games`;
        return send(res, 200, { ok: true });

      default:
        return send(res, 400, { error: 'Acción desconocida' });
    }
  } catch (e) {
    if (e instanceof UserError) return send(res, 400, { error: e.message });
    fail(res, e);
  }
}
