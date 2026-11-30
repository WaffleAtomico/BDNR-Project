import { useState } from 'react'

// Imagen con proporción fija, object-fit: cover, skeleton y placeholder de error
export default function SmartImage({ src, alt = '', ratio = 1, className = '', rounded = true, loading = false }) {
  const [status, setStatus] = useState(src ? 'loading' : 'error')
  const show = loading ? 'loading' : status
  return (
    <div className={`smart-img ${rounded ? 'rounded' : ''} ${className}`} style={{ aspectRatio: `1 / ${ratio}` }}>
      {show === 'loading' && <div className="skeleton fill" />}
      {show === 'error' ? (
        <div className="img-fallback" aria-label="Imagen no disponible">
          <svg viewBox="0 0 24 24" width="32" height="32" aria-hidden="true">
            <path
              fill="currentColor"
              d="M21 5v14H3V5h18m0-2H3a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h18a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm-7.86 9.14-3 3.87L8 13.14 5 17h14l-4.5-6z"
            />
          </svg>
          <span>Sin imagen</span>
        </div>
      ) : (
        !loading && (
          <img
            src={src}
            alt={alt}
            loading="lazy"
            referrerPolicy="no-referrer"
            onLoad={() => setStatus('ok')}
            onError={() => setStatus('error')}
            style={{ opacity: status === 'ok' ? 1 : 0 }}
          />
        )
      )}
    </div>
  )
}
