# Proyecto BDNR - Pinterest Clone

## Miembros
- Hania Fernanda Chavez Camberos
- Luis Oswaldo Belran Aranda
- Oscar Alejandro Penilla Skakievich

## Descripción del proyecto
Este proyecto es un clon de Pinterest que permite a los usuarios subir imágenes, crear tableros y explorar contenido visual. Los usuarios pueden registrarse, iniciar sesión, subir imágenes, crear tableros, seguir a otros usuarios y explorar imágenes subidas por la comunidad.

El objetivo es aplicar una arquitectura poliédrica (*polyglot persistence*), usando la base de datos adecuada para cada tipo de dato y consulta: **Cassandra** para el flujo de eventos, **MongoDB** para los documentos de imágenes/tableros/comentarios y **Dgraph** para el grafo social y de recomendaciones. El backend es una **API REST con FastAPI** y el frontend está hecho con **React + Vite**.

---

## Arquitectura del proyecto

### Componentes

| Componente | Tecnología | Rol |
| --- | --- | --- |
| Backend | Python + FastAPI | Expone los endpoints REST, valida datos y consulta cada base de datos. |
| Frontend | React + Vite | Interfaz de usuario (muro, explorar, perfil, tableros, subida de pines). |
| Cassandra | Apache Cassandra | Eventos e interacciones (vistas, clics, likes, guardados, búsquedas, actividad). Se modela por *access pattern*, con tablas desnormalizadas y orden por fecha. |
| MongoDB | MongoDB 8.0.4 | Documentos de pines, tableros y comentarios: títulos, descripciones, URLs, tags, contadores y fechas. |
| Dgraph | Dgraph + Ratel | Grafo de usuarios, tags, pines y tableros, con relaciones `FOLLOWS`, `LIKES`, `BELONGS`, etc., para recomendaciones y consultas de varios saltos. |
| R2 | Cloudflare R2 | Almacenamiento de archivos de imagen; en la base de datos solo se guarda la URL. |

### Flujo general
1. El frontend consume la API bajo el prefijo `/api`, que Vite redirige al backend.
2. El backend recibe JSON (o `multipart/form-data` para imágenes) y decide qué base consultar.
3. Muchas respuestas combinan más de una base: por ejemplo, IDs de Cassandra o Dgraph se resuelven contra MongoDB para obtener la URL y los metadatos del pin.
4. Las imágenes se suben a R2 y en Mongo se guarda la URL resultante.

### Puertos (docker-compose)

| Servicio | URL / puerto en el host |
| --- | --- |
| Frontend | http://localhost:3000 |
| Backend (Swagger) | http://localhost:8001/docs |
| Ratel (UI de Dgraph) | http://localhost:8000 |
| Cassandra | `localhost:9042` |
| MongoDB | `localhost:27017` |
| Dgraph HTTP / gRPC | `localhost:8080` / `localhost:9080` |
| Dgraph Zero | `localhost:5080` |

---

## Organización del proyecto

```text
Proyecto/
├── docker-compose.yml        # Servicios: Cassandra, MongoDB, Dgraph, Ratel, backend y frontend
├── README.md                 # Este documento
├── architecture.html         # Diagramas de arquitectura
├── backend/
│   ├── Dockerfile
│   ├── requirements.txt      # Dependencias de Python
│   └── app/
│       ├── main.py           # App FastAPI, healthcheck e inclusión de routers
│       ├── api/              # Routers por base de datos
│       │   ├── cassandra_router.py
│       │   ├── mongodb_router.py
│       │   ├── dgraph_router.py
│       │   └── r2_router.py
│       ├── lib/              # Conexiones y configuración
│       │   ├── con_cass.py   # Cliente Cassandra
│       │   ├── con_mdb.py    # Cliente MongoDB
│       │   ├── con_dgh.py    # Cliente Dgraph
│       │   ├── con_r2.py     # Cliente S3/R2
│       │   └── config.py     # Variables de entorno
│       ├── models/           # Modelos Pydantic y schema de Dgraph
│       ├── populate/         # Esquemas y scripts de carga de datos de prueba
│       │   ├── cassandra_schema.py
│       │   ├── populateCass.py
│       │   ├── mongo_populate.py
│       │   ├── populate_dgraph.py
│       │   ├── populate.py   # Orquestador de las tres bases
│       │   └── data/         # Pinterest-posts.csv y Pinterest-profiles.csv
│       ├── utils/            # Helpers de Dgraph
│       └── logger/
├── frontend/
│   ├── Dockerfile
│   ├── package.json
│   ├── vite.config.js        # Proxy /api -> backend
│   └── src/
│       ├── api/              # Cliente HTTP
│       ├── components/       # Componentes reutilizables
│       ├── pages/            # Home, Explore, Discover, Profile, Boards, Upload, Admin
│       ├── lib/              # Normalización de datos y hooks
│       └── main.jsx / App.jsx
└── skills-lock.json
```

