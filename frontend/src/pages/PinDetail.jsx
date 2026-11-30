import { useState } from 'react'
import {
  DEMO,
  addComment,
  asList,
  getPinComments,
  getPinHierarchy,
  getPinsByIds,
  pinId,
  pinImage,
  pinTitle,
} from '../api/client.js'
import { useAsync } from '../hooks.js'
import { formatDate, formatNumber } from '../format.js'
import PinImage from '../components/PinImage.jsx'
import { EmptyState, ErrorState, Spinner } from '../components/ui.jsx'

export default function PinDetail({ pinId: id }) {
  const pin = useAsync(async () => {
    const list = asList(await getPinsByIds([id]))
    if (!list.length) throw new Error('No se encontró el pin en MongoDB.')
    return list[0]
  }, [id])
  const comments = useAsync(async () => asList(await getPinComments(id)), [id])
  const hierarchy = useAsync(async () => {
    try {
      return await getPinHierarchy(id)
    } catch {
      return null
    }
  }, [id])

  const [text, setText] = useState('')
  const [posting, setPosting] = useState(false)
  const [postError, setPostError] = useState(null)

  async function submitComment(e) {
    e.preventDefault()
    if (!text.trim()) return
    setPosting(true)
    setPostError(null)
    try {
      await addComment({
        comment_id: crypto.randomUUID(),
        pin_id: id,
        user_id: DEMO.mongoUser,
        text: text.trim(),
        created_at: new Date().toISOString(),
      })
      setText('')
      comments.retry()
    } catch (err) {
      setPostError(err)
    } finally {
      setPosting(false)
    }
  }

  if (pin.loading) return <div className="pin-detail"><Spinner label="Cargando pin…" /></div>
  if (pin.error) return <div className="pin-detail"><ErrorState error={pin.error} onRetry={pin.retry} /></div>

  const data = pin.data
  const paths = hierarchy.data?.hierarchies || []
  const commentList = comments.data || []

  return (
    <article className="pin-detail">
      <div className="pin-detail-media">
        <PinImage src={pinImage(data)} alt={pinTitle(data)} ratio="ratio-1" />
      </div>

      <div className="pin-detail-body">
        <div className="pin-actions">
          <button className="btn btn-ghost" disabled title="Próximamente">Guardar</button>
          <button className="btn btn-ghost" disabled title="Próximamente">Me gusta</button>
          <button className="btn btn-ghost" disabled title="Próximamente">Seguir</button>
        </div>

        {paths.length > 0 && (
          <div className="breadcrumbs">
            {paths[0].tags?.map((tag, i) => (
              <span key={tag.tag_id || i}>
                {i > 0 && <span className="sep">›</span>}
                <a className="breadcrumb" href={`#/tags/${encodeURIComponent(tag.tag_id)}?name=${encodeURIComponent(tag.name)}`}>
                  {tag.name}
                </a>
              </span>
            ))}
          </div>
        )}

        <h1>{pinTitle(data)}</h1>
        {data.description && <p>{data.description}</p>}

        <dl className="meta-grid">
          <div><dt>Autor</dt><dd>{data.author_id || '—'}</dd></div>
          <div><dt>Guardados</dt><dd>{formatNumber(data.save_count)}</dd></div>
          <div><dt>Publicado</dt><dd>{formatDate(data.created_at) || '—'}</dd></div>
          <div><dt>ID</dt><dd className="mono">{pinId(data)}</dd></div>
        </dl>

        {!!data.tags?.length && (
          <div className="chips">
            {data.tags.map((tag) => (
              <a className="chip" key={tag} href={`#/tags/${encodeURIComponent(tag.toLowerCase())}?name=${encodeURIComponent(tag)}`}>
                {tag}
              </a>
            ))}
          </div>
        )}

        <section className="comments">
          <h2>Comentarios {comments.data ? `(${commentList.length})` : ''}</h2>

          {comments.loading && <Spinner label="Cargando comentarios…" />}
          {comments.error && <ErrorState error={comments.error} onRetry={comments.retry} />}
          {!comments.loading && !comments.error && commentList.length === 0 && (
            <EmptyState icon="💬" title="Sin comentarios" hint="Sé la primera persona en comentar." />
          )}
          {commentList.length > 0 && (
            <ul className="comment-list">
              {commentList.map((comment) => (
                <li key={comment.comment_id}>
                  <div className="comment-head">
                    <strong>{comment.user_id}</strong>
                    <span className="muted">{formatDate(comment.created_at)}</span>
                  </div>
                  <p>{comment.text}</p>
                </li>
              ))}
            </ul>
          )}

          <form className="comment-form" onSubmit={submitComment}>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Agrega un comentario…"
              rows={2}
              maxLength={500}
              aria-label="Nuevo comentario"
            />
            {postError && <p className="form-error">{postError.message}</p>}
            <button className="btn btn-primary" disabled={posting || !text.trim()}>
              {posting ? 'Enviando…' : 'Comentar'}
            </button>
          </form>
        </section>
      </div>
    </article>
  )
}
