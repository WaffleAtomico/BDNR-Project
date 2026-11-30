// Single place for every backend call. React only talks through these helpers.
const BASE = import.meta.env.VITE_API_BASE || '/api'

export const DEMO = {
  dgraphUser: '17381285970317537',
  mongoUser: '17381285970317537',
  cassandraProfile: '677158631380137340',
  cassandraUser: '529525006095379922',
}

export class ApiError extends Error {
  constructor(message, status, payload) {
    super(message)
    this.status = status
    this.payload = payload
  }
}

async function request(path, options = {}) {
  let res
  try {
    res = await fetch(`${BASE}${path}`, options)
  } catch (err) {
    throw new ApiError('No se pudo conectar con el backend.', 0, err)
  }
  const contentType = res.headers.get('content-type') || ''
  const body = contentType.includes('application/json') ? await res.json() : await res.text()
  if (!res.ok) {
    const detail = body && typeof body === 'object' ? body.detail || body.message : body
    throw new ApiError(detail || `Error ${res.status}`, res.status, body)
  }
  return body
}

const get = (path) => request(path)
const post = (path, data) =>
  request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })

const q = (value) => encodeURIComponent(value)

/* ---------- General ---------- */
export const getHealth = () => get('/health')

/* ---------- MongoDB ---------- */
export const getRecentPins = () => get('/mongodb/pins/recent')
export const getTopSavedPins = () => get('/mongodb/pins/top-saved')
export const getLargestPins = () => get('/mongodb/pins/largest')
export const getPinsByIds = (ids) =>
  ids.length ? get(`/mongodb/pins/by-ids?${ids.map((id) => `pin_ids=${q(id)}`).join('&')}`) : Promise.resolve([])
export const getPinsByTag = (tag) => get(`/mongodb/pins/by-tag?tag=${q(tag)}`)
export const getPinComments = (pinId) => get(`/mongodb/pins/${q(pinId)}/comments`)
export const addComment = (payload) => post('/mongodb/comments', payload)
export const getUserTopTags = (userId) => get(`/mongodb/users/${q(userId)}/top-tags`)
export const getUserBoards = (userId) => get(`/mongodb/users/${q(userId)}/boards`)
export const createPin = (payload) => post('/mongodb/pins', payload)

/* ---------- Dgraph ---------- */
export const getRecommendedPins = (userId, limit = 30) =>
  get(`/dgraph/users/${q(userId)}/recommended-pins?limit=${limit}`)
export const getRelatedTags = (tagId, limit = 10) =>
  get(`/dgraph/tags/${q(tagId)}/related-tags?limit=${limit}`)
export const getRecommendedBoards = (userId, limit = 10) =>
  get(`/dgraph/users/${q(userId)}/recommended-boards?limit=${limit}`)
export const getNetwork = (userId) => get(`/dgraph/users/${q(userId)}/network`)
export const getSuggestedUsers = (userId, minSharedTags = 3, limit = 10) =>
  get(`/dgraph/users/${q(userId)}/suggested-users?min_shared_tags=${minSharedTags}&limit=${limit}`)
export const getPinHierarchy = (pinId) => get(`/dgraph/pins/${q(pinId)}/hierarchy`)
export const getDiscoverPins = (userId, minHops = 3, limit = 20) =>
  get(`/dgraph/users/${q(userId)}/discover-pins?min_hops=${minHops}&limit=${limit}`)
export const getCollaboratorSuggestions = (userId, boardId, minMatches = 1, limit = 10) =>
  get(
    `/dgraph/users/${q(userId)}/boards/${q(boardId)}/collaborator-suggestions?min_matches=${minMatches}&limit=${limit}`,
  )
export const getDgraphStats = () => get('/dgraph/stats')

/* ---------- Cassandra ---------- */
const cassandra = async (path) => {
  const res = await get(path)
  if (res && res.success === false) throw new ApiError(res.message || 'Cassandra devolvió un error.', 400, res)
  return res ? res.data : null
}
export const getProfile = (profileId) => cassandra(`/cassandra/profiles/${q(profileId)}`)
export const getPostsByUser = (userId, limit = 50) => cassandra(`/cassandra/posts/user/${q(userId)}?limit=${limit}`)
export const getCassandraTables = () => cassandra('/cassandra/tables')
export const getCassandraRows = (table, limit = 50) => cassandra(`/cassandra/rows/${q(table)}?limit=${limit}`)
export const getCassandraHealth = () => get('/cassandra/health')

/* ---------- R2 ---------- */
export const uploadImage = (file, folder = 'images') => {
  const form = new FormData()
  form.append('file', file)
  form.append('folder', folder)
  return request(`/r2/upload?folder=${q(folder)}`, { method: 'POST', body: form })
}

/* ---------- Normalizers ---------- */
export function asList(value) {
  if (Array.isArray(value)) return value
  if (value && Array.isArray(value.rows)) return value.rows
  if (value && Array.isArray(value.items)) return value.items
  if (value && Array.isArray(value.data)) return value.data
  return value ? [value] : []
}

// Pins come from Mongo (`url`) or Dgraph (`image_url`).
export const pinImage = (pin) => pin.image_url || pin.url || ''
export const pinTitle = (pin) => pin.title || pin.name || 'Pin sin título'
export const pinId = (pin) => pin.pin_id || pin.id
export const tagName = (tag) => tag.name || tag.tag_name || tag.tag || tag.tag_id || String(tag)
export const tagSlug = (tag) => tag.tag_id || tag.name || tag.tag || String(tag)