---

## Bases de datos: creación y configuración

### Cassandra
- **Schema:** `backend/app/populate/cassandra_schema.py`.
  - `KEYSPACE = "pinterest"`.
  - `SCHEMA_STATEMENTS` contiene los `CREATE TABLE IF NOT EXISTS` de todas las tablas.
  - `apply_schema(conn)` crea el keyspace y todas las tablas (idempotente).
- **Se aplica** de dos formas:
  1. Endpoint `POST /cassandra/schema/init` → función `init_schema` en `backend/app/api/cassandra_router.py`.
  2. Al correr el populate de Cassandra (`backend/app/populate/populateCass.py`, función `populate`), salvo que se use `--skip-schema`.
- **Conexión:** `backend/app/lib/con_cass.py`, clase `CassandraConnection`.
  - Variables: `CASSANDRA_HOST` (default `cassandra`), `CASSANDRA_PORT` (default `9042`), `CASSANDRA_KEYSPACE` (default `pinterest`).
- **Tablas principales:**
  - Datos del CSV: `profiles_by_id`, `posts_by_id`, `posts_by_user`.
  - Eventos: `events_by_user`, `events_by_type_day`.
  - Actividad: `user_events_by_type`, `user_search_history`, `interaction_activity`, `user_activity`, `board_events`, `category_interactions`.
  - Reacciones: `reactions_by_pin`, `reactions_by_user`.

### MongoDB
- No requiere creación manual de colecciones: se crean al insertar el primer documento.
- **Colecciones:** `pins`, `boards`, `comments`.
- **Conexión y base:** `backend/app/lib/con_mdb.py` y `backend/app/lib/config.py`.
  - Variables: `MONGO_URL` (default en compose `mongodb://mongodb:27017`) y `MONGO_DB` (default `pinterest`).
- **Endpoints de creación:** `create_pin`, `create_board` y `create_comment` en `backend/app/api/mongodb_router.py`.

### Dgraph
- **Schema:** `backend/app/models/dgraph_models.py` (`DGRAPH_SCHEMA`), construido con `backend/app/utils/dgraph_utils.py`.
  - Tipos: `User`, `Pin`, `Tag`, `Board`.
  - Relaciones con `@reverse`: `FOLLOWS`, `LIKES`, `USES`, `SUBSCRIBED`, `OWNS`, `PUBLISHES`, `BELONGS`, `THEMED_ON`, `RELATED`.
  - Índices: `exact` para IDs, `fulltext` para nombres/títulos y `float` para `rating`.
- **Se aplica** con:
  1. Endpoint `POST /dgraph/schema` → `create_schema` en `backend/app/api/dgraph_router.py`.
  2. `backend/app/utils/dgraph_loader.py`, función `apply_schema` (la usa el populate).
- **Conexión:** `backend/app/lib/con_dgh.py`, variable `DGRAPH_HOST` (default `dgraph:9080`).
- **Persistencia:** `dgraph-zero` y `dgraph` montan el volumen `/dgraph`. Sin él, cada `docker compose up` deja la base vacía y fallan consultas como `orderdesc: rating`.
- **Whitelist:** las operaciones admin (`alter` de schema, `drop data`) solo se aceptan desde loopback o IPs de la whitelist. El compose define `10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,127.0.0.1`.

---

## Datos de prueba y mecanismos de carga

