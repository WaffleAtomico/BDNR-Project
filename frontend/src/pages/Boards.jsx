import { useState } from 'react'
import {
  DEMO,
  asList,
  getCollaboratorSuggestions,
  getRecommendedBoards,
  getUserBoards,
} from '../api/client.js'
import { useAsync } from '../hooks.js'
import { formatDate } from '../format.js'
import { AsyncSection, Chips, EmptyState, ErrorState, Modal, Section, SkeletonGrid, Spinner } from '../components/ui.jsx'
import { go } from '../router.jsx'

function boardLink({ id, name, source, description }) {
  return `#/boards/${encodeURIComponent(id)}?name=${encodeURIComponent(name || '')}&source=${source}${
    description ? `&description=${encodeURIComponent(description)}` : ''
  }`
}

function BoardCard({ id, name, source, description, tags = [], meta }) {
  return (
    <a className="board-card" href={boardLink({ id, name, source, description })}>
      <div className="board-cover" aria-hidden="true">
        {name?.slice(0, 1)?.toUpperCase() || '📌'}
      </div>
      <div className="board-body">
        <h3>{name}</h3>
        {description && <p className="muted clamp-2">{description}</p>}
        {meta && <span className="board-meta">{meta}</span>}
        {!!tags.length && <Chips items={tags} renderLabel={(tag) => tag} renderKey={(tag) => tag} />}
      </div>
    </a>
  )
}

export function Boards() {
  const recommended = useAsync(async () => asList(await getRecommendedBoards(DEMO.dgraphUser, 10)), [])
  const mine = useAsync(async () => asList(await getUserBoards(DEMO.mongoUser)), [])

  return (
    <div className="page">
      <div className="hero">
        <h1>Tableros</h1>
        <p className="muted">Tu colección y tableros que siguen tus amigos (RF-19).</p>
      </div>

      <Section title="Recomendados por amigos">
        <AsyncSection loading={recommended.loading} error={recommended.error} onRetry={recommended.retry}>
          {recommended.data?.length ? (
            <div className="board-grid">
              {recommended.data.map((board) => (
                <BoardCard
                  key={board.board_id}
                  id={board.board_id}
                  name={board.board_name || 'Tablero'}
                  source="dgraph"
                  meta={`${board.followed_by_friends_count ?? 0} amigos lo siguen`}
                />
              ))}
            </div>
          ) : (
            <EmptyState icon="👥" title="Sin recomendaciones" hint="Sigue a más personas para descubrir tableros." />
          )}
        </AsyncSection>
      </Section>

      <Section title="Mis tableros" subtitle={`Usuario demo · ${DEMO.mongoUser}`}>
        <AsyncSection loading={mine.loading} error={mine.error} onRetry={mine.retry}>
          {mine.data?.length ? (
            <div className="board-grid">
              {mine.data.map((board) => (
                <BoardCard
                  key={board.board_id}
                  id={board.board_id}
                  name={board.title || 'Tablero'}
                  description={board.description}
                  tags={board.tags}
                  source="mongo"
                  meta={formatDate(board.created_at)}
                />
              ))}
            </div>
          ) : (
            <EmptyState
              icon="🗂️"
              title="Aún no tienes tableros"
              hint="Crear tableros estará disponible próximamente."
            />
          )}
        </AsyncSection>
      </Section>
    </div>
  )
}

export function BoardDetail({ route }) {
  const boardId = route.segments[1]
  const name = route.query.get('name') || 'Tablero'
  const source = route.query.get('source') || 'dgraph'
  const description = route.query.get('description') || ''
  const [invitesOpen, setInvitesOpen] = useState(false)

  const invites = useAsync(async () => {
    if (!invitesOpen || source !== 'dgraph') return []
    return asList(
      await getCollaboratorSuggestions(DEMO.dgraphUser, boardId, 1, 10).catch(() => []),
    )
  }, [invitesOpen, source, boardId])

  return (
    <div className="page">
      <div className="board-hero">
        <div className="board-hero-cover" aria-hidden="true">{name.slice(0, 1).toUpperCase()}</div>
        <div>
          <p className="eyebrow">{source === 'mongo' ? 'Tablero de MongoDB' : 'Tablero de Dgraph'}</p>
          <h1>{name}</h1>
          {description && <p className="muted">{description}</p>}
          <div className="row-actions">
            <button
              className="btn btn-primary"
              disabled={source !== 'dgraph'}
              title={source === 'dgraph' ? 'Ver amigos que ya interactúan con los temas del tablero' : 'Los IDs de MongoDB y Dgraph no coinciden'}
              onClick={() => setInvitesOpen(true)}
            >
              Invitar colaboradores
            </button>
            <button className="btn" disabled title="Próximamente">Editar tablero</button>
          </div>
        </div>
      </div>

      <Section title="Pines del tablero">
        <EmptyState
          icon="🚧"
          title="Vista en construcción"
          hint="El backend aún no expone los pines de un tablero; esta sección espera ese endpoint."
        />
      </Section>

      {invitesOpen && (
        <Modal title="Sugerencias de colaboradores" onClose={() => setInvitesOpen(false)}>
          <h2>Invita a colaborar</h2>
          <p className="muted">Amigos que ya interactúan con los temas de este tablero (RF-24).</p>
          {invites.loading && <Spinner label="Buscando amigos…" />}
          {invites.error && <ErrorState error={invites.error} onRetry={invites.retry} />}
          {!invites.loading && !invites.error && invites.data?.length === 0 && (
            <EmptyState icon="🤝" title="Sin sugerencias" hint="Ningún amigo interactúa todavía con estos temas." />
          )}
          {!!invites.data?.length && (
            <ul className="people-list">
              {invites.data.map((user) => (
                <li key={user.user_id}>
                  <div className="avatar" aria-hidden="true">{user.username?.slice(0, 1).toUpperCase()}</div>
                  <div>
                    <strong>{user.username}</strong>
                    <p className="muted small">Temas: {user.matching_tags?.join(', ') || '—'}</p>
                  </div>
                  <button className="btn btn-small" disabled title="Próximamente">Invitar</button>
                </li>
              ))}
            </ul>
          )}
        </Modal>
      )}
    </div>
  )
}
