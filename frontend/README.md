# Frontend (React + Vite)

Clon de Pinterest que consume la API FastAPI del proyecto. Usuario demo fijo: `allyboo24` (`17381285970317537`).

## Ejecutar

Con Docker (recomendado):

```bash
docker compose up -d --build -V frontend   # -V renueva el volumen anónimo de node_modules
```

Abrir http://localhost:3000. El navegador sólo llama a `/api/...`; Vite lo reenvía a `VITE_PROXY_TARGET`
(por defecto `http://backend:8000`) quitando el prefijo `/api`, así que no hace falta CORS en el backend.

En el host (sin Docker para el frontend):

```bash
cd frontend
npm install
VITE_PROXY_TARGET=http://localhost:8001 npm run dev     # PowerShell: $env:VITE_PROXY_TARGET="http://localhost:8001"; npm run dev
npm run build
```

## Estructura

- `src/api/client.js`: todas las llamadas a la API (una función por endpoint).
- `src/lib/normalize.js`: normaliza pines de Mongo (`url`), Dgraph (`image_url`) y Cassandra (`image_video_url` / `attached_files[0]`).
- `src/components/`: grid masonry, tarjeta de pin, modal de detalle, estados (skeleton / vacío / error / no disponible).
- `src/pages/`: Para ti, Explorar, Descubrir, Tableros (+ detalle), Perfil, Crear, Estado.

Los endpoints que el backend aún no expone (FastAPI responde 404 `Not Found`) se muestran como “no disponible”.
La página **Estado** compara la especificación con `/openapi.json` y lista los que faltan.
