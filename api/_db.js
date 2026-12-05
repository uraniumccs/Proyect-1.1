// Conexión a la base de datos y utilidades compartidas.
// Los archivos que empiezan con "_" no se publican como endpoints en Vercel.
import { neon } from '@neondatabase/serverless';

const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
export const sql = url ? neon(url) : null;

let ready = null;

// Crea las tablas la primera vez (y agrega preguntas de ejemplo si está vacía).
export function ensure() {
  if (!sql) {
    return Promise.reject(new Error('Falta DATABASE_URL: conecta una base de datos Neon al proyecto en Vercel y vuelve a publicar.'));
  }
  if (!ready) ready = init().catch(e => { ready = null; throw e; });
  return ready;
}

async function init() {
  await sql`CREATE TABLE IF NOT EXISTS questions (
    id SERIAL PRIMARY KEY,
    text TEXT NOT NULL,
    options JSONB NOT NULL,
    correct INT,
    position INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`;
  await sql`CREATE TABLE IF NOT EXISTS players (
    id TEXT PRIMARY KEY,
    alias TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`;
  await sql`CREATE TABLE IF NOT EXISTS votes (
    player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    question_id INT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    option INT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (player_id, question_id)
  )`;
  await sql`CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`;

  // Solo la primera vez: preguntas de ejemplo para que el juego no parta vacío.
  const first = await sql`INSERT INTO settings (key, value) VALUES ('seeded', '1')
    ON CONFLICT (key) DO NOTHING RETURNING key`;
  if (first.length) {
    const samples = [
      ['¿Cuál es el río más largo de Chile?', ['Biobío', 'Loa', 'Maule', 'Baker'], 1],
      ['¿Cuántos planetas tiene el sistema solar?', ['7', '8', '9', '10'], 1],
      ['¿En qué año llegó el ser humano a la Luna?', ['1965', '1969', '1972', '1975'], 1],
      ['¿Qué comida elegimos para la próxima junta?', ['Completos', 'Pizza', 'Sushi', 'Asado'], null],
    ];
    let pos = 1;
    for (const [text, options, correct] of samples) {
      await sql`INSERT INTO questions (text, options, correct, position)
        VALUES (${text}, ${JSON.stringify(options)}::jsonb, ${correct}, ${pos++})`;
    }
  }
}

export function send(res, status, data) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(status).json(data);
}

export function fail(res, e) {
  console.error(e);
  send(res, 500, { error: e?.message || 'Error del servidor' });
}

export function body(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  try { return JSON.parse(req.body || '{}'); } catch { return {}; }
}

export const validPlayer = id => typeof id === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(id);
export const cleanText = (s, max) => String(s ?? '').trim().slice(0, max);
