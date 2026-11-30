import PinImage, { RATIOS } from './PinImage.jsx'
import { pinId, pinImage, pinTitle } from '../api/client.js'

export function PinCard({ pin, index = 0, badge }) {
  const id = pinId(pin)
  const href = id ? `#/pin/${encodeURIComponent(id)}` : undefined
  return (
    <a className="pin-card" href={href} aria-label={pinTitle(pin)}>
      <PinImage src={pinImage(pin)} alt={pinTitle(pin)} ratio={RATIOS[index % RATIOS.length]} />
      {badge && <span className="pin-badge">{badge}</span>}
      <div className="pin-overlay">
        <span className="pin-overlay-title">{pinTitle(pin)}</span>
        {pin.tag_name && <span className="pin-overlay-tag">{pin.tag_name}</span>}
      </div>
      <div className="pin-caption">
        <strong>{pinTitle(pin)}</strong>
        {(pin.save_count != null || pin.description) && (
          <span className="muted">
            {pin.save_count != null ? `${pin.save_count} guardados` : pin.description}
          </span>
        )}
      </div>
    </a>
  )
}

export function PinGrid({ pins, badgeFor }) {
  return (
    <div className="pin-grid">
      {pins.map((pin, i) => (
        <PinCard key={`${pinId(pin) || 'pin'}-${i}`} pin={pin} index={i} badge={badgeFor?.(pin)} />
      ))}
    </div>
  )
}
