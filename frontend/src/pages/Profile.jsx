import { useState } from 'react'
import { Link } from 'react-router-dom'
import Section from '../components/Section.jsx'
import BoardCard from '../components/BoardCard.jsx'
import Avatar from '../components/Avatar.jsx'
import { Masonry } from '../components/PinGrid.jsx'
import { AsyncBlock, EmptyState, SkeletonGrid, SkeletonList } from '../components/States.jsx'
import { useAsync } from '../lib/useAsync.js'
import { formatDate, normalizePins } from '../lib/normalize.js'
import {
  DEMO_IDS,
  DEMO_USER,
  getCassandraPostsByUser,
  getCassandraProfile,
  getSuggestedUsers,
  getUserBoards,
  getUserEvents,
  getUserNetwork,
  getUserTopTags,
} from '../api/client.js'

const TABS = [
  ['boards', 'Tableros'],
  ['interests', 'Intereses'],
  ['network', 'Red'],
  ['suggested', 'Sugeridos'],
  ['activity', 'Actividad'],
  ['cassandra', 'Perfil importado'],
]

function UserList({ users, right }) {
  return (
    <div className="card">
      {users.map((u) => (
        <div key={u.user_id} className="user-row">
          <Avatar name={u.username || u.user_id} />
          <div>
            <strong>{u.username || 'Sin nombre'}</strong>
            <div className="muted small">{u.user_id}</div>
          </div>
          {right?.(u)}
        </div>
      ))}
    </div>
  )
}

function NetworkTab({ network }) {
  return (
    <Section title="A quién sigues" subtitle={network.data ? `${network.data.mutual_count ?? 0} seguimientos mutuos` : undefined} source="Dgraph">
      <AsyncBlock
        res={network}
        feature="Red social"
        isEmpty={(d) => !d?.following?.length}
        empty={<EmptyState title="Todavía no sigues a nadie" icon="👥" />}
      >
        {(d) => (
          <UserList
            users={d.following}
            right={(u) => (
              <>
                {u.follows_back ? <span className="badge ok">Te sigue</span> : <span className="badge">No te sigue</span>}
                <button className="btn small" disabled title="Próximamente">
                  Siguiendo
                </button>
              </>
            )}
          />
        )}
      </AsyncBlock>
    </Section>
  )
}

function SuggestedTab() {
  const [minShared, setMinShared] = useState(3)
  const res = useAsync(() => getSuggestedUsers(DEMO_USER.id, { min_shared_tags: minShared, limit: 10 }), [minShared])
  return (
    <Section
      title="Personas con tus intereses"
      source="Dgraph"
      actions={
        <div className="chips">
          {[1, 3, 5].map((n) => (
            <button key={n} className={`chip ${minShared === n ? 'active' : ''}`} onClick={() => setMinShared(n)}>
              ≥ {n} etiquetas
            </button>
          ))}
        </div>
      }
    >
      <AsyncBlock res={res} feature="Usuarios sugeridos" empty={<EmptyState title="Sin sugerencias" icon="👥" />}>
        {(users) => (
          <UserList
            users={users}
            right={(u) => (
              <>
                <span className="badge">{u.shared_tags_count} en común</span>
                <button className="btn small primary" disabled title="Próximamente">
                  Seguir
                </button>
              </>
            )}
          />
        )}
      </AsyncBlock>
    </Section>
  )
}

