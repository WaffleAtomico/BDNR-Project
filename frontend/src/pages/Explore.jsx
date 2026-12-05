import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Clock, X } from 'lucide-react'
import Section from '../components/Section.jsx'
import PinGrid from '../components/PinGrid.jsx'
import { AsyncBlock } from '../components/States.jsx'
import { useAsync } from '../lib/useAsync.js'
import { slugToDisplay, tagToSlug } from '../lib/normalize.js'
import { countBy } from '../lib/activity.js'
import {
  DEMO_USER,
  clearSearchHistoryLocally,
  getCategoryInteractions,
  getPinsByTag,
  getRecentPins,
  getRelatedTags,
  getSearchHistory,
  getSearchHistoryClearedAt,
  getUserTopTags,
  logSearch,
  once,
  recordCategories,
} from '../api/client.js'

async function loadSuggestions() {
  const [top, recent] = await Promise.all([getUserTopTags(DEMO_USER.id).catch(() => []), getRecentPins().catch(() => [])])
  const counts = new Map()
  for (const p of recent || []) for (const t of p.tags || []) if (t && t !== 'string') counts.set(t, (counts.get(t) || 0) + 1)
  const popular = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t)
  const seen = new Set()
  return [...(top || []).map((t) => t.tag), ...popular].filter((t) => t && !seen.has(t) && seen.add(t)).slice(0, 16)
}

// Al cambiar de etiqueta, esperamos a que terminen de guardarse la búsqueda y la categoría
const settle = (key) => (key ? new Promise((r) => setTimeout(r, 400)) : Promise.resolve())

// Historial de búsqueda (Cassandra: user_search_history). Sin duplicados, lo más reciente primero.
function RecentSearches({ refreshKey }) {
  const [clearedAt, setClearedAt] = useState(getSearchHistoryClearedAt)
  const res = useAsync(() => settle(refreshKey).then(() => getSearchHistory(DEMO_USER.uuid, 50)), [refreshKey])
  const seen = new Set()
  const queries = (res.data || [])
    .filter((r) => new Date(r.date).getTime() > clearedAt)
    .map((r) => r.search_query?.trim())
    .filter((q) => q && !seen.has(q.toLowerCase()) && seen.add(q.toLowerCase()))
    .slice(0, 8)

  if (res.loading || res.error || !queries.length) return null
  return (
    <div className="recent-searches">
      <span className="muted small row-label">
        <Clock size={14} aria-hidden="true" /> Recientes
      </span>
      <div className="chips">
        {queries.map((q) => (
          <Link key={q} className="chip link" to={`/explore?tag=${encodeURIComponent(q)}`}>
            {q}
          </Link>
        ))}
      </div>
      <button
        type="button"
        className="btn ghost small"
        title="No hay endpoint para borrar el historial: se oculta en este navegador"
        onClick={() => {
          clearSearchHistoryLocally()
          setClearedAt(Date.now())
        }}
      >
        <X size={14} aria-hidden="true" /> Limpiar
      </button>
    </div>
  )
}

// Categorías con las que más ha interactuado el usuario (Cassandra: category_interactions)
function ExploredCategories({ refreshKey, current }) {
  const res = useAsync(() => settle(refreshKey).then(() => getCategoryInteractions(DEMO_USER.uuid, 300)), [refreshKey])
  const top = countBy(res.data || [], (r) => r.category_tag, (r) => r.interaction_level || 1).slice(0, 12)
  return (
    <AsyncBlock
      res={res}
      feature="Categorías exploradas"
      skeleton={<div className="skeleton line" />}
      isEmpty={() => !top.length}
      empty={<span className="muted small">Busca etiquetas, abre pines o dales me gusta y aparecerán aquí.</span>}
    >
      {() => (
        <div className="chips">
          {top.map((c) => (
            <Link
              key={c.label}
              className={`chip link ${c.label === current ? 'active' : ''}`}
              to={`/explore?tag=${encodeURIComponent(c.label)}`}
              title={`Puntos de interés: ${c.value}`}
            >
              {c.label}
              <span className="count">{c.value}</span>
            </Link>
          ))}
        </div>
      )}
    </AsyncBlock>
  )
}

function RelatedTags({ tag }) {
  const slug = tagToSlug(tag)
  const res = useAsync(() => getRelatedTags(slug, 10), [slug])
  return (
    <AsyncBlock
      res={res}
      feature="Etiquetas relacionadas"
      skeleton={<div className="skeleton line" style={{ width: 300 }} />}
      empty={<span className="muted small">Sin etiquetas relacionadas.</span>}
    >
      {(tags) => (
        <div className="chips">
          {tags.map((t) => {
            const display = t.name || slugToDisplay(t.tag_id)
            return (
              <Link key={t.tag_id} className="chip link" to={`/explore?tag=${encodeURIComponent(display)}`}>
                {display}
                {t.occurrence_count != null && <span className="count">{t.occurrence_count}</span>}
              </Link>
            )
          })}
        </div>
      )}
    </AsyncBlock>
  )
}

export default function Explore() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const tag = params.get('tag') || ''
  const [input, setInput] = useState(tag)
  useEffect(() => setInput(tag), [tag])

  const suggestions = useAsync(loadSuggestions, [])
  const pins = useAsync(() => getPinsByTag(tag), [tag], { enabled: !!tag })
  // Ver una etiqueta cuenta como interés de nivel 1 en esa categoría
  useEffect(() => {
    if (tag && once(`tag-view|${tag}`)) recordCategories([tag], 1)
  }, [tag])

  function submit(e) {
    e.preventDefault()
    const v = input.trim()
    if (!v) return
    logSearch(DEMO_USER.id, v).catch(() => {})
    navigate(`/explore?tag=${encodeURIComponent(v)}`)
  }

  return (
    <>
      <h1 className="page-title">Explorar</h1>
      <form className="row" onSubmit={submit} style={{ marginBottom: 12 }}>
        <input className="input" style={{ maxWidth: 420 }} value={input} onChange={(e) => setInput(e.target.value)} placeholder="Etiqueta" />
        <button className="btn primary">Buscar</button>
      </form>
      <RecentSearches refreshKey={tag} />

      <Section title="Sugerencias">
        <AsyncBlock res={suggestions} feature="Sugerencias" skeleton={<div className="skeleton line" />}>
          {(list) => (
            <div className="chips">
              {list.map((t) => (
                <Link key={t} className={`chip link ${t === tag ? 'active' : ''}`} to={`/explore?tag=${encodeURIComponent(t)}`}>
                  {t}
                </Link>
              ))}
            </div>
          )}
        </AsyncBlock>
      </Section>

      <Section title="Categorías exploradas">
        <ExploredCategories refreshKey={tag} current={tag} />
      </Section>

      {tag && (
        <>
          <Section title={`Relacionadas con “${tag}”`}>
            <RelatedTags tag={tag} />
          </Section>
          <Section title={`Pines con “${tag}”`}>
            <PinGrid res={pins} feature="Pines por etiqueta" emptyTitle={`No hay pines con “${tag}”`} />
          </Section>
        </>
      )}
    </>
  )
}
