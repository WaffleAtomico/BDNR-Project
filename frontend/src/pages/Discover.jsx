import { DEMO, asList, getDiscoverPins, getPinsByIds, pinId } from '../api/client.js'
import { useAsync } from '../hooks.js'
import { PinGrid } from '../components/PinCard.jsx'
import { AsyncSection, EmptyState, Section } from '../components/ui.jsx'

export default function Discover() {
  const discover = useAsync(async () => {
    const found = asList(await getDiscoverPins(DEMO.dgraphUser, 3, 20))
    const ids = found.map(pinId).filter(Boolean)
    let byId = new Map()
    if (ids.length) {
      try {
        byId = new Map(asList(await getPinsByIds(ids)).map((pin) => [pinId(pin), pin]))
      } catch {
        // Hydration is best-effort: Dgraph cards still render with a fallback image.
      }
    }
    return found.map((pin) => ({ ...pin, ...(byId.get(pinId(pin)) || {}) }))
  }, [])

  return (
    <div className="page">
      <div className="hero">
        <h1>Descubre algo nuevo</h1>
        <p className="muted">Pines conectados a tus intereses por al menos 3 saltos en el grafo (RF-23).</p>
      </div>

      <Section title="Lejos de tu burbuja">
        <AsyncSection loading={discover.loading} error={discover.error} onRetry={discover.retry}>
          {discover.data?.length ? (
            <PinGrid pins={discover.data} badgeFor={(pin) => (pin.distance_hops ? `${pin.distance_hops} saltos` : null)} />
          ) : (
            <EmptyState title="Nada nuevo por aquí" hint="Explora algunas etiquetas para ampliar tu grafo." />
          )}
        </AsyncSection>
      </Section>
    </div>
  )
}
