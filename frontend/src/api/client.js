// Cliente único de la API. Todas las llamadas al backend pasan por aquí.
// El navegador sólo habla con /api; Vite lo reenvía al backend (sin CORS).

export const API_BASE = (import.meta.env.VITE_API_BASE || '/api').replace(/\/$/, '')

// Las tablas de actividad de Cassandra usan UUID, pero los IDs de Pinterest son numéricos.
// Convertimos de forma fija y reversible: el número en hexadecimal, relleno a 32 dígitos.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const fmtUuid = (hex) => `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`

function hashHex(s) {
  // FNV-1a con 4 semillas -> 32 dígitos hex (para IDs que no son números ni UUID)
  let out = ''
  for (const seed of [0x811c9dc5, 0x01000193, 0x5bd1e995, 0x27d4eb2f]) {
    let h = seed >>> 0
    for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0
    out += h.toString(16).padStart(8, '0')
  }
  return out
}

export function toUuid(id) {
  const s = String(id ?? '').trim()
  if (UUID_RE.test(s)) return s.toLowerCase()
  if (/^\d+$/.test(s)) {
    const hex = BigInt(s).toString(16)
    if (hex.length <= 32) return fmtUuid(hex.padStart(32, '0'))
  }
  return fmtUuid(hashHex(s))
}

// Inverso de toUuid para IDs numéricos (los que empiezan con ceros); si no, devuelve el UUID
export function fromUuid(uuid) {
  const hex = String(uuid ?? '').replace(/-/g, '')
  if (/^0000[0-9a-f]{28}$/i.test(hex)) return BigInt('0x' + hex).toString()
  return String(uuid ?? '')
}

// Usuario demo fijo (no hay autenticación)
export const DEMO_USER = { id: '17381285970317537', username: 'allyboo24', uuid: toUuid('17381285970317537') }

export const DEMO_IDS = {
  dgraphTag: 'tiere',
  pin: '17381148553849109',
  dgraphBoard: 'fc736cb4-e427-5581-aa53-4acf331616cf',
  cassandraProfile: '677158631380137340',
  cassandraPost: '253820128992666744',
  cassandraUserWithPosts: '529525006095379922',
  // Creadores con más publicaciones en posts_by_user (datos importados del CSV)
  cassandraCreators: ['333266578583883555', '552324479208923999', '746964425604559197'],
}

export class ApiError extends Error {
  constructor(status, detail, path) {
    super(typeof detail === 'string' ? detail : JSON.stringify(detail))
    this.status = status
    this.detail = detail
    this.path = path
  }
  // FastAPI responde {"detail":"Not Found"} cuando la RUTA no existe
  get routeMissing() {
    return this.status === 404 && this.detail === 'Not Found'
  }
}

function qs(params = {}) {
  const sp = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue
    if (Array.isArray(v)) v.forEach((x) => sp.append(k, x))
    else sp.append(k, v)
  }
  const s = sp.toString()
  return s ? `?${s}` : ''
}

async function request(method, path, { params, body, form } = {}) {
  const url = `${API_BASE}${path}${qs(params)}`
  const opts = { method, headers: {} }
  if (form) opts.body = form
  else if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json'
    opts.body = JSON.stringify(body)
  }
  let res
  try {
    res = await fetch(url, opts)
  } catch (e) {
    throw new ApiError(0, 'No se pudo conectar con el backend', path)
  }
  const text = await res.text()
  let data = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = text
  }
  if (!res.ok) {
    const detail = data && typeof data === 'object' && 'detail' in data ? data.detail : data || res.statusText
    throw new ApiError(res.status, detail, path)
  }
  return data
}

const get = (p, params) => request('GET', p, { params })
const post = (p, body, params) => request('POST', p, { body, params })

// Cassandra envuelve las respuestas en {success, message, data, count}
const unwrap = (r) => (r && typeof r === 'object' && 'success' in r && 'data' in r ? r.data : r)

const enc = encodeURIComponent

// ---------- General ----------
export const getRoot = ()     => get('/')
export const getHealth = ()   => get('/health')
export const getOpenApi = ()  => get('/openapi.json')

// ---------- MongoDB ----------
export const createPin = (pin)          => post('/mongodb/pins', pin)
export const createBoard = (board)      => post('/mongodb/boards', board)
export const createComment = (comment)  => post('/mongodb/comments', comment)
export const getPinsByIds = (ids)       => get('/mongodb/pins/by-ids', { pin_ids: ids.slice(0, 20) })
export const getTopSavedPins = ()       => get('/mongodb/pins/top-saved')
export const getLargestPins = ()        => get('/mongodb/pins/largest')
export const getPinsByTag = (tag)       => get('/mongodb/pins/by-tag', { tag })
export const getRecentPins = ()         => get('/mongodb/pins/recent')
export const getPinComments = (pinId)   => get(`/mongodb/pins/${enc(pinId)}/comments`)
export const getUserTopTags = (userId)  => get(`/mongodb/users/${enc(userId)}/top-tags`)
export const getUserBoards = (userId)   => get(`/mongodb/users/${enc(userId)}/boards`)