function ActivityTab() {
  const res = useAsync(() => getUserEvents(DEMO_USER.id, { limit: 30 }), [])
  return (
    <Section title="Tu actividad reciente" subtitle="Eventos registrados al navegar (vistas, búsquedas, comentarios)" source="Cassandra">
      <AsyncBlock res={res} feature="Actividad" empty={<EmptyState title="Sin eventos registrados" icon="🕒" />}>
        {(events) => (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Evento</th>
                  <th>Objetivo</th>
                  <th>Metadatos</th>
                </tr>
              </thead>
              <tbody>
                {events.map((e, i) => (
                  <tr key={e.event_id || i}>
                    <td>{formatDate(e.event_time)}</td>
                    <td>{e.event_type}</td>
                    <td>
                      {e.target_type} {e.target_id}
                    </td>
                    <td className="mono">{e.metadata ? JSON.stringify(e.metadata) : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </AsyncBlock>
    </Section>
  )
}

function CassandraTab() {
  const profile = useAsync(() => getCassandraProfile(DEMO_IDS.cassandraProfile), [])
  const posts = useAsync(() => getCassandraPostsByUser(DEMO_IDS.cassandraUserWithPosts, 20), [])
  return (
    <>
      <Section title="Perfil importado" subtitle={`Perfil de ejemplo ${DEMO_IDS.cassandraProfile}`} source="Cassandra">
        <AsyncBlock res={profile} feature="Perfil" empty={<EmptyState title="Perfil no encontrado" icon="🙍" />}>
          {(p) => (
            <div className="card row" style={{ alignItems: 'flex-start' }}>
              <Avatar name={p.nickname || p.name || p.profile_id} src={p.profile_picture} size={72} />
              <dl className="kv" style={{ flex: 1 }}>
                <dt>Nombre</dt>
                <dd>{p.name || '—'}</dd>
                <dt>Usuario</dt>
                <dd>{p.nickname || '—'}</dd>
                <dt>Bio</dt>
                <dd>{p.bio || '—'}</dd>
                <dt>Seguidores</dt>
                <dd>
                  {p.follower_count ?? 0} · siguiendo {p.following_count ?? 0} · {p.boards_num ?? 0} tableros
                </dd>
                <dt>País</dt>
                <dd>{p.country_code || '—'}</dd>
                {p.website && (
                  <>
                    <dt>Web</dt>
                    <dd>
                      <a href={p.website} target="_blank" rel="noreferrer">
                        {p.website}
                      </a>
                    </dd>
                  </>
                )}
              </dl>
            </div>
          )}
        </AsyncBlock>
      </Section>
      <Section title="Publicaciones importadas" subtitle={`Posts del usuario ${DEMO_IDS.cassandraUserWithPosts}`} source="Cassandra">
        <AsyncBlock res={posts} feature="Publicaciones" skeleton={<SkeletonGrid count={5} />} empty={<EmptyState title="Sin publicaciones" icon="📌" />}>
          {(list) => <Masonry pins={normalizePins(list)} metaFor={(p) => (p.raw.likes ? `♥ ${p.raw.likes}` : null)} />}
        </AsyncBlock>
      </Section>
    </>
  )
}

export default function Profile() {
  const [tab, setTab] = useState('boards')
  const network = useAsync(() => getUserNetwork(DEMO_USER.id), [])
  const boards = useAsync(() => getUserBoards(DEMO_USER.id), [])
  const tags = useAsync(() => getUserTopTags(DEMO_USER.id), [])

  const following = network.data?.following?.length
  return (
    <>
      <div className="profile-header">
        <Avatar name={DEMO_USER.username} size={120} />
        <h1>{network.data?.username || DEMO_USER.username}</h1>
        <div className="muted">@{DEMO_USER.username} · ID {DEMO_USER.id}</div>
        <div className="profile-stats">
          <span>{network.loading ? '…' : network.error ? '—' : following ?? 0} siguiendo</span>
          <span>{network.loading ? '…' : network.error ? '—' : network.data?.mutual_count ?? 0} mutuos</span>
          <span>{boards.data ? boards.data.length : '…'} tableros</span>
        </div>
        <div className="row" style={{ justifyContent: 'center' }}>
          <button className="btn" disabled title="Próximamente">
            Editar perfil
          </button>
          <button className="btn" disabled title="Próximamente">
            Compartir
          </button>
        </div>
      </div>

      <div className="tabs">
        {TABS.map(([k, label]) => (
          <button key={k} className={`tab ${tab === k ? 'active' : ''}`} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'boards' && (
        <Section title="Tableros" source="MongoDB">
          <AsyncBlock res={boards} feature="Tableros" empty={<EmptyState title="Sin tableros" icon="🗂️" />}>
            {(list) => (
              <div className="board-grid">
                {list.map((b) => (
                  <BoardCard key={b.board_id} board={b} to={`/boards/${b.board_id}`} />
                ))}
              </div>
            )}
          </AsyncBlock>
        </Section>
      )}
      {tab === 'interests' && (
        <Section title="Intereses principales" subtitle="Etiquetas más usadas en tus tableros" source="MongoDB">
          <AsyncBlock res={tags} feature="Intereses" skeleton={<SkeletonList count={2} />} empty={<EmptyState title="Sin intereses" icon="🏷️" />}>
            {(list) => (
              <div className="chips">
                {list.map((t) => (
                  <Link key={t.tag} className="chip link" to={`/explore?tag=${encodeURIComponent(t.tag)}`}>
                    {t.tag}
                    <span className="count">{t.board_count} tablero(s)</span>
                  </Link>
                ))}
              </div>
            )}
          </AsyncBlock>
        </Section>
      )}
      {tab === 'network' && <NetworkTab network={network} />}
      {tab === 'suggested' && <SuggestedTab />}
      {tab === 'activity' && <ActivityTab />}
      {tab === 'cassandra' && <CassandraTab />}
    </>
  )
}
