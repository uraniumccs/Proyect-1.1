# Duelo de series

Juego web para elegir **la mejor serie hasta el momento** (HBO, Netflix, Paramount, Prime Video, Disney+, Apple TV+…).

Aparecen dos tarjetas. El jugador toca la serie que prefiere; la otra se descarta y entra la siguiente a competir contra la ganadora. La que queda al final es su serie número 1. Al terminar, ve los resultados de todo el grupo. Cada partida y cada duelo quedan guardados en una base de datos Postgres (Neon) conectada a Vercel.

## Qué hay en la carpeta

```
index.html        La página: Jugar, Resultados y Panel del anfitrión
api/_db.js        Conexión a la base de datos; crea las tablas y carga 16 series de ejemplo la primera vez
api/series.js     GET  /api/series   → series en competencia
api/game.js       POST /api/game     → guarda el nombre y la partida terminada (todos sus duelos)
api/results.js    GET  /api/results  → resultados del grupo (solo para quien ya terminó su partida)
api/admin.js      POST /api/admin    → agregar/editar/ocultar/borrar series, exportar CSV, borrar partidas
package.json      Dependencia: @neondatabase/serverless
```

No hay paso de compilación: Vercel publica `index.html` tal cual y convierte cada archivo de `api/` en una función.

## Publicar en Vercel

1. Entra a https://vercel.com con tu cuenta de GitHub.
2. **Add New → Project**, elige este repositorio y pulsa **Import**. En *Framework Preset* deja **Other**.
3. En **Environment Variables** agrega `ADMIN_PASSWORD` con una contraseña que solo tú sepas.
4. Pulsa **Deploy**.
5. En el proyecto, pestaña **Storage** → crea una base **Neon (Postgres)** y conéctala al proyecto. Vercel agrega sola la variable `DATABASE_URL`.
6. **Deployments** → menú (⋯) del último despliegue → **Redeploy**.

Desde ahí, cada vez que se sube una versión nueva a GitHub, Vercel actualiza la web sola.

## Cómo se juega

- El jugador escribe su nombre y pulsa **Comenzar**. Las series aparecen en orden aleatorio.
- Con N series hay N−1 duelos (16 series = 15 duelos). En el computador también se puede elegir con las flechas ← →.
- Si cierra la página a mitad de partida, al volver sigue donde quedó.
- Los **resultados** se desbloquean al terminar: la favorita del grupo, cuántas personas eligió cada serie, ranking por plataforma, duelos ganados y perdidos por serie, qué eligió cada persona y el camino propio duelo a duelo.
- Si alguien juega de nuevo, su partida anterior se reemplaza (cuenta una vez por persona).

## Panel del anfitrión (`/#admin`)

- Cambiar el título y subtítulo.
- Agregar series con su plataforma y año, editarlas, **ocultarlas** (salen de las próximas partidas pero conservan sus votos) o **borrarlas** (también borra las partidas donde aparecían).
- Descargar todos los duelos en CSV para Excel o Google Sheets.
- Borrar todas las partidas para empezar de nuevo.

Las 16 series iniciales son solo un punto de partida: cámbialas a gusto.

## Imágenes de las series (TMDB)

Cada serie puede tener un póster. Se guarda solo el **enlace** a la imagen; la imagen se muestra directo desde TMDB (themoviedb.org), que permite este uso con su API gratuita y pide mostrar su crédito (ya está en el pie de la página).

**Obtener la clave gratis (una vez):**
1. Crea una cuenta en https://www.themoviedb.org/signup y confirma tu correo.
2. Entra a https://www.themoviedb.org/settings/api y solicita una clave de API (uso personal / no comercial). Copia la **API Key** (o el **API Read Access Token**, sirve cualquiera de los dos).
3. En Vercel → tu proyecto → **Settings → Environment Variables**, agrega `TMDB_API_KEY` con esa clave y vuelve a publicar (**Deployments → ⋯ → Redeploy**).

**Usarla:**
- En el Panel del anfitrión, pulsa **Completar imágenes que faltan**: busca un póster para cada serie sin imagen (prefiere el del mismo año).
- Para cambiar uno: **Editar** → **Buscar póster en TMDB** → toca el correcto → **Guardar cambios**.
- También puedes pegar cualquier enlace de imagen que empiece con `https://`. Sin imagen, la tarjeta usa el color de la plataforma.

## Base de datos

Tablas: `series` (con `image_url`), `players` (nombres), `games` (la serie final de cada jugador), `duels` (cada elección: ganadora y descartada), `settings` (título). Para verlas: Vercel → **Storage** → tu base Neon → **Open in Neon** → editor SQL.

```sql
-- Favorita de cada jugador
SELECT p.alias, s.name, s.platform
FROM games g JOIN players p ON p.id = g.player_id JOIN series s ON s.id = g.winner_id;
```

## Limitaciones

- Cada navegador cuenta como un jugador; desde modo incógnito alguien podría jugar dos veces.
- Los resultados se actualizan cada 10 segundos mientras están abiertos.

## Probar en tu computador (opcional)

```bash
npm install -g vercel
npm install
vercel link
vercel env pull
vercel dev        # http://localhost:3000
```