// ---------- Cassandra ----------
export const getCassandraHealth = () => get('/cassandra/health')
export const getCassandraTables = () => get('/cassandra/tables').then(unwrap)
export const getCassandraRows = (table, limit = 50) => get(`/cassandra/rows/${enc(table)}`, { limit }).then(unwrap)
export const trackEvent = (event) => post('/cassandra/events', event).then(unwrap)
export const getUserEvents = (userId, { limit = 50, event_type } = {}) =>
  get(`/cassandra/events/${enc(userId)}`, { limit, event_type }).then(unwrap)
// Registra la búsqueda como evento (events_by_user) y en el historial (user_search_history)
export const logSearch = (userId, query, date) => {
  post('/cassandra/search-history', { user_id: toUuid(userId), search_query: query, date: date || null }).catch(() => {})
  return post('/cassandra/searches', { user_id: userId, query, event_time: date || null }).then(unwrap)
}
export const getCassandraProfile = (profileId) => get(`/cassandra/profiles/${enc(profileId)}`).then(unwrap)
export const getCassandraPost = (postId) => get(`/cassandra/posts/${enc(postId)}`).then(unwrap)
export const getCassandraPostsByUser = (userId, limit = 50) =>
  get(`/cassandra/posts/user/${enc(userId)}`, { limit }).then(unwrap)
// Tablas de actividad (sólo pantalla de administración / analítica)
export const getUserEventsByType = (userId, eventType, limit = 50)      => get(`/cassandra/user-events-by-type/${enc(userId)}/${enc(eventType)}`, { limit }).then(unwrap) //Unused
export const getSearchHistory = (userId, limit = 50)                    => get(`/cassandra/search-history/${enc(userId)}`, { limit }).then(unwrap) //Unused
export const getInteractionActivity = (creatorId, limit = 50)           => get(`/cassandra/interaction-activity/${enc(creatorId)}`, { limit }).then(unwrap) //Unused
export const getUserActivity = (userId, limit = 50)                     => get(`/cassandra/user-activity/${enc(userId)}`, { limit }).then(unwrap) //Unused
export const getBoardEvents = (userId, eventType, limit = 50)           => get(`/cassandra/board-events/${enc(userId)}/${enc(eventType)}`, { limit }).then(unwrap) //Unused
export const getCategoryInteractions = (userId, limit = 50)             => get(`/cassandra/category-interactions/${enc(userId)}`, { limit }).then(unwrap) //Unused
export const getPinReactions = (pinId, userId = DEMO_USER.id)           => get(`/cassandra/pins/${enc(pinId)}/reactions`, { user_id: userId }).then(unwrap)
export const setPinReaction = (pinId, userId, patch)                    => post(`/cassandra/pins/${enc(pinId)}/reactions`, { user_id: userId, ...patch }).then(unwrap)
export const getUserReactions = (userId, kind = 'liked', limit = 20)    => get(`/cassandra/users/${enc(userId)}/reactions`, { kind, limit }).then(unwrap)

// ---------- Dgraph ----------
export const getRecommendedPins = (userId, limit = 20)                                            => get(`/dgraph/users/${enc(userId)}/recommended-pins`, { limit })
export const getRelatedTags = (tagId, limit = 10)                                                 => get(`/dgraph/tags/${enc(tagId)}/related-tags`, { limit })
export const getRecommendedBoards = (userId, limit = 10)                                          => get(`/dgraph/users/${enc(userId)}/recommended-boards`, { limit })
export const getUserNetwork = (userId)                                                            => get(`/dgraph/users/${enc(userId)}/network`)
export const followUser = (userId, targetId)                                                      => post(`/dgraph/users/${enc(userId)}/follows/${enc(targetId)}`)
export const unfollowUser = (userId, targetId)                                                    => request('DELETE', `/dgraph/users/${enc(userId)}/follows/${enc(targetId)}`)
export const getSuggestedUsers = (userId, { min_shared_tags = 3, limit = 10 } = {})               => get(`/dgraph/users/${enc(userId)}/suggested-users`, { min_shared_tags, limit })
export const getPinHierarchy = (pinId)                                                            => get(`/dgraph/pins/${enc(pinId)}/hierarchy`)
export const getDiscoverPins = (userId, { min_hops = 3, limit = 20 } = {})                        => get(`/dgraph/users/${enc(userId)}/discover-pins`, { min_hops, limit })
export const getCollaboratorSuggestions = (userId, boardId, { min_matches = 1, limit = 10 } = {}) => get(`/dgraph/users/${enc(userId)}/boards/${enc(boardId)}/collaborator-suggestions`, { min_matches, limit })
export const getDgraphStats = ()                                                                  => get('/dgraph/stats')

