import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Modal from './Modal.jsx'
import SmartImage from './SmartImage.jsx'
import Avatar from './Avatar.jsx'
import { AsyncBlock, SkeletonList } from './States.jsx'
import { useAsync } from '../lib/useAsync.js'
import { normalizePin, formatDate, newId } from '../lib/normalize.js'
import { DEMO_USER, createComment, getPinComments, getPinHierarchy, getPinsByIds, track } from '../api/client.js'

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
  return (
    <AsyncBlock
      res={res}
      feature="Jerarquía de etiquetas (Dgraph)"
      unavailable={<p className="muted small">🚧 Jerarquía no disponible: el backend no expone /dgraph/pins/{'{pin_id}'}/hierarchy.</p>}
      skeleton={<div className="skeleton line" />}
      isEmpty={(d) => !d?.hierarchies?.length}
      empty={<p className="muted small">Sin jerarquía de etiquetas.</p>}
    >
      {(d) => (
        <div className="stack tight">
          {d.hierarchies.map((h, i) => (
            <nav key={i} className="breadcrumbs" aria-label="Jerarquía">
              {(h.tags || []).map((t, j) => (
                <span key={t.tag_id}>
                  {j > 0 && <span className="sep">›</span>}
                  <Link to={`/explore?tag=${encodeURIComponent(t.name)}`} onClick={onNavigate}>
                    {t.name}
                  </Link>
                </span>
              ))}
            </nav>
          ))}
        </div>
      )}
    </AsyncBlock>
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
        empty={<p className="muted small">Todavía no hay comentarios. ¡Sé el primero!</p>}
      >
        {(list) => (
          <ul className="comment-list">
            {list.map((c) => (
              <li key={c.comment_id}>
                <Avatar name={c.user_id === DEMO_USER.id ? DEMO_USER.username : c.user_id} size={32} />
                <div>
                  <div className="small">
                    <strong>{c.user_id === DEMO_USER.id ? DEMO_USER.username : `usuario ${c.user_id}`}</strong>{' '}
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
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Añade un comentario" maxLength={500} />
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

  return (
    <Modal onClose={onClose} wide>
      <div className="pin-detail">
        <div className="pin-detail-media">
          <SmartImage key={pin.image || 'none'} src={pin.image} alt={pin.title} ratio={1.25} loading={full.loading && !pin.image} />
        </div>
        <div className="pin-detail-body">
          <div className="pin-actions">
            <button className="btn" disabled title="Próximamente">
              ♡ Me gusta
            </button>
            <button className="btn" disabled title="Próximamente: no hay endpoint para guardar en tablero">
              Guardar en tablero
            </button>
            {pin.image && (
              <a className="btn ghost" href={pin.image} target="_blank" rel="noreferrer">
                Abrir imagen
              </a>
            )}
          </div>
          {full.loading && !pin.title ? (
            <SkeletonList count={2} />
          ) : (
            <>
              <h1 className="pin-detail-title">{pin.title || 'Pin sin título'}</h1>
              {full.error && <p className="form-error small">No se pudo cargar el detalle completo: {full.error.message}</p>}
              {!full.loading && !fetched && !full.error && (
                <p className="muted small">Este pin no existe en MongoDB (sólo datos parciales).</p>
              )}
              {pin.description && <p className="pin-desc">{pin.description}</p>}
            </>
          )}
          <div className="author-row">
            <Avatar name={pin.authorId === DEMO_USER.id ? DEMO_USER.username : pin.authorId || '?'} size={36} />
            <div>
              <div>
                <strong>{pin.authorId === DEMO_USER.id ? DEMO_USER.username : pin.authorId ? `usuario ${pin.authorId}` : 'Autor desconocido'}</strong>
              </div>
              <div className="muted small">{formatDate(pin.createdAt)}</div>
            </div>
            <button className="btn" disabled title="Próximamente">
              Seguir
            </button>
          </div>
          <div className="meta-label">Jerarquía</div>
          <Breadcrumbs pinId={id} onNavigate={onClose} />
          {pin.tags?.length > 0 && (
            <>
              <div className="meta-label">Etiquetas</div>
              <div className="chips">
                {pin.tags.map((t) => (
                  <Link key={t} className="chip link" to={`/explore?tag=${encodeURIComponent(t)}`} onClick={onClose}>
                    {t}
                  </Link>
                ))}
              </div>
            </>
          )}
          <div className="muted small">ID: {id}</div>
          <Comments pinId={id} />
        </div>
      </div>
    </Modal>
  )
}

