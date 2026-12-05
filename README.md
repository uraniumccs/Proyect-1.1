# Trivia entre amigos

Juego web de trivia y votación. Tus amigos entran al enlace, eligen una alternativa en cada pregunta y ven los resultados en vivo. Todas las respuestas quedan guardadas en una base de datos Postgres (Neon) conectada a Vercel.

## Qué hay en la carpeta

```
index.html          La página del juego (Jugar, Resultados y Panel del anfitrión)
api/_db.js          Conexión a la base de datos; crea las tablas solas la primera vez
api/questions.js    GET  /api/questions  → preguntas del juego
api/vote.js         POST /api/vote       → guarda el nombre y los votos
api/results.js      GET  /api/results    → conteos, ranking y tus votos
api/admin.js        POST /api/admin      → crear/editar/borrar preguntas, exportar CSV, borrar votos
package.json        Dependencia: @neondatabase/serverless
```

No hay paso de compilación: Vercel publica `index.html` tal cual y convierte cada archivo de `api/` en una función.

## Publicar en Vercel (unos 10 minutos)

### 1. Sube el código a GitHub
1. Crea una cuenta en https://github.com si no tienes.
2. Crea un repositorio nuevo, por ejemplo `trivia-amigos`.
3. En el repositorio, usa **Add file → Upload files** y arrastra el contenido de esta carpeta (el `index.html`, la carpeta `api` y el `package.json`). Confirma con **Commit changes**.

### 2. Crea el proyecto en Vercel
1. Entra a https://vercel.com e inicia sesión con tu cuenta de GitHub.
2. **Add New → Project**, elige el repositorio `trivia-amigos` y pulsa **Import**.
3. En *Framework Preset* deja **Other**. No cambies nada más.
4. Abre **Environment Variables** y agrega:
   - Nombre: `ADMIN_PASSWORD`
   - Valor: una contraseña que solo tú sepas (la usarás para editar las preguntas).
5. Pulsa **Deploy**. La página va a abrir, pero dirá que falta la base de datos: es normal.

### 3. Conecta la base de datos
1. En tu proyecto de Vercel, ve a la pestaña **Storage**.
2. Elige **Create Database → Neon (Postgres)** y sigue los pasos (el plan gratuito sirve).
3. Conéctala al proyecto con todos los entornos marcados. Vercel agrega sola la variable `DATABASE_URL`.
4. Ve a **Deployments**, abre el menú (⋯) del último despliegue y elige **Redeploy**, para que tome la nueva variable.

### 4. Prueba
- Abre tu enlace (algo como `https://trivia-amigos.vercel.app`). La primera visita crea las tablas y carga 4 preguntas de ejemplo.
- Baja hasta **Panel del anfitrión**, entra con tu `ADMIN_PASSWORD` y reemplaza las preguntas por las tuyas.
- Comparte el enlace con tus amigos. Listo.

## Cómo se usa

- **Jugadores:** escriben su nombre, tocan una alternativa y ven los porcentajes. Pueden cambiar su voto. Cada navegador cuenta como un jugador (se identifica con un código anónimo guardado en el navegador).
- **Respuesta correcta:** si marcas una alternativa como correcta, la pregunta suma puntos al ranking. Si no marcas ninguna, es solo una votación. La respuesta correcta no viaja al navegador hasta que la persona vota.
- **Panel del anfitrión** (`/#admin`): editar el título, agregar/editar/reordenar/borrar preguntas, descargar todos los votos en CSV (se abre en Excel o Google Sheets) y borrar los votos para jugar de nuevo.

## Ver los datos directamente

En Vercel → **Storage** → tu base Neon → **Open in Neon**, puedes ver las tablas en el editor SQL:

```sql
SELECT p.alias, q.text, v.option, v.updated_at
FROM votes v
JOIN players p ON p.id = v.player_id
JOIN questions q ON q.id = v.question_id
ORDER BY v.updated_at DESC;
```

Tablas: `questions` (preguntas), `players` (nombres), `votes` (un voto por jugador y pregunta), `settings` (título y subtítulo).

## Limitaciones a tener en cuenta

- Alguien podría votar dos veces abriendo el enlace en otro navegador o en modo incógnito. Para un juego entre amigos suele bastar; si necesitas impedirlo de verdad, hay que agregar inicio de sesión.
- Los resultados se actualizan cada 5 segundos (no es instantáneo).

## Probar en tu computador (opcional)

```bash
npm install -g vercel
npm install
vercel link        # conecta la carpeta con tu proyecto
vercel env pull    # baja DATABASE_URL y ADMIN_PASSWORD a .env.local
vercel dev         # abre http://localhost:3000
```
