import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import Section from '../components/Section.jsx'
import PinGrid from '../components/PinGrid.jsx'
import Modal from '../components/Modal.jsx'
import Avatar from '../components/Avatar.jsx'
import { AsyncBlock, EmptyState, SkeletonList } from '../components/States.jsx'
import { useAsync } from '../lib/useAsync.js'
import { formatDate } from '../lib/normalize.js'
import { DEMO_USER, getCollaboratorSuggestions, getPinsByTag, getUserBoards } from '../api/client.js'

function CollaboratorsModal({ boardId, onClose }) {
  const [minMatches, setMinMatches] = useState(1)
  const res = useAsync(() => getCollaboratorSuggestions(DEMO_USER.id, boardId, { min_matches: minMatches, limit: 10 }), [boardId, minMatches])
  return (
    <Modal onClose={onClose}>
      <h2>Sugerir colaboradores</h2>
      <p className="muted small">Usuarios con etiquetas en común con este tablero (Dgraph).</p>
      <div className="chips" style={{ margin: '12px 0' }}>
        {[1, 2, 3].map((n) => (
          <button key={n} className={`chip ${minMatches === n ? 'active' : ''}`} onClick={() => setMinMatches(n)}>
            ≥ {n} coincidencias
          </button>
        ))}
      </div>
      <AsyncBlock
        res={res}
        feature="Sugerencias de colaboradores"
        skeleton={<SkeletonList count={4} />}
        empty={<EmptyState title="Nadie coincide todavía" icon="🤝" />}
      >
        {(users) => (
          <div>
            {users.map((u) => (
              <div key={u.user_id} className="user-row">
                <Avatar name={u.username || u.user_id} />
                <div>
                  <strong>{u.username || u.user_id}</strong>
                  <div className="muted small">
                    {Array.isArray(u.matching_tags) ? u.matching_tags.join(', ') : `${u.matching_tags} etiquetas en común`}
                  </div>
                </div>
                <button className="btn small" disabled title="Próximamente">
                  Invitar
                </button>
              </div>
            ))}
          </div>
        )}
      </AsyncBlock>
    </Modal>
  )
}

export default function BoardDetail() {
  const { boardId } = useParams()
  const location = useLocation()
  const fromState = location.state?.board
  const lookup = useAsync(
    async () => (await getUserBoards(DEMO_USER.id)).find((b) => b.board_id === boardId) || null,
    [boardId],
    { enabled: !fromState },
  )
  const board = fromState || lookup.data
  const tag = board?.tags?.[0]
  const ideas = useAsync(() => getPinsByTag(tag), [tag], { enabled: !!tag })
  const [collab, setCollab] = useState(false)

  if (!fromState && lookup.loading) return <SkeletonList count={4} />

  return (
    <>
      <Link to="/boards" className="btn ghost small">
        ← Tableros
      </Link>
      <div className="profile-header">
        <h1>{board?.title || board?.board_name || 'Tablero'}</h1>
        {board?.description && <p className="muted" style={{ maxWidth: 640, margin: 0 }}>{board.description}</p>}
        <div className="muted small">
          {board?.author_id === DEMO_USER.id || board?.creator_id === DEMO_USER.id ? `de ${DEMO_USER.username}` : board?.author_id || board?.creator_id ? `de usuario ${board.author_id || board.creator_id}` : null}
          {board?.created_at && ` · ${formatDate(board.created_at)}`}
        </div>
        {!board && <p className="muted small">No encontramos los datos de este tablero en tus tableros de MongoDB (ID {boardId}).</p>}
        <div className="row" style={{ justifyContent: 'center' }}>
          <button className="btn dark" onClick={() => setCollab(true)}>
            Sugerir colaboradores
          </button>
          <button className="btn" disabled title="Próximamente">
            Seguir tablero
          </button>
          <button className="btn" disabled title="Próximamente">
            Editar
          </button>
        </div>
        {board?.tags?.length > 0 && (
          <div className="chips" style={{ justifyContent: 'center' }}>
            {board.tags.map((t) => (
              <Link key={t} className="chip link" to={`/explore?tag=${encodeURIComponent(t)}`}>
                {t}
              </Link>
            ))}
          </div>
        )}
      </div>

      <Section title="Pines del tablero">
        <EmptyState
          title="Próximamente"
          text="El backend no tiene un endpoint de “pines de un tablero” ni de “guardar pin en tablero”."
          icon="📌"
        />
      </Section>

      {tag && (
        <Section title={`Ideas para este tablero`} subtitle={`Pines recientes con “${tag}”`} source="MongoDB">
          <PinGrid res={ideas} feature="Ideas" emptyTitle="Sin ideas para esta etiqueta" />
        </Section>
      )}

      {collab && <CollaboratorsModal boardId={boardId} onClose={() => setCollab(false)} />}
    </>
  )
}
