import { useState } from 'react'
import { asList, getPinsByTag, getRelatedTags, tagName, tagSlug } from '../api/client.js'
import { useAsync } from '../hooks.js'
import { PinGrid } from '../components/PinCard.jsx'
import { AsyncSection, Chips, EmptyState, ErrorState, Section, SkeletonGrid } from '../components/ui.jsx'
import { go } from '../router.jsx'

const DEFAULT_TAG = { id: 'tiere', name: 'Tiere' }

export default function Tags({ route }) {
  const tagId = route.segments[1] || DEFAULT_TAG.id
  const name = route.query.get('name') || (tagId === DEFAULT_TAG.id ? DEFAULT_TAG.name : tagId)
  const [input, setInput] = useState(name)

  const related = useAsync(async () => {
    try {
      return asList(await getRelatedTags(tagId, 10))
    } catch {
      return []
    }
  }, [tagId])

  const pins = useAsync(() => getPinsByTag(name), [tagId, name])

  function openTag(nextName) {
    const slug = nextName.trim().toLowerCase().replace(/\s+/g, '-')
    if (!slug) return
    go(`/tags/${encodeURIComponent(slug)}?name=${encodeURIComponent(nextName.trim())}`)
  }

  return (
    <div className="page">
      <div className="hero">
        <h1>Explorar etiquetas</h1>
        <p className="muted">Escribe un tema o elige una etiqueta relacionada.</p>
        <form
          className="inline-form"
          onSubmit={(e) => {
            e.preventDefault()
            openTag(input)
          }}
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ej. Tiere, Animals…"
            aria-label="Buscar etiqueta"
          />
          <button className="btn btn-primary">Buscar</button>
        </form>
      </div>

      <Section title={`#${name}`} subtitle="Etiquetas que comparten quienes también guardan este tema (RF-18)">
        {related.loading && <SkeletonGrid count={4} />}
        {!related.loading && related.data?.length > 0 && (
          <Chips
            items={related.data}
            renderLabel={(tag) => `${tagName(tag)} · ${tag.occurrence_count ?? ''}`}
            renderKey={(tag) => tagSlug(tag)}
            active={(tag) => tagSlug(tag) === tagId}
            onClick={(tag) => go(`/tags/${encodeURIComponent(tagSlug(tag))}?name=${encodeURIComponent(tagName(tag))}`)}
          />
        )}
        {!related.loading && !related.data?.length && (
          <p className="muted">Sin etiquetas relacionadas para <span className="mono">{tagId}</span>.</p>
        )}
      </Section>

      <Section title="Pines con esta etiqueta" subtitle="Los 10 más recientes (RF-12)">
        <AsyncSection loading={pins.loading} error={pins.error} onRetry={pins.retry}>
          {pins.data?.length ? (
            <PinGrid pins={pins.data} />
          ) : (
            <EmptyState title="Sin pines para esta etiqueta" hint="Prueba con otro nombre, por ejemplo “Animals”." />
          )}
        </AsyncSection>
      </Section>
    </div>
  )
}