// ---------- R2 ----------
export const uploadImage = (file, folder = 'images') => {
  const form = new FormData()
  form.append('file', file)
  return request('POST', '/r2/upload', { form, params: { folder } })
}
export const getUploadedImages = (limit = 12) => get('/r2/images', { limit }).then(unwrap)
export const deleteUploadedImage = (key) =>
  request('DELETE', `/r2/images/${key.split('/').map(enc).join('/')}`)

// ---------- Registro de actividad ("fire and forget": nunca rompe la UI) ----------
const fire = (p) => p.catch(() => {})
// Las tablas de actividad usan la fecha como clave: separamos inserciones simultáneas 1 ms
let lastStamp = 0
function stamp(date) {
  if (date) return new Date(date).toISOString()
  lastStamp = Math.max(Date.now(), lastStamp + 1)
  return new Date(lastStamp).toISOString()
}

// Vistas, me gusta y guardados -> user_activity + user_events_by_type
export function recordActivity(eventType, { pinId, boardId, date } = {}) {
  const body = {
    user_id: DEMO_USER.uuid,
    event_type: eventType,
    pin_id: pinId ? toUuid(pinId) : null,
    board_id: boardId ? toUuid(boardId) : null,
  }
  return Promise.all([
    fire(post('/cassandra/user-activity', { ...body, date: stamp(date) })),
    fire(post('/cassandra/user-events-by-type', { ...body, date: stamp(date) })),
  ])
}

// Interés por categoría: 1 = buscó la etiqueta, 2 = abrió un pin, 4 = me gusta, 5 = guardó
export function recordCategories(tags = [], level = 1, { boardId, date } = {}) {
  return Promise.all(
    tags
      .filter(Boolean)
      .slice(0, 3)
      .map((tag, i) =>
        fire(
          post('/cassandra/category-interactions', {
            user_id: DEMO_USER.uuid,
            category_tag: tag,
            interaction_level: level,
            board_id: boardId ? toUuid(boardId) : null,
            date: stamp(date && new Date(new Date(date).getTime() + i)),
          }),
        ),
      ),
  )
}

// Interacción sobre un pin, guardada en la partición de su autor (interaction_activity)
export function recordInteraction(pinId, authorId, actionType, date, interactorUuid = DEMO_USER.uuid) {
  if (!authorId) return Promise.resolve()
  return fire(
    post('/cassandra/interaction-activity', {
      creator_id: toUuid(authorId),
      pin_id: String(pinId),
      user_interactor_id: interactorUuid,
      action_type: actionType,
      date: stamp(date),
    }),
  )
}

// Crear / visitar tableros -> board_events
export function recordBoardEvent(eventType, board, date) {
  if (!board?.board_id) return Promise.resolve()
  return fire(
    post('/cassandra/board-events', {
      user_id: DEMO_USER.uuid,
      event_type: eventType,
      board_name: board.title || board.board_name || 'Tablero',
      board_id: toUuid(board.board_id),
      source_author_id: board.author_id || board.creator_id ? toUuid(board.author_id || board.creator_id) : null,
      date: stamp(date),
    }),
  )
}

const ACTIVITY_TYPES = ['view', 'like', 'save']

// En desarrollo React ejecuta los efectos dos veces: evita registrar lo mismo dos veces seguidas
const recentKeys = new Map()
export function once(key, ms = 2000) {
  const now = Date.now()
  if (recentKeys.get(key) > now - ms) return false
  recentKeys.set(key, now)
  return true
}

export function track(event_type, target_type, target_id, metadata = {}) {
  return trackAt(event_type, target_type, target_id, metadata)
}

// Igual que track, con fecha opcional (la usa la generación de actividad de ejemplo)
export function trackAt(event_type, target_type, target_id, metadata = {}, date) {
  if (!date && !once(`track|${event_type}|${target_type}|${target_id}|${metadata.action || ''}`)) return Promise.resolve()
  const event = { user_id: DEMO_USER.id, event_type, target_type, target_id: String(target_id ?? ''), metadata, event_time: date || null }
  const jobs = [fire(trackEvent(event))]
  if (target_type === 'post' && target_id && ACTIVITY_TYPES.includes(event_type)) jobs.push(recordActivity(event_type, { pinId: target_id, date }))
  return Promise.all(jobs)
}

// Historial de búsqueda: no hay endpoint para borrarlo, así que "limpiar" oculta lo anterior en este navegador
const CLEARED_KEY = 'pinclone.searchHistoryClearedAt'
export const getSearchHistoryClearedAt = () => Number(localStorage.getItem(CLEARED_KEY) || 0)
export const clearSearchHistoryLocally = () => localStorage.setItem(CLEARED_KEY, String(Date.now()))
