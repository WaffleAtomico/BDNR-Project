// Normaliza pines de Mongo / Dgraph / Cassandra a una sola forma.
const isUrl = (v) => typeof v === 'string' && /^(https?:|data:|blob:|\/)/.test(v)

export function pickImage(p = {}) {
  const candidates = [p.image_url, p.url, p.image_video_url, Array.isArray(p.attached_files) ? p.attached_files[0] : null, p.image]
  return candidates.find(isUrl) || null
}

export function normalizePin(p = {}) {
  return {
    id: String(p.pin_id ?? p.post_id ?? p.id ?? ''),
    title: p.title || p.name || '',
    description: p.description || p.content || '',
    image: pickImage(p),
    tags: p.tags || p.categories || p.hashtags || (p.tag_name ? [p.tag_name] : []),
    authorId: p.author_id || p.user_id || p.creator_id || null,
    authorName: p.user_name || null,
    createdAt: p.created_at || p.date_posted || null,
    saveCount: p.save_count,
    sizeBytes: p.size_bytes,
    distanceHops: p.distance_hops,
    raw: p,
  }
}

export const normalizePins = (list) => (Array.isArray(list) ? list.map(normalizePin) : [])

// Mongo usa nombres visibles ("Tiere"), Dgraph usa slugs ("tiere")
export const tagToSlug = (name = '') => name.trim().toLowerCase().replace(/\s+/g, '-')
export const slugToDisplay = (slug = '') =>
  slug
    .split('-')
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ')

// Proporción "aleatoria" estable por id para el efecto masonry
const RATIOS = [1, 1.25, 1.5, 0.8, 1.35]
export function ratioFor(id = '') {
  let h = 0
  for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return RATIOS[h % RATIOS.length]
}

export function formatDate(v) {
  if (!v) return ''
  const d = new Date(v)
  if (isNaN(d)) return String(v)
  return d.toLocaleDateString('es-MX', { year: 'numeric', month: 'short', day: 'numeric' })
}

export const initials = (s = '?') => s.replace(/[^a-zA-Z0-9]/g, '').slice(0, 2).toUpperCase() || '?'

export function newId() {
  if (crypto?.randomUUID) return crypto.randomUUID()
  return 'id-' + Date.now() + '-' + Math.random().toString(16).slice(2)
}
