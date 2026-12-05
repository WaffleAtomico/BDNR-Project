import { useEffect, useState } from 'react'
import { Bookmark, Heart } from 'lucide-react'
import { DEMO_USER, getPinReactions, setPinReaction, track } from '../api/client.js'

// Like/save de un pin. El estado vive en Cassandra (reactions_by_pin).
export default function ReactionButtons({ pinId, compact = false }) {
  const [state, setState] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    getPinReactions(pinId, DEMO_USER.id)
      .then((r) => alive && setState(r))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [pinId])

  async function toggle(field) {
    if (!state || busy) return
    const previous = state
    const countField = field === 'liked' ? 'likes' : 'saves'
    const next = { ...state, [field]: !state[field] }
    next[countField] += next[field] ? 1 : -1
    setState(next)
    setBusy(true)
    try {
      const saved = await setPinReaction(pinId, DEMO_USER.id, { [field]: next[field] })
      setState(saved)
      track('click', 'post', pinId, { action: field === 'liked' ? 'like' : 'save' })
    } catch {
      setState(previous)
    } finally {
      setBusy(false)
    }
  }

  const shown = (n) => (n > 0 ? n : '')

  return (
    <div className={`reactions ${compact ? 'compact' : ''}`} onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        className={`reaction ${state?.liked ? 'active' : ''}`}
        onClick={() => toggle('liked')}
        disabled={!state}
        aria-pressed={!!state?.liked}
        aria-label={state?.liked ? 'Quitar me gusta' : 'Me gusta'}
      >
        <Heart size={compact ? 15 : 18} fill={state?.liked ? 'currentColor' : 'none'} aria-hidden="true" />
        {shown(state?.likes ?? 0)}
      </button>
      <button
        type="button"
        className={`reaction ${state?.saved ? 'active' : ''}`}
        onClick={() => toggle('saved')}
        disabled={!state}
        aria-pressed={!!state?.saved}
        aria-label={state?.saved ? 'Quitar guardado' : 'Guardar'}
      >
        <Bookmark size={compact ? 15 : 18} fill={state?.saved ? 'currentColor' : 'none'} aria-hidden="true" />
        {shown(state?.saves ?? 0)}
      </button>
    </div>
  )
}
