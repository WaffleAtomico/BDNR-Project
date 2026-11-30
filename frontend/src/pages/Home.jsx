import { DEMO, getLargestPins, getRecentPins, getRecommendedPins, getTopSavedPins } from '../api/client.js'
import { useAsync } from '../hooks.js'
import { PinGrid } from '../components/PinCard.jsx'
import { AsyncSection, EmptyState, Section, SkeletonGrid } from '../components/ui.jsx'

export default function Home() {
  const recommended = useAsync(() => getRecommendedPins(DEMO.dgraphUser, 30), [])
  const recent = useAsync(getRecentPins, [])
  const popular = useAsync(getTopSavedPins, [])
  const largest = useAsync(getLargestPins, [])

  return (
    <div className="page">
      <div className="hero">
        <h1>Ideas para tu próximo tablero</h1>
        <p className="muted">Pines recomendados a partir de tus intereses, actividad y amigos.</p>
      </div>

      <Section title="Para ti" subtitle="Recomendaciones del grafo de intereses (RF-17)">
        <AsyncSection loading={recommended.loading} error={recommended.error} onRetry={recommended.retry}>
          {recommended.data?.length ? (
            <PinGrid pins={recommended.data} />
          ) : (
            <EmptyState title="Aún no hay recomendaciones" hint="Sigue algunos tableros para mejorar tu feed." />
          )}
        </AsyncSection>
      </Section>

      <Section title="Recientes" subtitle="Lo último publicado (RF-15)">
        <AsyncSection loading={recent.loading} error={recent.error} onRetry={recent.retry}>
          {recent.data?.length ? (
            <PinGrid pins={recent.data} />
          ) : (
            <EmptyState title="Sin pines recientes" hint="Cuando se publiquen pines aparecerán aquí." />
          )}
        </AsyncSection>
      </Section>

      <Section title="Populares" subtitle="Los más guardados (RF-10)">
        <AsyncSection
          loading={popular.loading}
          error={popular.error}
          onRetry={popular.retry}
          skeleton={<SkeletonGrid count={5} />}
        >
          {popular.data?.length ? (
            <PinGrid pins={popular.data} />
          ) : (
            <EmptyState title="Todavía nadie ha guardado nada" />
          )}
        </AsyncSection>
      </Section>

      <Section title="Archivos más pesados" subtitle="Pines con mayor tamaño (RF-11)">
        <AsyncSection
          loading={largest.loading}
          error={largest.error}
          onRetry={largest.retry}
          skeleton={<SkeletonGrid count={3} />}
        >
          {largest.data?.length ? (
            <PinGrid pins={largest.data} />
          ) : (
            <EmptyState
              icon="📦"
              title="Sin tamaños registrados"
              hint="El conjunto de datos actual no incluye tamaño de archivo."
            />
          )}
        </AsyncSection>
      </Section>
    </div>
  )
}
