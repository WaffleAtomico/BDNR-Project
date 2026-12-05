import { DEMO_USER, fromUuid, getBoardEvents } from '../api/client.js'

// Convierte filas de las distintas tablas de actividad de Cassandra a una forma común:
// { key, kind, date, pinId?, query?, boardId?, boardName? }

const ACTION_KINDS = ['like', 'unlike', 'save', 'unsave', 'comment']

// Antes el frontend también guardaba un "click" con action like/save, que duplica el evento del backend
export const isRedundantClick = (e) => e.event_type === 'click' && ['like', 'unlike', 'save', 'unsave'].includes(e.metadata?.action)

// events_by_user (GET /cassandra/events/{user_id})
export function fromUserEvent(e) {
  const meta = e.metadata || {}
  let kind = e.event_type
  if (e.event_type === 'search') kind = 'search'
  else if (e.event_type === 'click' && ACTION_KINDS.includes(meta.action)) kind = meta.action
  return {
    key: e.event_id || `${e.event_time}-${e.target_id}`,
    kind,
    date: e.event_time,
    pinId: e.target_type === 'post' && e.target_id ? String(e.target_id) : null,
    query: kind === 'search' ? meta.query || e.target_id : null,
  }
}

// user_events_by_type / user_activity
export function fromTypedEvent(e) {
  return {
    key: `${e.event_type}-${e.date}`,
    kind: e.event_type,
    date: e.date,
    pinId: e.pin_id ? fromUuid(e.pin_id) : null,
    boardId: e.board_id || null,
  }
}

// user_search_history
export function fromSearch(e) {
  return { key: `search-${e.date}`, kind: 'search', date: e.date, query: e.search_query }
}

// board_events
export function fromBoardEvent(e) {
  return {
    key: `board-${e.event_type}-${e.date}`,
    kind: `board_${e.event_type}`,
    date: e.date,
    boardId: e.board_id,
    boardName: e.board_name,
  }
}

export const byDateDesc = (a, b) => new Date(b.date) - new Date(a.date)

export const KIND_LABELS = {
  view: 'Vistas',
  like: 'Me gusta',
  unlike: 'Quitó me gusta',
  save: 'Guardados',
  unsave: 'Quitó guardado',
  comment: 'Comentarios',
  search: 'Búsquedas',
  click: 'Clics',
  board_create: 'Tableros creados',
  board_view: 'Tableros visitados',
}

export function timeAgo(value) {
  const d = new Date(value)
  if (isNaN(d)) return ''
  const s = Math.round((Date.now() - d.getTime()) / 1000)
  if (s < 60) return 'hace un momento'
  const m = Math.round(s / 60)
  if (m < 60) return `hace ${m} min`
  const h = Math.round(m / 60)
  if (h < 24) return `hace ${h} h`
  const days = Math.round(h / 24)
  if (days < 30) return `hace ${days} ${days === 1 ? 'día' : 'días'}`
  return d.toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })
}

// Cuenta elementos por clave, ordenado de mayor a menor
export function countBy(list, keyFn, valueFn = () => 1) {
  const m = new Map()
  for (const x of list) {
    const k = keyFn(x)
    if (k == null || k === '') continue
    m.set(k, (m.get(k) || 0) + valueFn(x))
  }
  return [...m.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value)
}

// Fecha local AAAA-MM-DD
export const dayKey = (value) => {
  const d = new Date(value)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// Eventos de tablero del usuario (board_events), de todos los tipos que registra la app
export const BOARD_EVENT_TYPES = ['create', 'view']
export async function loadBoardActivity(limit = 30) {
  const lists = await Promise.all(BOARD_EVENT_TYPES.map((t) => getBoardEvents(DEMO_USER.uuid, t, limit)))
  return lists.flat().map(fromBoardEvent).sort(byDateDesc)
}
