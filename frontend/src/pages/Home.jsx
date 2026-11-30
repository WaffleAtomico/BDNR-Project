import { useState } from 'react'
import { Link } from 'react-router-dom'
import Section from '../components/Section.jsx'
import PinGrid from '../components/PinGrid.jsx'
import { AsyncBlock } from '../components/States.jsx'
import { useAsync } from '../lib/useAsync.js'
import { DEMO_USER, getLargestPins, getRecentPins, getRecommendedPins, getTopSavedPins, getUserTopTags } from '../api/client.js'

function InterestChips() {
  const res = useAsync(() => getUserTopTags(DEMO_USER.id), [])
  return (
    <AsyncBlock
      res={res}
      feature="Intereses"
      skeleton={<div className="skeleton line" style={{ width: 320 }} />}
      empty={<span className="muted small">Aún no hay intereses para este usuario.</span>}
    >
      {(tags) => (
        <div className="chips">
          {tags.map((t) => (
            <Link key={t.tag} className="chip link" to={`/explore?tag=${encodeURIComponent(t.tag)}`}>
              {t.tag}
              <span className="count">{t.board_count}</span>
            </Link>
          ))}
        </div>
      )}
    </AsyncBlock>
  )
}

const TABS = [
  ['recent', 'Recientes'],
  ['top', 'Más guardados'],
  ['largest', 'Más pesados'],
]

export default function Home() {
  const recommended = useAsync(() => getRecommendedPins(DEMO_USER.id, 20), [])
  const [tab, setTab] = useState('recent')
  const feed = useAsync(() => (tab === 'recent' ? getRecentPins() : tab === 'top' ? getTopSavedPins() : getLargestPins()), [tab])

  return (
    <>
      <Section title={`Hola, ${DEMO_USER.username}`} subtitle="Tus intereses según tus tableros" source="MongoDB">
        <InterestChips />
      </Section>

      <Section title="Para ti" subtitle="Pines recomendados por las etiquetas que sigues" source="Dgraph">
        <PinGrid
          res={recommended}
          feature="Recomendaciones personalizadas"
          emptyTitle="Sin recomendaciones por ahora"
          metaFor={(p) => p.raw.tag_name}
          skeletonCount={5}
        />
      </Section>

      <Section
        title="Inicio"
        source="MongoDB"
        actions={
          <div className="chips">
            {TABS.map(([k, label]) => (
              <button key={k} className={`chip ${tab === k ? 'active' : ''}`} onClick={() => setTab(k)}>
                {label}
              </button>
            ))}
          </div>
        }
      >
        <PinGrid
          res={feed}
          feature="Feed"
          emptyTitle={tab === 'largest' ? 'Todavía no hay pines con tamaño registrado' : 'No hay pines'}
          emptyText={
            tab === 'largest' ? 'Los pines actuales no tienen size_bytes; aparecerán aquí cuando se suban archivos con tamaño.' : undefined
          }
          metaFor={tab === 'top' ? (p) => `${p.saveCount ?? 0} guardados` : undefined}
        />
      </Section>
    </>
  )
}
