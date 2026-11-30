import { useState } from 'react'
import Section from '../components/Section.jsx'
import { Masonry } from '../components/PinGrid.jsx'
import { AsyncBlock, EmptyState, SkeletonGrid } from '../components/States.jsx'
import { useAsync } from '../lib/useAsync.js'
import { normalizePin } from '../lib/normalize.js'
import { DEMO_USER, getDiscoverPins, getPinsByIds } from '../api/client.js'

// Dgraph devuelve {pin_id,title,distance_hops} sin imagen: se hidrata con /mongodb/pins/by-ids
async function loadDiscover(minHops) {
  const found = (await getDiscoverPins(DEMO_USER.id, { min_hops: minHops, limit: 20 })) || []
  if (!found.length) return []
  let full = []
  try {
    full = await getPinsByIds(found.map((p) => String(p.pin_id)))
  } catch {
    full = []
  }
  const byId = new Map((full || []).map((p) => [String(p.pin_id), p]))
  return found.map((d) => {
    const m = byId.get(String(d.pin_id))
    return normalizePin({ ...(m || {}), ...d, title: d.title || m?.title })
  })
}

export default function Discover() {
  const [minHops, setMinHops] = useState(3)
  const res = useAsync(() => loadDiscover(minHops), [minHops])
  return (
    <>
      <h1 className="page-title">Descubrir</h1>
      <p className="page-sub">Pines lejanos en tu grafo de intereses: sal de tu burbuja.</p>
      <Section
        title="Más allá de tu red"
        source="Dgraph"
        subtitle="Imágenes completadas desde MongoDB"
        actions={
          <div className="chips">
            {[2, 3, 4].map((h) => (
              <button key={h} className={`chip ${minHops === h ? 'active' : ''}`} onClick={() => setMinHops(h)}>
                ≥ {h} saltos
              </button>
            ))}
          </div>
        }
      >
        <AsyncBlock
          res={res}
          feature="Descubrimiento por saltos"
          skeleton={<SkeletonGrid />}
          empty={<EmptyState title="No encontramos pines tan lejanos" text="Prueba con menos saltos." icon="🧭" />}
        >
          {(pins) => <Masonry pins={pins} metaFor={(p) => (p.distanceHops != null ? `${p.distanceHops} saltos` : null)} />}
        </AsyncBlock>
      </Section>
    </>
  )
}
