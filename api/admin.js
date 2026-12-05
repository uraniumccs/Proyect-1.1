// POST /api/admin  (encabezado x-admin-password = variable ADMIN_PASSWORD de Vercel)
// Acciones: check, list, create, update, toggle, delete, meta, export, reset,
//           tmdb (buscar pósters), autofill (completar imágenes que faltan)
import { sql, ensure, send, fail, body, cleanText, validImage } from './_db.js';
import { timingSafeEqual } from 'node:crypto';

function isAdmin(req) {
  // Se ignoran espacios al inicio o al final, que suelen colarse al copiar y pegar.
  const real = (process.env.ADMIN_PASSWORD || '').trim();
  // La página la envía codificada para que funcionen ñ, tildes y otros caracteres.
  let given = String(req.headers['x-admin-password'] || '');
  try { given = decodeURIComponent(given); } catch { /* se usa tal cual */ }
  given = given.trim();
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
  const image = cleanText(b.image, 500) || null;
  if (image && !validImage(image)) throw new UserError('La imagen debe ser un enlace que empiece con https://');
  return { name, platform, year, image };
}

class UserError extends Error {}

// Busca series en TMDB (themoviedb.org). Acepta la "API Key" corta o el "Read Access Token" largo.
async function tmdbSearch(query) {
  const key = (process.env.TMDB_API_KEY || '').trim();
  if (!key) throw new UserError('Falta la variable TMDB_API_KEY en Vercel. El README explica cómo obtenerla gratis.');
  const u = new URL('https://api.themoviedb.org/3/search/tv');
  u.searchParams.set('query', query);
  u.searchParams.set('language', 'es-ES');
  u.searchParams.set('include_adult', 'false');
  const headers = { accept: 'application/json' };
  if (key.length > 40) headers.Authorization = 'Bearer ' + key;
  else u.searchParams.set('api_key', key);
  const r = await fetch(u, { headers });
  if (r.status === 401) throw new UserError('La clave de TMDB no es válida. Revisa TMDB_API_KEY en Vercel.');
  if (!r.ok) throw new UserError('TMDB respondió con un error (' + r.status + '). Intenta de nuevo en un rato.');
  const d = await r.json();
  return (d.results || []).filter(x => x.poster_path).slice(0, 8).map(x => ({
    name: x.name || x.original_name || '',
    year: (x.first_air_date || '').slice(0, 4),
    image: 'https://image.tmdb.org/t/p/w500' + x.poster_path,
  }));
}
const csvCell = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Método no permitido' });
  if (!(process.env.ADMIN_PASSWORD || '').trim()) return send(res, 500, { error: 'Falta la variable ADMIN_PASSWORD en Vercel.' });
  if (!isAdmin(req)) return send(res, 401, { error: 'Contraseña incorrecta' });
  try {
    await ensure();
    const b = body(req);
    const id = Number(b.id);

    switch (b.action) {
      case 'check':
        return send(res, 200, { ok: true });

      case 'list': {
        const rows = await sql`SELECT s.id, s.name, s.platform, s.year, s.active, s.image_url AS image,
            (SELECT count(*)::int FROM games g WHERE g.winner_id = s.id) AS votes
          FROM series s ORDER BY s.platform, s.name`;
        const [{ players }] = await sql`SELECT count(*)::int AS players FROM games`;
        return send(res, 200, { series: rows, players });
      }

      case 'create': {
        const s = readSeries(b);
        await sql`INSERT INTO series (name, platform, year, image_url) VALUES (${s.name}, ${s.platform}, ${s.year}, ${s.image})`;
        return send(res, 200, { ok: true });
      }

      case 'update': {
        const s = readSeries(b);
        await sql`UPDATE series SET name = ${s.name}, platform = ${s.platform}, year = ${s.year}, image_url = ${s.image} WHERE id = ${id}`;
        return send(res, 200, { ok: true });
      }

      case 'tmdb': {
        const q = cleanText(b.query, 80);
        if (!q) throw new UserError('Escribe el nombre de la serie para buscar.');
        return send(res, 200, { results: await tmdbSearch(q) });
      }

      case 'autofill': {
        // Pone el primer póster encontrado (prefiriendo el del mismo año) a cada serie sin imagen.
        const missing = await sql`SELECT id, name, year FROM series WHERE image_url IS NULL OR image_url = '' ORDER BY id LIMIT 40`;
        let filled = 0; const notFound = [];
        for (const s of missing) {
          const found = await tmdbSearch(s.name);
          const pick = found.find(f => s.year && f.year === String(s.year)) || found[0];
          if (pick) { await sql`UPDATE series SET image_url = ${pick.image} WHERE id = ${s.id}`; filled++; }
          else notFound.push(s.name);
        }
        return send(res, 200, { filled, notFound });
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
