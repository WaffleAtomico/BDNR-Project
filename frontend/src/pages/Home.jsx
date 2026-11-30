import { useState } from 'react'
import Section from '../components/Section.jsx'
import PinGrid from '../components/PinGrid.jsx'
import { useAsync } from '../lib/useAsync.js'
import { DEMO_USER, getRecentPins, getRecommendedPins, getTopSavedPins } from '../api/client.js'

const TABS = [
  ['recent', 'Recientes'],
  ['top', 'Populares'],
]

export default function Home() {
  const recommended = useAsync(() => getRecommendedPins(DEMO_USER.id, 20), [])
  const [tab, setTab] = useState('recent')
  const feed = useAsync(() => (tab === 'recent' ? getRecentPins() : getTopSavedPins()), [tab])

  return (
    <>
      <Section
        title="Para ti"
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
          res={recommended}
          feature="Recomendaciones"
          emptyTitle="Sin recomendaciones por ahora"
          metaFor={(p) => p.raw.tag_name}
          skeletonCount={8}
        />
      </Section>

      <Section title="Explorar pines">
        <PinGrid
          res={feed}
          feature="Feed"
          emptyTitle="No hay pines"
          metaFor={tab === 'top' ? (p) => `${p.saveCount ?? 0} guardados` : undefined}
        />
      </Section>
    </>
  )
}
