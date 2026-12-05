import { Link } from 'react-router-dom'
import { Bookmark, Eye, FolderOpen, FolderPlus, Heart, HeartOff, MessageCircle, MousePointerClick, Search } from 'lucide-react'
import SmartImage from './SmartImage.jsx'
import { usePinModal } from './PinModal.jsx'
import { useAsync } from '../lib/useAsync.js'
import { normalizePin } from '../lib/normalize.js'
import { timeAgo } from '../lib/activity.js'
import { getPinsByIds } from '../api/client.js'

const KINDS = {
  view: { icon: Eye, verb: 'Viste' },
  like: { icon: Heart, verb: 'Te gustó' },
  unlike: { icon: HeartOff, verb: 'Quitaste el me gusta de' },
  save: { icon: Bookmark, verb: 'Guardaste' },
  unsave: { icon: Bookmark, verb: 'Quitaste de guardados' },
  comment: { icon: MessageCircle, verb: 'Comentaste en' },
  click: { icon: MousePointerClick, verb: 'Abriste' },
  search: { icon: Search, verb: 'Buscaste' },
  board_create: { icon: FolderPlus, verb: 'Creaste el tablero' },
  board_view: { icon: FolderOpen, verb: 'Visitaste el tablero' },
}

// Completa título e imagen de los pines (máx. 20 por la API de MongoDB)
function usePinLookup(items) {
  const ids = [...new Set(items.map((i) => i.pinId).filter((id) => id && /^\d+$/.test(id)))].slice(0, 20)
  const key = ids.join(',')
  const res = useAsync(async () => (ids.length ? getPinsByIds(ids) : []), [key])
  const map = new Map((res.data || []).map((p) => [String(p.pin_id), normalizePin(p)]))
  return { map, loading: res.loading }
}

export default function ActivityFeed({ items }) {
  const { openPin } = usePinModal()
  const { map, loading } = usePinLookup(items)

  return (
    <ul className="activity-list">
      {items.map((it) => {
        const k = KINDS[it.kind] || { icon: MousePointerClick, verb: it.kind }
        const Icon = k.icon
        const pin = it.pinId ? map.get(it.pinId) : null
        let target = null
        if (it.query) {
          target = (
            <Link to={`/explore?tag=${encodeURIComponent(it.query)}`} className="activity-target">
              “{it.query}”
            </Link>
          )
        } else if (it.boardName) {
          target = (
            <Link to={`/boards/${it.boardId}`} className="activity-target">
              {it.boardName}
            </Link>
          )
        } else if (it.pinId) {
          target = (
            <button type="button" className="activity-target linklike" onClick={() => openPin(pin || { id: it.pinId })}>
              {pin?.title || (loading ? '…' : 'un pin')}
            </button>
          )
        }
        return (
          <li key={it.key} className="activity-row">
            <span className={`activity-icon kind-${it.kind}`}>
              <Icon size={16} aria-hidden="true" />
            </span>
            <div className="activity-text">
              <span>
                {k.verb} {target}
              </span>
              <span className="muted small">{timeAgo(it.date)}</span>
            </div>
            {pin?.image && (
              <button type="button" className="activity-thumb" onClick={() => openPin(pin)} aria-label={`Abrir ${pin.title || 'pin'}`}>
                <SmartImage src={pin.image} alt="" ratio={1} />
              </button>
            )}
          </li>
        )
      })}
    </ul>
  )
}
