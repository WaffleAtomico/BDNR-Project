// Cliente único de la API. Todas las llamadas al backend pasan por aquí.
// El navegador sólo habla con /api; Vite lo reenvía al backend (sin CORS).

export const API_BASE = (import.meta.env.VITE_API_BASE || '/api').replace(/\/$/, '')

// Usuario demo fijo (no hay autenticación)
export const DEMO_USER = { id: '17381285970317537', username: 'allyboo24' }

export const DEMO_IDS = {
  dgraphTag: 'tiere',
  pin: '17381148553849109',
  dgraphBoard: 'fc736cb4-e427-5581-aa53-4acf331616cf',
  cassandraProfile: '677158631380137340',
  cassandraPost: '253820128992666744',
  cassandraUserWithPosts: '529525006095379922',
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
export const getCassandraHealth = ()                                    => get('/cassandra/health')
export const getCassandraTables = ()                                    => get('/cassandra/tables').then(unwrap)
export const getCassandraRows = (table, limit = 50)                     => get(`/cassandra/rows/${enc(table)}`, { limit }).then(unwrap)
export const trackEvent = (event)                                       => post('/cassandra/events', event).then(unwrap)
export const getUserEvents = (userId, { limit = 50, event_type } = {})  => get(`/cassandra/events/${enc(userId)}`, { limit, event_type }).then(unwrap) //Unused
export const logSearch = (userId, query)                                => post('/cassandra/searches', { user_id: userId, query }).then(unwrap)
export const getCassandraProfile = (profileId)                          => get(`/cassandra/profiles/${enc(profileId)}`).then(unwrap) //Unused
export const getCassandraPost = (postId)                                => get(`/cassandra/posts/${enc(postId)}`).then(unwrap) //unused
export const getCassandraPostsByUser = (userId, limit = 50)             => get(`/cassandra/posts/user/${enc(userId)}`, { limit }).then(unwrap) //unused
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

// Registro de eventos "fire and forget": nunca rompe la UI
export function track(event_type, target_type, target_id, metadata = {}) {
  trackEvent({ user_id: DEMO_USER.id, event_type, target_type, target_id: String(target_id ?? ''), metadata }).catch(() => {})
}
