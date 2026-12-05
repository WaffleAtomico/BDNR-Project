import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, ExternalLink } from 'lucide-react'
import Modal from './Modal.jsx'
import SmartImage from './SmartImage.jsx'
import Avatar from './Avatar.jsx'
import ReactionButtons from './ReactionButtons.jsx'
import { AsyncBlock, SkeletonList } from './States.jsx'
import { useAsync } from '../lib/useAsync.js'
import { normalizePin, formatDate, newId } from '../lib/normalize.js'
import { DEMO_USER, createComment, getPinComments, getPinHierarchy, getPinsByIds, once, recordCategories, recordInteraction, track } from '../api/client.js'

const PinModalCtx = createContext({ openPin: () => {} })
export const usePinModal = () => useContext(PinModalCtx)

export function PinModalProvider({ children }) {
  const [pin, setPin] = useState(null)
  const openPin = useCallback((p) => setPin(typeof p === 'string' ? { id: p } : p), [])
  const close = useCallback(() => setPin(null), [])
  return (
    <PinModalCtx.Provider value={{ openPin }}>
      {children}
      {pin && <PinDetail key={pin.id} initial={pin} onClose={close} />}
    </PinModalCtx.Provider>
  )
}

function Breadcrumbs({ pinId, onNavigate }) {
  const res = useAsync(() => getPinHierarchy(pinId), [pinId])
  const tags = res.data?.hierarchies?.[0]?.tags || []
  if (!tags.length) return null
  return (
    <nav className="breadcrumbs" aria-label="Jerarquía">
      {tags.map((t, j) => (
        <span key={t.tag_id}>
          {j > 0 && <ChevronRight className="sep" size={13} aria-hidden="true" />}
          <Link to={`/explore?tag=${encodeURIComponent(t.name)}`} onClick={onNavigate}>
            {t.name}
          </Link>
        </span>
      ))}
    </nav>
  )
}

function Comments({ pinId }) {
  const res = useAsync(() => getPinComments(pinId), [pinId])
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [err, setErr] = useState(null)

  async function submit(e) {
    e.preventDefault()
    const value = text.trim()
    if (!value) return
    setSending(true)
    setErr(null)
    const comment = {
      comment_id: newId(),
      pin_id: pinId,
      user_id: DEMO_USER.id,
      text: value,
      created_at: new Date().toISOString(),
    }
    try {
      await createComment(comment)
      res.setData([comment, ...(res.data || [])])
      setText('')
      track('click', 'post', pinId, { action: 'comment' })
    } catch (e2) {
      setErr(e2.message)
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="comments">
      <h3>Comentarios {res.data?.length ? <span className="muted">({res.data.length})</span> : null}</h3>
      <AsyncBlock
        res={res}
        feature="Comentarios"
        skeleton={<SkeletonList count={3} />}
        empty={<p className="muted small">Todavía no hay comentarios.</p>}
      >
        {(list) => (
          <ul className="comment-list">
            {list.map((c) => (
              <li key={c.comment_id}>
                <Avatar name={c.user_id === DEMO_USER.id ? DEMO_USER.username : 'Usuario'} size={32} />
                <div>
                  <div className="small">
                    <strong>{c.user_id === DEMO_USER.id ? DEMO_USER.username : 'Usuario'}</strong>{' '}
                    <span className="muted">{formatDate(c.created_at)}</span>
                  </div>
                  <div>{c.text}</div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </AsyncBlock>
      <form className="comment-form" onSubmit={submit}>
        <Avatar name={DEMO_USER.username} size={32} />
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Añade un comentario" maxLength={500} aria-label="Nuevo comentario" />
        <button className="btn primary" disabled={sending || !text.trim()}>
          {sending ? 'Enviando…' : 'Publicar'}
        </button>
      </form>
      {err && <p className="form-error">No se pudo publicar: {err}</p>}
    </div>
  )
}

function PinDetail({ initial, onClose }) {
  const id = initial.id
  const full = useAsync(() => getPinsByIds([id]), [id])
  useEffect(() => {
    track('view', 'post', id, { source: 'pin_modal' })
  }, [id])

  const fetched = full.data?.[0] ? normalizePin(full.data[0]) : null
  const pin = { ...initial, ...(fetched || {}), image: fetched?.image || initial.image }
  // Cuando ya conocemos etiquetas y autor: interés por categoría (nivel 2) y vista en la actividad del autor
  useEffect(() => {
    if (!fetched || !once(`pin-open|${id}`)) return
    recordCategories(fetched.tags, 2)
    recordInteraction(id, fetched.authorId, 'view')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetched?.id])
  const author = pin.authorId === DEMO_USER.id ? DEMO_USER.username : pin.authorName || 'Usuario'

  return (
    <Modal onClose={onClose} wide>
      <div className="pin-detail">
        <div className="pin-detail-media">
          <SmartImage key={pin.image || 'none'} src={pin.image} alt={pin.title} ratio={1.25} loading={full.loading && !pin.image} />
        </div>
        <div className="pin-detail-body">
          <div className="pin-actions">
            <ReactionButtons pinId={id} tags={pin.tags} authorId={pin.authorId} />
            {pin.image && (
              <a className="btn ghost" href={pin.image} target="_blank" rel="noreferrer">
                Abrir imagen <ExternalLink size={15} aria-hidden="true" />
              </a>
            )}
          </div>
          {full.loading && !pin.title ? (
            <SkeletonList count={2} />
          ) : (
            <>
              <h1 className="pin-detail-title">{pin.title || 'Pin sin título'}</h1>
              {full.error && <p className="form-error small">No se pudo cargar el detalle completo.</p>}
              {!full.loading && !fetched && !full.error && <p className="muted small">Este pin no tiene información completa.</p>}
              {pin.description && <p className="pin-desc">{pin.description}</p>}
            </>
          )}
          <div className="author-row">
            <Avatar name={author} size={36} />
            <div>
              <strong>{author}</strong>
              <div className="muted small">{formatDate(pin.createdAt)}</div>
            </div>
          </div>
          <Breadcrumbs pinId={id} onNavigate={onClose} />
          {pin.tags?.length > 0 && (
            <div className="chips">
              {pin.tags.map((t) => (
                <Link key={t} className="chip link" to={`/explore?tag=${encodeURIComponent(t)}`} onClick={onClose}>
                  {t}
                </Link>
              ))}
            </div>
          )}
          <Comments pinId={id} />
        </div>
      </div>
    </Modal>
  )
}
