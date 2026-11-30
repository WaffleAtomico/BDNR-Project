import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import Section from '../components/Section.jsx'
import PinGrid from '../components/PinGrid.jsx'
import { AsyncBlock } from '../components/States.jsx'
import { useAsync } from '../lib/useAsync.js'
import { slugToDisplay, tagToSlug } from '../lib/normalize.js'
import { DEMO_USER, getRecentPins, getPinsByTag, getRelatedTags, getUserTopTags, logSearch } from '../api/client.js'

// Etiquetas sugeridas: intereses del usuario + las más frecuentes en los pines recientes
async function loadSuggestions() {
  const [top, recent] = await Promise.all([getUserTopTags(DEMO_USER.id).catch(() => []), getRecentPins().catch(() => [])])
  const counts = new Map()
  for (const p of recent || []) for (const t of p.tags || []) if (t && t !== 'string') counts.set(t, (counts.get(t) || 0) + 1)
  const popular = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t)
  const seen = new Set()
  return ['Animals', 'Tiere', ...(top || []).map((t) => t.tag), ...popular].filter((t) => !seen.has(t) && seen.add(t)).slice(0, 24)
}

function RelatedTags({ tag }) {
  const slug = tagToSlug(tag)
  const res = useAsync(() => getRelatedTags(slug, 10), [slug])
  return (
    <AsyncBlock
      res={res}
      feature="Etiquetas relacionadas"
      skeleton={<div className="skeleton line" style={{ width: 300 }} />}
      empty={<span className="muted small">Sin etiquetas relacionadas para “{slug}”.</span>}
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
      <p className="page-sub">Busca pines por etiqueta. La coincidencia es exacta y distingue mayúsculas (p. ej. “Animals”, “Tiere”).</p>
      <form className="row" onSubmit={submit} style={{ marginBottom: 20 }}>
        <input className="input" style={{ maxWidth: 420 }} value={input} onChange={(e) => setInput(e.target.value)} placeholder="Nombre de etiqueta" />
        <button className="btn primary">Buscar</button>
      </form>

      <Section title="Etiquetas sugeridas" source="MongoDB">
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

      {tag && (
        <>
          <Section title={`Relacionadas con “${tag}”`} subtitle={`Slug en Dgraph: ${tagToSlug(tag)}`} source="Dgraph">
            <RelatedTags tag={tag} />
          </Section>
          <Section title={`Pines con “${tag}”`} subtitle="Los 10 más recientes" source="MongoDB">
            <PinGrid
              res={pins}
              feature="Pines por etiqueta"
              emptyTitle={`No hay pines con la etiqueta “${tag}”`}
              emptyText="Recuerda que la búsqueda es exacta: revisa mayúsculas y acentos."
            />
          </Section>
        </>
      )}
    </>
  )
}
