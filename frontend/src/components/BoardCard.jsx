import { Link } from 'react-router-dom'
import SmartImage from './SmartImage.jsx'
import { useAsync } from '../lib/useAsync.js'
import { getPinsByTag } from '../api/client.js'
import { normalizePins } from '../lib/normalize.js'

// Portada: no hay endpoint "pines del tablero", así que usamos pines de su primera etiqueta
export default function BoardCard({ board, to, footer }) {
  const title = board.title || board.board_name || 'Tablero'
  const tag = board.tags?.[0]
  const cover = useAsync(() => (tag ? getPinsByTag(tag) : []), [tag])
  const imgs = normalizePins(cover.data || [])
    .map((p) => p.image)
    .filter(Boolean)
  const body = (
    <>
      <div className="board-cover">
        <SmartImage key={imgs[0] || 'a'} src={imgs[0]} loading={cover.loading} ratio={1} rounded={false} className="big" />
        <div className="board-cover-side">
          <SmartImage key={imgs[1] || 'b'} src={imgs[1]} loading={cover.loading} ratio={1} rounded={false} />
          <SmartImage key={imgs[2] || 'c'} src={imgs[2]} loading={cover.loading} ratio={1} rounded={false} />
        </div>
      </div>
      <div className="board-title">{title}</div>
      {board.tags?.length > 0 && <div className="muted small">{board.tags.length} etiquetas</div>}
      {footer}
    </>
  )
  return to ? (
    <Link to={to} state={{ board }} className="board-card">
      {body}
    </Link>
  ) : (
    <div className="board-card">{body}</div>
  )
}
