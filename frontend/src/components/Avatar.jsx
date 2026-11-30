import { initials } from '../lib/normalize.js'

const COLORS = ['#e60023', '#0074e8', '#008753', '#b35d00', '#7b2cbf', '#d6336c']

export default function Avatar({ name = '?', size = 40, src }) {
  let h = 0
  for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) >>> 0
  if (src) {
    return <img className="avatar" src={src} alt={name} style={{ width: size, height: size }} referrerPolicy="no-referrer" />
  }
  return (
    <div className="avatar" style={{ width: size, height: size, background: COLORS[h % COLORS.length], fontSize: size * 0.38 }}>
      {initials(String(name))}
    </div>
  )
}
