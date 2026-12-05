// Conexión a la base de datos y utilidades compartidas.
// Los archivos que empiezan con "_" no se publican como endpoints en Vercel.
import { neon } from '@neondatabase/serverless';

// Vercel puede crear la variable con un prefijo (por ejemplo STORAGE_DATABASE_URL), así que se acepta cualquiera.
function findUrl() {
  const env = process.env;
  if (env.DATABASE_URL) return env.DATABASE_URL;
  if (env.POSTGRES_URL) return env.POSTGRES_URL;
  const key = Object.keys(env).find(k => /(^|_)(DATABASE_URL|POSTGRES_URL)$/.test(k) && /^postgres(ql)?:\/\//.test(env[k] || ''));
  return key ? env[key] : '';
}
const url = findUrl();
export const sql = url ? neon(url) : null;

let ready = null;

// Crea las tablas la primera vez (y carga series de ejemplo si está vacía).
export function ensure() {
  if (!sql) {
    return Promise.reject(new Error('Falta DATABASE_URL: conecta una base de datos Neon al proyecto en Vercel y vuelve a publicar.'));
  }
  if (!ready) ready = init().catch(e => { ready = null; throw e; });
  return ready;
}

// Series de ejemplo: el anfitrión puede editarlas desde el panel.
const SAMPLE = [
  ['Los Soprano', 'HBO', 1999],
  ['The Wire', 'HBO', 2002],
  ['Game of Thrones', 'HBO', 2011],
  ['Succession', 'HBO', 2018],
  ['Chernobyl', 'HBO', 2019],
  ['The Last of Us', 'HBO', 2023],
  ['Stranger Things', 'Netflix', 2016],
  ['Dark', 'Netflix', 2017],
  ['El juego del calamar', 'Netflix', 2021],
  ['Breaking Bad', 'AMC', 2008],
  ['Yellowstone', 'Paramount', 2018],
  ['The Boys', 'Prime Video', 2019],
  ['The Mandalorian', 'Disney+', 2019],
  ['Shōgun', 'Disney+', 2024],
  ['Severance', 'Apple TV+', 2022],
  ['Ted Lasso', 'Apple TV+', 2020],
];

async function init() {
  await sql`CREATE TABLE IF NOT EXISTS series (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    platform TEXT NOT NULL DEFAULT '',
    year INT,
    active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`;
  // v3: imagen de cada serie (enlace https a un póster).
  await sql`ALTER TABLE series ADD COLUMN IF NOT EXISTS image_url TEXT`;
  await sql`CREATE TABLE IF NOT EXISTS players (
    id TEXT PRIMARY KEY,
    alias TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`;
  // Una partida terminada por jugador (si juega de nuevo, se reemplaza).
  await sql`CREATE TABLE IF NOT EXISTS games (
    player_id TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
    winner_id INT NOT NULL REFERENCES series(id) ON DELETE CASCADE,
    rounds INT NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`;
  // Cada elección: qué serie ganó y cuál perdió el duelo.
  await sql`CREATE TABLE IF NOT EXISTS duels (
    id SERIAL PRIMARY KEY,
    player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    round INT NOT NULL,
    winner_id INT NOT NULL REFERENCES series(id) ON DELETE CASCADE,
    loser_id INT NOT NULL REFERENCES series(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`;
  await sql`CREATE INDEX IF NOT EXISTS duels_player ON duels (player_id)`;
  await sql`CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`;

  const first = await sql`INSERT INTO settings (key, value) VALUES ('seeded_series', '1')
    ON CONFLICT (key) DO NOTHING RETURNING key`;
  if (first.length) {
    for (const [name, platform, year] of SAMPLE) {
      await sql`INSERT INTO series (name, platform, year) VALUES (${name}, ${platform}, ${year})`;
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
// Solo enlaces https sin caracteres que puedan romper el CSS o el HTML.
export const validImage = u => typeof u === 'string' && u.length <= 500 && /^https:\/\/[^\s"'()\\<>]+$/.test(u);
export const intArray = a => '{' + a.map(n => Number(n) | 0).join(',') + '}';

export async function getMeta() {
  const s = await sql`SELECT key, value FROM settings WHERE key IN ('title', 'subtitle')`;
  const m = Object.fromEntries(s.map(r => [r.key, r.value]));
  return { title: m.title || '', subtitle: m.subtitle || '' };
}
