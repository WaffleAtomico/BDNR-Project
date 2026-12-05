import SmartImage from './SmartImage.jsx'
import ReactionButtons from './ReactionButtons.jsx'
import { ratioFor } from '../lib/normalize.js'
import { usePinModal } from './PinModal.jsx'

export default function PinCard({ pin, meta }) {
  const { openPin } = usePinModal()
  return (
    <div className="masonry-item pin-card">
      <button
        type="button"
        className="pin-media"
        onClick={() => openPin(pin)}
        aria-label={pin.title ? `Abrir ${pin.title}` : 'Abrir pin'}
      >
        <SmartImage src={pin.image} alt={pin.title} ratio={ratioFor(pin.id)} />
        <div className="pin-overlay">
          <span className="overlay-meta">{meta || pin.title || 'Ver pin'}</span>
        </div>
      </button>
      {pin.title && (
        <div className="pin-title" title={pin.title}>
          {pin.title}
        </div>
      )}
      <ReactionButtons pinId={pin.id} tags={pin.tags} authorId={pin.authorId} compact />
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
