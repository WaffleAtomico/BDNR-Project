import { useEffect, useRef, useState } from 'react'

export function Skeleton({ className = '' }) {
  return <div className={`skeleton ${className}`} aria-hidden="true" />
}

export function SkeletonGrid({ count = 8 }) {
  return (
    <div className="pin-grid">
      {Array.from({ length: count }, (_, i) => (
        <div className="pin-card" key={i}>
          <Skeleton className={`pin-media ratio-${i % 3}`} />
          <div className="pin-caption">
            <Skeleton className="line w-70" />
            <Skeleton className="line w-40" />
          </div>
        </div>
      ))}
    </div>
  )
}

export function Spinner({ label = 'Cargando…' }) {
  return (
    <div className="spinner" role="status">
      <span className="spinner-dot" />
      <span>{label}</span>
    </div>
  )
}

export function EmptyState({ icon = '📌', title, hint }) {
  return (
    <div className="state">
      <div className="state-icon" aria-hidden="true">{icon}</div>
      <h3>{title}</h3>
      {hint && <p>{hint}</p>}
    </div>
  )
}

export function ErrorState({ error, onRetry }) {
  return (
    <div className="state state-error">
      <div className="state-icon" aria-hidden="true">⚠️</div>
      <h3>Algo salió mal</h3>
      <p>{error?.message || 'No se pudieron cargar los datos.'}</p>
      {onRetry && (
        <button className="btn" onClick={onRetry}>
          Reintentar
        </button>
      )}
    </div>
  )
}

export function AsyncSection({ loading, error, onRetry, skeleton = <SkeletonGrid count={6} />, children }) {
  if (loading) return skeleton
  if (error) return <ErrorState error={error} onRetry={onRetry} />
  return children
}

export function Section({ title, subtitle, action, children }) {
  return (
    <section className="section">
      <div className="section-head">
        <div>
          <h2>{title}</h2>
          {subtitle && <p className="muted">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

export function Modal({ title, onClose, children, wide = false }) {
  const ref = useRef(null)
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    ref.current?.focus()
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = previous
    }
  }, [onClose])

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className={`modal ${wide ? 'modal-wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        ref={ref}
      >
        <button className="modal-close" onClick={onClose} aria-label="Cerrar">
          ✕
        </button>
        {children}
      </div>
    </div>
  )
}

export function Chips({ items, renderLabel = (item) => item, renderKey = (item, i) => i, onClick, active }) {
  if (!items?.length) return null
  return (
    <div className="chips">
      {items.map((item, i) =>
        onClick ? (
          <button
            key={renderKey(item, i)}
            className={`chip chip-button ${active?.(item) ? 'chip-active' : ''}`}
            onClick={() => onClick(item)}
          >
            {renderLabel(item)}
          </button>
        ) : (
          <span className="chip" key={renderKey(item, i)}>
            {renderLabel(item)}
          </span>
        ),
      )}
    </div>
  )
}
