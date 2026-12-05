import { useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { Activity, ArrowLeft, Image, Users } from 'lucide-react'
import Section from '../components/Section.jsx'
import PinGrid from '../components/PinGrid.jsx'
import Modal from '../components/Modal.jsx'
import Avatar from '../components/Avatar.jsx'
import ActivityFeed from '../components/ActivityFeed.jsx'
import { AsyncBlock, EmptyState, SkeletonList } from '../components/States.jsx'
import { useAsync } from '../lib/useAsync.js'
import { formatDate } from '../lib/normalize.js'
import { loadBoardActivity } from '../lib/activity.js'
import { DEMO_USER, getCollaboratorSuggestions, getPinsByTag, getUserBoards, once, recordBoardEvent, toUuid } from '../api/client.js'

function CollaboratorsModal({ boardId, onClose }) {
  const [minMatches, setMinMatches] = useState(1)
  const res = useAsync(() => getCollaboratorSuggestions(DEMO_USER.id, boardId, { min_matches: minMatches, limit: 10 }), [boardId, minMatches])
  return (
    <Modal onClose={onClose}>
      <h2>Colaboradores sugeridos</h2>
      <div className="chips" style={{ margin: '12px 0' }}>
        {[1, 2, 3].map((n) => (
          <button key={n} className={`chip ${minMatches === n ? 'active' : ''}`} onClick={() => setMinMatches(n)}>
            {n} tema{n > 1 ? 's' : ''} en común
          </button>
        ))}
      </div>
      <AsyncBlock
        res={res}
        feature="Colaboradores"
        skeleton={<SkeletonList count={4} />}
        empty={<EmptyState title="Nadie coincide todavía" icon={Users} />}
      >
        {(users) => (
          <div>
            {users.map((u) => (
              <div key={u.user_id} className="user-row">
                <Avatar name={u.username || u.user_id} />
                <div>
                  <strong>{u.username || 'Usuario'}</strong>
                  <div className="muted small">
                    {Array.isArray(u.matching_tags) ? u.matching_tags.join(', ') : `${u.matching_tags} temas en común`}
                  </div>
                </div>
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

  // Visitar el tablero queda en board_events; luego mostramos sólo los eventos de este tablero
  const boardKey = board?.board_id
  useEffect(() => {
    if (board && once(`board-view|${board.board_id}`)) recordBoardEvent('view', board)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardKey])
  const activity = useAsync(
    () =>
      new Promise((r) => setTimeout(r, 400))
        .then(() => loadBoardActivity(50))
        .then((items) => items.filter((i) => i.boardId === toUuid(boardId))),
    [boardId, boardKey],
  )

  if (!fromState && lookup.loading) return <SkeletonList count={4} />

  return (
    <>
      <Link to="/boards" className="btn ghost small">
        <ArrowLeft size={16} aria-hidden="true" /> Tableros
      </Link>
      <div className="profile-header">
        <h1>{board?.title || board?.board_name || 'Tablero'}</h1>
        {board?.description && <p className="muted" style={{ maxWidth: 640, margin: 0 }}>{board.description}</p>}
        <div className="muted small">
          {board?.author_id === DEMO_USER.id || board?.creator_id === DEMO_USER.id ? `de ${DEMO_USER.username}` : null}
          {board?.created_at && ` · ${formatDate(board.created_at)}`}
        </div>
        {!board && <p className="muted small">No encontramos este tablero.</p>}
        <div className="row" style={{ justifyContent: 'center' }}>
          <button className="btn dark" onClick={() => setCollab(true)}>
            Colaboradores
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

      {tag ? (
        <Section title="Ideas para este tablero">
          <PinGrid res={ideas} feature="Ideas" emptyTitle="Sin ideas para este tablero" />
        </Section>
      ) : (
        <EmptyState title="Aún no hay pines en este tablero" icon={Image} />
      )}

      <Section title="Actividad del tablero">
        <AsyncBlock
          res={activity}
          feature="Actividad del tablero"
          skeleton={<SkeletonList count={3} />}
          empty={<EmptyState title="Sin actividad registrada" icon={Activity} />}
        >
          {(items) => <ActivityFeed items={items.slice(0, 8)} />}
        </AsyncBlock>
      </Section>

      {collab && <CollaboratorsModal boardId={boardId} onClose={() => setCollab(false)} />}
    </>
  )
}