El dataset base son dos CSV descargados de [luminati-io/Pinterest-dataset-samples](https://github.com/luminati-io/Pinterest-dataset-samples) y guardados en `backend/app/populate/data/`:

- `Pinterest-posts.csv`
- `Pinterest-profiles.csv`

### Scripts
- `backend/app/populate/populate.py` → `main()`: orquesta las tres bases (`populate_cassandra`, `populate_mongodb`, `populate_dgraph`).
- `backend/app/populate/populateCass.py` → `populate()`: carga perfiles y posts; si una tabla ya tiene datos no la recarga. Las tablas de actividad no vienen en el CSV, así que `fill_activity()` genera filas aleatorias.
- `backend/app/populate/mongo_populate.py` → `populate_mongodb()`: carga `pins` desde el CSV y genera `boards` y `comments` de prueba. Si ya hay pines, no recarga nada.
- `backend/app/populate/populate_dgraph.py` → `populate_dgraph()`: construye usuarios, pines, tags, boards y sus relaciones a partir del CSV; agrega datos sintéticos (`rating`, `FOLLOWS`, `LIKES`, `SUBSCRIBED`). Si Dgraph ya tiene datos, no recarga nada.

### Ejecución (con los contenedores arriba)

```bash
# Todo (Cassandra + MongoDB + Dgraph)
docker compose exec backend python -m app.populate.populate

# Solo Cassandra
docker compose exec backend python -m app.populate.populateCass

# Solo MongoDB
docker compose exec -e BACKEND_URL=http://localhost:8000 backend \
  python -c "from app.populate.mongo_populate import populate_mongodb; populate_mongodb()"

# Solo Dgraph
docker compose exec -e BACKEND_URL=http://localhost:8000 backend \
  python -c "from app.populate.populate_dgraph import populate_dgraph; populate_dgraph()"
```

> Los scripts de Mongo y Dgraph envían los datos a la API (`BACKEND_URL`), porque es la API la que escribe en las bases. El compose ya define `BACKEND_URL=http://localhost:8000` dentro del contenedor del backend.

### Empezar de cero
```bash
# Dgraph: borra nodos y relaciones, conserva el schema
curl -X DELETE http://localhost:8001/dgraph/data

# MongoDB: elimina la base y vuelve a poblarla
docker exec -it mongodb_db mongosh pinterest --eval "db.dropDatabase()"

# Cassandra: elimina el keyspace y vuelve a aplicar el schema
docker exec -it cassandra_db cqlsh -e "DROP KEYSPACE IF EXISTS pinterest;"
curl -X POST http://localhost:8001/cassandra/schema/init
```

Después de borrar, vuelve a ejecutar el populate correspondiente.

---

## Implementación de las 24 consultas

Cada requerimiento se expone como un endpoint de la API REST. La columna **Implementación** indica el archivo y la función que lo resuelve; si la celda está vacía, el requerimiento **no está completamente cubierto** por el código actual.

### Cassandra (RF-01 a RF-08)

| ID | Descripción | Resultado esperado | Implementación |
| --- | --- | --- | --- |
| RF-01 | Historial de imágenes guardadas por un usuario, ordenado del más reciente al más antiguo, limitado a 20. | `user_id`, `timestamp`, `pin_id`, `board_id`. | |
| RF-02 | Historial de búsquedas de un usuario, ordenado por fecha, máximo 5 sugerencias. | Lista de `search_query` ordenada descendentemente y limitada a 5. | `backend/app/api/cassandra_router.py` → `get_search_history` |
| RF-03 | Resumen de actividad e interacciones recibidas en las imágenes de un usuario durante el último mes. | `user_id`, `timestamp`, `pin_id`, `action_type`, ordenado descendentemente. | |
| RF-04 | Registro de publicaciones creadas o guardadas recientemente por un usuario (flujo de actividad). | `user_id`, `timestamp`, `pin_id`, `board_id`, `event_type`, ordenado descendentemente y limitado a 20. | |
| RF-05 | Historial de creación de tableros de un usuario, del más reciente al más antiguo. | `user_id`, `timestamp`, `board_id`, `board_name`. | `backend/app/api/cassandra_router.py` → `get_board_events` (con `event_type=create`) |
| RF-06 | Historial de interacción del usuario con categorías de tableros durante los últimos 30 días. | `user_id`, `timestamp`, `board_id`, `category_tag`, `interaction_level`. | |
| RF-07 | Publicaciones a las que el usuario les dio me gusta, ordenadas por fecha de interacción (favoritos). | `user_id`, `timestamp`, `pin_id`, limitado a 20. | `backend/app/api/cassandra_router.py` → `get_user_reactions` (con `kind=liked`) |
| RF-08 | Eventos donde el usuario guardó o clonó tableros de otros creadores. | `user_id`, `timestamp`, `original_board_id`, `new_board_id`, `source_author_id`. | `backend/app/api/cassandra_router.py` → `get_board_events` (con `event_type=clone`) |

> **Nota Cassandra:** RF-01, RF-03, RF-04 y RF-06 tienen tablas y datos en Cassandra, pero los endpoints actuales no aplican todos los filtros del requerimiento (por ejemplo, `event_type=save`, ventanas de tiempo de 30 días o límites fijos). Por eso su referencia queda vacía. Los datos de actividad generados por `fill_activity()` usan UUIDs aleatorios; para consultarlos hay que tomar un `user_id` de la propia tabla (por ejemplo con `GET /cassandra/rows/user_activity`).

### MongoDB (RF-09 a RF-16)

| ID | Descripción | Resultado esperado | Implementación |
| --- | --- | --- | --- |
| RF-09 | Metadatos de hasta 20 imágenes a partir de una lista de `pin_id`. | `pin_id`, `title`, `description`, `url`, `tags`, `author_id`, `created_at`. | `backend/app/api/mongodb_router.py` → `get_pins_by_ids` |
| RF-10 | Las 10 imágenes públicas con más guardados (`save_count`). | `pin_id`, `title`, `url`, `author_id`, `save_count`, ordenado descendentemente. | `backend/app/api/mongodb_router.py` → `get_top_saved_pins` |
| RF-11 | Las 10 imágenes con mayor tamaño de archivo (`size_bytes > 0`). | `pin_id`, `title`, `url`, `size_bytes`, ordenado descendentemente. | `backend/app/api/mongodb_router.py` → `get_largest_pins` |
| RF-12 | Las 10 imágenes más recientes que contienen una etiqueta específica. | `pin_id`, `title`, `description`, `url`, `tags`, `author_id`, `created_at`. | `backend/app/api/mongodb_router.py` → `get_pins_by_tag` |
| RF-13 | Las 5 etiquetas más frecuentes en los tableros de un usuario (una vez por tablero). | `tag`, `board_count`, ordenado de mayor a menor. | `backend/app/api/mongodb_router.py` → `get_user_top_tags` |
| RF-14 | Los 20 comentarios más recientes de una imagen. | `comment_id`, `pin_id`, `user_id`, `text`, `created_at`, ordenado descendentemente. | `backend/app/api/mongodb_router.py` → `get_pin_comments` |
| RF-15 | Las 20 imágenes publicadas más recientemente. | `pin_id`, `title`, `description`, `url`, `author_id`, `tags`, `created_at`. | `backend/app/api/mongodb_router.py` → `get_recent_pins` |
| RF-16 | Los 20 tableros más recientes de un usuario. | `board_id`, `title`, `description`, `tags`, `author_id`, `created_at`. | `backend/app/api/mongodb_router.py` → `get_user_boards` |

### Dgraph (RF-17 a RF-24)

| ID | Descripción | Resultado esperado | Implementación |
| --- | --- | --- | --- |
| RF-17 | Imágenes recomendadas navegando desde el usuario hacia los tags que sigue y sus pines mejor evaluados. | Nodos `Pin` con `pin_id`, `image_url` y `tag_name`. | `backend/app/api/dgraph_router.py` → `get_recommended_pins` |
| RF-18 | Etiquetas relacionadas indirectamente (usuarios que comparten gustos). | Nodos `Tag` con `tag_id`, `name`, `occurrence_count`. | `backend/app/api/dgraph_router.py` → `get_related_tags` |
| RF-19 | Tableros recomendados por filtro colaborativo (seguidos por amigos, no por el usuario). | Nodos `Board` con `board_id`, `board_name`, `creator_id`, `followed_by_friends_count`. | `backend/app/api/dgraph_router.py` → `get_recommended_boards` |
| RF-20 | Red de conexiones bidireccionales: a quién sigue el usuario y quiénes lo siguen de vuelta. | Nodos `User` con `user_id`, `username` y relación de vuelta `FOLLOWS`. | `backend/app/api/dgraph_router.py` → `get_network` |
| RF-21 | Usuarios sugeridos sin relación directa que comparten al menos 3 tags de gusto. | Nodos `User` con `user_id`, `username`, `shared_tags_count`. | `backend/app/api/dgraph_router.py` → `get_suggested_users` |
| RF-22 | Jerarquía completa de categorías de una imagen (por ejemplo `Moda > Vestidos > Verano`). | Nodo del `Pin` y árbol de `Tag` con `tag_id`, `name`, `level`. | `backend/app/api/dgraph_router.py` → `get_pin_hierarchy` |
| RF-23 | Imágenes para descubrir conectadas a tags a 3 o más saltos de la red de intereses. | Nodos `Pin` con `pin_id`, `title`, `distance_hops`. | `backend/app/api/dgraph_router.py` → `get_discover_pins` |
| RF-24 | Sugerencias de amigos para invitar como colaboradores de un tablero según tags en común. | Nodos `User` con `user_id`, `username`, `matching_tags`. | `backend/app/api/dgraph_router.py` → `get_collaborator_suggestions` |

---

## Instalación, configuración y ejecución

### Requisitos
- Docker y Docker Compose.
- (Opcional, para desarrollo sin Docker) Python 3.11+ y Node.js 20+.

### 1. Clonar el repositorio
```bash
git clone <url-del-repositorio>
cd Proyecto
```

### 2. Configurar variables de entorno
El backend lee `backend/app/.env`. Cópialo desde la plantilla y llena las credenciales reales:

```bash
cp backend/app/.template.env backend/app/.env
```

```env
CASSANDRA_HOST=cassandra
DGRAPH_HOST=dgraph:9080
MONGO_URL=mongodb://mongodb:27017
MONGO_DB=pinterest
R2_ACCESS_KEY_ID="Access_key_here"
R2_SECRET_ACCESS_KEY="Secret_access_key_here"
R2_BUCKET_NAME="Bucket_name_here"
R2_ACCOUNT_ID="Account_id_here"
R2_ENDPOINT_URL="https://{R2_ACCOUNT_ID}.r2.cloudflarestorage.com"
# Opcional: si el bucket es público o tienes dominio propio
R2_PUBLIC_URL=https://pub-xxxxxxxx.r2.dev
```

`R2_PUBLIC_URL` es opcional. Si el bucket no es público, se devuelve una URL firmada válida por 7 días; para enlaces permanentes habilita el acceso público del bucket o un dominio propio.

### 3. Levantar los servicios
```bash
docker compose up -d --build
docker compose ps
```

Si el backend no responde, revisa sus logs:
```bash
docker logs -f backend_api
```
En ocasiones uvicorn se queda colgado al arrancar; basta con guardar un cambio (o poner y quitar un comentario) en `backend/app/main.py` para que `--reload` reinicie el servidor.

### 4. Inicializar esquemas
```bash
# Cassandra: keyspace y tablas
curl -X POST http://localhost:8001/cassandra/schema/init

# Dgraph: schema de nodos, índices y relaciones
curl -X POST http://localhost:8001/dgraph/schema

# MongoDB no necesita schema
```

### 5. Cargar datos de prueba
```bash
docker compose exec backend python -m app.populate.populate
```
Consulta la sección [Datos de prueba y mecanismos de carga](#datos-de-prueba-y-mecanismos-de-carga) para cargar cada base por separado.

### 6. Acceder a la aplicación
- Frontend: http://localhost:3000
- Swagger del backend: http://localhost:8001/docs
- Ratel (Dgraph): http://localhost:8000

### 7. Detener el entorno
```bash
docker compose down          # conserva los volúmenes
docker compose down -v       # elimina también los datos
```

### Desarrollo sin Docker (opcional)
Con las bases de datos ya corriendo (por ejemplo, solo los servicios de bases con `docker compose up -d cassandra mongodb dgraph-zero dgraph`):

```bash
# Backend
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
# Ajusta backend/app/.env para apuntar a localhost (CASSANDRA_HOST=localhost, etc.)
uvicorn app.main:app --reload --port 8000

# Frontend (otra terminal)
cd frontend
npm install
VITE_PROXY_TARGET=http://localhost:8000 npm run dev
```

---

## Subida de imágenes a R2

En la pantalla **Crear pin** (`/upload`) se puede arrastrar o elegir una imagen. Al publicar, el frontend la envía al backend, este la sube a Cloudflare R2 y guarda en Mongo la URL resultante. También se pueden reutilizar o borrar imágenes ya subidas desde la misma pantalla.

Endpoints disponibles:
- `POST /r2/upload` — sube una imagen (`multipart/form-data`, campo `file`).
- `GET /r2/images` — lista las imágenes subidas.
- `DELETE /r2/images/{key}` — borra una imagen.

Implementación: `backend/app/api/r2_router.py` y `backend/app/lib/con_r2.py`.

---

## Desarrollo: modificar archivos

El proyecto usa **Bind Mounts**: las carpetas locales `backend/` y `frontend/` están conectadas en tiempo real con los contenedores.

1. Abre el proyecto en tu editor.
2. Cambia el código localmente.
3. El contenedor detecta el cambio y reinicia el servidor (hot reload).

Solo entra al contenedor (`docker exec -it backend_api bash`) si necesitas ejecutar herramientas que no estén instaladas en tu máquina.

---

## Tecnologías utilizadas
- **Bases de datos:** Cassandra, MongoDB 8.0.4, Dgraph.
- **Backend:** Python 3.11, FastAPI, pydantic, cassandra-driver, pymongo, pydgraph, boto3.
- **Frontend:** React 18, Vite, React Router, lucide-react.
- **Infraestructura:** Docker Compose.
- **Almacenamiento de archivos:** Cloudflare R2.
- **Interfaz de Dgraph:** Ratel.
