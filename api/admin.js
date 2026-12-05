// POST /api/admin  (encabezado x-admin-password = variable ADMIN_PASSWORD de Vercel)
// Acciones: check, list, create, update, delete, up, meta, export, reset
import { sql, ensure, send, fail, body, cleanText } from './_db.js';
import { timingSafeEqual } from 'node:crypto';

function isAdmin(req) {
  const real = process.env.ADMIN_PASSWORD || '';
  const given = String(req.headers['x-admin-password'] || '');
  if (!real) return false;
  const a = Buffer.from(real), b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

function readQuestion(b) {
  const text = cleanText(b.text, 200);
  const options = (Array.isArray(b.options) ? b.options : []).map(o => cleanText(o, 120)).filter(Boolean);
  const correct = b.correct === null || b.correct === '' || b.correct === undefined ? null : Number(b.correct);
  if (!text) throw new Error('Escribe la pregunta.');
  if (options.length < 2 || options.length > 6) throw new Error('Escribe entre 2 y 6 alternativas.');
  if (correct !== null && !(Number.isInteger(correct) && correct >= 0 && correct < options.length)) throw new Error('La respuesta correcta no es válida.');
  return { text, options, correct };
}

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
        const rows = await sql`SELECT id, text, options, correct FROM questions ORDER BY position, id`;
        return send(res, 200, { questions: rows });
      }

      case 'create': {
        const q = readQuestion(b);
        await sql`INSERT INTO questions (text, options, correct, position)
          VALUES (${q.text}, ${JSON.stringify(q.options)}::jsonb, ${q.correct},
                  (SELECT coalesce(max(position), 0) + 1 FROM questions))`;
        return send(res, 200, { ok: true });
      }

      case 'update': {
        const q = readQuestion(b);
        await sql`UPDATE questions SET text = ${q.text}, options = ${JSON.stringify(q.options)}::jsonb,
          correct = ${q.correct} WHERE id = ${id}`;
        // Si se quitaron alternativas, se borran los votos que quedaron fuera de rango.
        await sql`DELETE FROM votes WHERE question_id = ${id} AND option >= ${q.options.length}`;
        return send(res, 200, { ok: true });
      }

      case 'delete':
        await sql`DELETE FROM questions WHERE id = ${id}`;
        return send(res, 200, { ok: true });

      case 'up': {
        const rows = await sql`SELECT id, position FROM questions ORDER BY position, id`;
        const i = rows.findIndex(r => r.id === id);
        if (i > 0) {
          // Renumera todo para que las posiciones queden limpias, intercambiando las dos.
          [rows[i - 1], rows[i]] = [rows[i], rows[i - 1]];
          for (let k = 0; k < rows.length; k++) await sql`UPDATE questions SET position = ${k + 1} WHERE id = ${rows[k].id}`;
        }
        return send(res, 200, { ok: true });
      }

      case 'meta': {
        const title = cleanText(b.title, 60), subtitle = cleanText(b.subtitle, 120);
        await sql`INSERT INTO settings (key, value) VALUES ('title', ${title})
          ON CONFLICT (key) DO UPDATE SET value = ${title}`;
        await sql`INSERT INTO settings (key, value) VALUES ('subtitle', ${subtitle})
          ON CONFLICT (key) DO UPDATE SET value = ${subtitle}`;
        return send(res, 200, { ok: true });
      }

      case 'export': {
        const rows = await sql`SELECT p.alias, q.text, q.options, q.correct, v.option, v.updated_at
          FROM votes v JOIN players p ON p.id = v.player_id JOIN questions q ON q.id = v.question_id
          ORDER BY q.position, p.alias`;
        const lines = [['persona', 'pregunta', 'alternativa', 'correcta', 'fecha'].map(csvCell).join(',')];
        for (const r of rows) {
          lines.push([
            r.alias || 'Sin nombre', r.text, r.options[r.option],
            r.correct === null ? '' : (r.option === r.correct ? 'sí' : 'no'),
            new Date(r.updated_at).toLocaleString('es-CL', { timeZone: 'America/Santiago' }),
          ].map(csvCell).join(','));
        }
        return send(res, 200, { csv: lines.join('\n'), count: rows.length });
      }

      case 'reset':
        await sql`DELETE FROM votes`;
        return send(res, 200, { ok: true });

      default:
        return send(res, 400, { error: 'Acción desconocida' });
    }
  } catch (e) {
    if (/^(Escribe|La respuesta)/.test(e.message)) return send(res, 400, { error: e.message });
    fail(res, e);
  }
}
