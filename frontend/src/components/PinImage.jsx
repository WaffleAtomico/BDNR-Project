import { useEffect, useState } from 'react'

export const RATIOS = ['ratio-0', 'ratio-1', 'ratio-2']

export default function PinImage({ src, alt = '', ratio = 'ratio-0' }) {
  const [status, setStatus] = useState(src ? 'loading' : 'error')

  useEffect(() => {
    setStatus(src ? 'loading' : 'error')
  }, [src])

  return (
    <div className={`pin-media ${ratio}`}>
      {status === 'loading' && <div className="skeleton pin-media-fill" aria-hidden="true" />}
      {status === 'error' ? (
        <div className="pin-media-fallback" role="img" aria-label={`${alt || 'Imagen'} no disponible`}>
          <span aria-hidden="true">🖼️</span>
          <small>Imagen no disponible</small>
        </div>
      ) : (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          onLoad={() => setStatus('ok')}
          onError={() => setStatus('error')}
          className={status === 'ok' ? 'is-loaded' : ''}
        />
      )}
    </div>
  )
}
