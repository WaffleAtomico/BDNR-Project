import { useState } from 'react'
import SmartImage from './SmartImage.jsx'
import { ratioFor } from '../lib/normalize.js'
import { usePinModal } from './PinModal.jsx'

export default function PinCard({ pin, meta }) {
  const { openPin } = usePinModal()
  const [saved, setSaved] = useState(false) // sólo estado local: no hay endpoint "guardar"
  return (
    <div className="masonry-item pin-card">
      <div
        className="pin-media"
        role="button"
        tabIndex={0}
        onClick={() => openPin(pin)}
        onKeyDown={(e) => e.key === 'Enter' && openPin(pin)}
      >
        <SmartImage src={pin.image} alt={pin.title} ratio={ratioFor(pin.id)} />
        <div className="pin-overlay">
          <button
            className={`btn save ${saved ? 'saved' : ''}`}
            title="Guardado sólo local (sin endpoint en el backend)"
            onClick={(e) => {
              e.stopPropagation()
              setSaved((s) => !s)
            }}
          >
            {saved ? 'Guardado' : 'Guardar'}
          </button>
          {meta && <span className="overlay-meta">{meta}</span>}
        </div>
      </div>
      {pin.title && (
        <div className="pin-title" title={pin.title}>
          {pin.title}
        </div>
      )}
      {pin.tags?.length > 0 && (
        <div className="chips small">
          {pin.tags.slice(0, 2).map((t) => (
            <span key={t} className="chip">
              {t}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
