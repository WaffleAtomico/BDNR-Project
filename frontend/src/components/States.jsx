// Estados reutilizables: skeleton, vacío, error, no disponible
export function SkeletonGrid({ count = 10 }) {
  const ratios = [1.3, 1, 1.5, 0.9, 1.2]
  return (
    <div className="masonry">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="masonry-item">
          <div className="skeleton rounded" style={{ aspectRatio: `1 / ${ratios[i % ratios.length]}` }} />
          <div className="skeleton line" />
        </div>
      ))}
    </div>
  )
}

export function SkeletonList({ count = 4 }) {
  return (
    <div className="stack">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="skeleton line wide" />
      ))}
    </div>
  )
}

export function EmptyState({ title = 'No hay nada aquí todavía', text, icon = '📭', children }) {
  return (
    <div className="state empty">
      <div className="state-icon">{icon}</div>
      <strong>{title}</strong>
      {text && <p>{text}</p>}
      {children}
    </div>
  )
}

export function UnavailableState({ feature = 'Esta función', path }) {
  return (
    <div className="state unavailable">
      <div className="state-icon">🚧</div>
      <strong>{feature}: no disponible</strong>
      <p>
        El backend todavía no expone este endpoint
        {path ? (
          <>
            {' '}
            (<code>{path.replace(/\?.*$/, '')}</code>)
          </>
        ) : null}
        .
      </p>
    </div>
  )
}

export function ErrorState({ error, onRetry }) {
  const status = error?.status
  return (
    <div className="state error">
      <div className="state-icon">⚠️</div>
      <strong>{status === 0 ? 'Sin conexión con el backend' : `Error al cargar${status ? ` (${status})` : ''}`}</strong>
      <p className="err-detail">{error?.message || String(error)}</p>
      {onRetry && (
        <button className="btn" onClick={onRetry}>
          Reintentar
        </button>
      )}
    </div>
  )
}

// Envuelve un recurso de useAsync y elige el estado correcto
export function AsyncBlock({ res, feature, skeleton = <SkeletonList />, isEmpty, empty, unavailable, children }) {
  if (res.loading) return skeleton
  if (res.error) {
    if (res.error.routeMissing) return unavailable || <UnavailableState feature={feature} path={res.error.path} />
    return <ErrorState error={res.error} onRetry={res.reload} />
  }
  const emptyNow = isEmpty ? isEmpty(res.data) : !res.data || (Array.isArray(res.data) && res.data.length === 0)
  if (emptyNow) return empty || <EmptyState />
  return children(res.data)
}
