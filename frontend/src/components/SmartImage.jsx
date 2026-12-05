import { useState } from 'react'
import { ImageOff } from 'lucide-react'

// Imagen con proporción fija, object-fit: cover, skeleton y placeholder de error
export default function SmartImage({ src, alt = '', ratio = 1, className = '', rounded = true, loading = false }) {
  const [status, setStatus] = useState(src ? 'loading' : 'error')
  const show = loading ? 'loading' : status
  return (
    <div className={`smart-img ${rounded ? 'rounded' : ''} ${className}`} style={{ aspectRatio: `1 / ${ratio}` }}>
      {show === 'loading' && <div className="skeleton fill" />}
      {show === 'error' ? (
        <div className="img-fallback" aria-label="Imagen no disponible">
          <ImageOff size={28} strokeWidth={1.5} aria-hidden="true" />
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
