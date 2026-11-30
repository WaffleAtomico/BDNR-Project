import {
  DEMO,
  asList,
  getNetwork,
  getPostsByUser,
  getProfile,
  getSuggestedUsers,
  getUserBoards,
  getUserTopTags,
} from '../api/client.js'
import { useAsync } from '../hooks.js'
import { formatDate, formatNumber } from '../format.js'
import PinImage from '../components/PinImage.jsx'
import { AsyncSection, Chips, EmptyState, Section, SkeletonGrid } from '../components/ui.jsx'

function Stat({ label, value }) {
  return (
    <div className="stat">
      <strong>{formatNumber(value ?? 0)}</strong>
      <span>{label}</span>
    </div>
  )
}

export default function Profile() {
  const profile = useAsync(async () => asList(await getProfile(DEMO.cassandraProfile))[0] || null, [])
  const network = useAsync(() => getNetwork(DEMO.dgraphUser), [])
  const suggested = useAsync(async () => asList(await getSuggestedUsers(DEMO.dgraphUser, 3, 10)), [])
  const topTags = useAsync(async () => asList(await getUserTopTags(DEMO.mongoUser)), [])
  const boards = useAsync(async () => asList(await getUserBoards(DEMO.mongoUser)), [])
  const posts = useAsync(async () => asList(await getPostsByUser(DEMO.cassandraUser, 50)), [])

  const p = profile.data
  const net = network.data

  return (
    <div className="page">
      <header className="profile-header">
        {profile.loading ? (
          <div className="skeleton avatar avatar-lg" />
        ) : p?.profile_picture ? (
          <PinImage src={p.profile_picture} alt={p.name || 'Perfil'} ratio="ratio-square avatar-lg" />
        ) : (
          <div className="avatar avatar-lg">{(p?.name || net?.username || 'U').slice(0, 1).toUpperCase()}</div>
        )}
        <div className="profile-main">
          <p className="eyebrow">Perfil demo</p>
          <h1>{p?.name || net?.username || 'Usuario demo'}</h1>
          {p?.nickname && <p className="muted">@{p.nickname}</p>}
          {p?.bio && <p className="bio">{p.bio}</p>}
          {p?.website && (
            <a className="link" href={p.website} target="_blank" rel="noreferrer">{p.website}</a>
          )}
          <div className="stats-row">
            <Stat label="Seguidores" value={p?.follower_count ?? net?.followers} />
            <Stat label="Siguiendo" value={p?.following_count ?? net?.following?.length} />
            <Stat label="Tableros" value={p?.boards_num ?? boards.data?.length} />
            <Stat label="Mutuos" value={net?.mutual_count} />
          </div>
          <div className="row-actions">
            <button className="btn btn-primary" disabled title="Próximamente">Editar perfil</button>
            <span className="mono muted small">Cassandra · {DEMO.cassandraProfile}</span>
          </div>
        </div>
      </header>

      <Section title="Intereses" subtitle="Etiquetas más frecuentes en tus tableros (RF-13)">
        <AsyncSection loading={topTags.loading} error={topTags.error} onRetry={topTags.retry} skeleton={<SkeletonGrid count={2} />}>
          {topTags.data?.length ? (
            <Chips
              items={topTags.data}
              renderLabel={(tag) => `${tag.tag} · ${tag.board_count}`}
              renderKey={(tag) => tag.tag}
            />
          ) : (
            <EmptyState icon="🏷️" title="Sin intereses todavía" />
          )}
        </AsyncSection>
      </Section>

      <Section title="Tu red" subtitle="A quién sigues y quién te sigue (RF-20)">
        <AsyncSection loading={network.loading} error={network.error} onRetry={network.retry} skeleton={<SkeletonGrid count={2} />}>
          {net?.following?.length ? (
            <ul className="people-list">
              {net.following.map((user) => (
                <li key={user.user_id}>
                  <div className="avatar" aria-hidden="true">{user.username?.slice(0, 1).toUpperCase()}</div>
                  <div>
                    <strong>{user.username}</strong>
                    <p className="muted small mono">{user.user_id}</p>
                  </div>
                  <span className={`chip ${user.follows_back ? 'chip-success' : ''}`}>
                    {user.follows_back ? 'Mutuo' : user.relation_back || 'Siguiendo'}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon="🫂" title="Todavía no sigues a nadie" />
          )}
        </AsyncSection>
      </Section>

      <Section title="Personas que podrías conocer" subtitle="Comparten al menos 3 intereses contigo (RF-21)">
        <AsyncSection loading={suggested.loading} error={suggested.error} onRetry={suggested.retry} skeleton={<SkeletonGrid count={2} />}>
          {suggested.data?.length ? (
            <ul className="people-list">
              {suggested.data.map((user) => (
                <li key={user.user_id}>
                  <div className="avatar" aria-hidden="true">{user.username?.slice(0, 1).toUpperCase()}</div>
                  <div>
                    <strong>{user.username}</strong>
                    <p className="muted small">{user.shared_tags_count} intereses en común</p>
                  </div>
                  <button className="btn btn-small" disabled title="Próximamente">Seguir</button>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon="✨" title="Sin sugerencias" hint="Sigue más etiquetas para encontrar afinidades." />
          )}
        </AsyncSection>
      </Section>

      <Section title="Mis tableros" subtitle="Desde MongoDB (RF-16)">
        <AsyncSection loading={boards.loading} error={boards.error} onRetry={boards.retry} skeleton={<SkeletonGrid count={3} />}>
          {boards.data?.length ? (
            <div className="board-grid">
              {boards.data.map((board) => (
                <a
                  className="board-card"
                  key={board.board_id}
                  href={`#/boards/${encodeURIComponent(board.board_id)}?name=${encodeURIComponent(board.title || 'Tablero')}&source=mongo`}
                >
                  <div className="board-cover" aria-hidden="true">{(board.title || 'T').slice(0, 1).toUpperCase()}</div>
                  <div className="board-body">
                    <h3>{board.title}</h3>
                    {board.description && <p className="muted clamp-2">{board.description}</p>}
                    <span className="board-meta">{formatDate(board.created_at)}</span>
                  </div>
                </a>
              ))}
            </div>
          ) : (
            <EmptyState icon="🗂️" title="Sin tableros" />
          )}
        </AsyncSection>
      </Section>

      <Section title="Publicaciones" subtitle="Contenido histórico desde Cassandra">
        <AsyncSection loading={posts.loading} error={posts.error} onRetry={posts.retry} skeleton={<SkeletonGrid count={4} />}>
          {posts.data?.length ? (
            <div className="post-grid">
              {posts.data.map((post) => (
                <article className="post-card" key={post.post_id}>
                  <PinImage src={post.image_video_url} alt={post.title || 'Publicación'} ratio="ratio-1" />
                  <h3>{post.title || 'Sin título'}</h3>
                  <p className="muted small">
                    {post.post_type || 'post'} · {formatDate(post.date_posted)}
                  </p>
                </article>
              ))}
            </div>
          ) : (
            <EmptyState icon="📰" title="Sin publicaciones" />
          )}
        </AsyncSection>
      </Section>
    </div>
  )
}
