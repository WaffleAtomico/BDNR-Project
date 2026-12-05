import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Activity, Bookmark, ExternalLink, FileText, FolderOpen, Heart, Tag, UserPlus, Users } from 'lucide-react'
import Section from '../components/Section.jsx'
import BoardCard from '../components/BoardCard.jsx'
import Avatar from '../components/Avatar.jsx'
import PinGrid from '../components/PinGrid.jsx'
import ActivityFeed from '../components/ActivityFeed.jsx'
import Modal from '../components/Modal.jsx'
import SmartImage from '../components/SmartImage.jsx'
import { AsyncBlock, EmptyState, SkeletonList } from '../components/States.jsx'
import { useAsync } from '../lib/useAsync.js'
import { formatDate, ratioFor } from '../lib/normalize.js'
import { byDateDesc, fromTypedEvent, fromUserEvent, isRedundantClick } from '../lib/activity.js'
import {
  DEMO_IDS,
  DEMO_USER,
  followUser,
  getCassandraPost,
  getCassandraPostsByUser,
  getCassandraProfile,
  getUserEvents,
  getUserEventsByType,
  getPinsByIds,
  getSuggestedUsers,
  getUserBoards,
  getUserNetwork,
  getUserReactions,
  getUserTopTags,
  unfollowUser,
} from '../api/client.js'

const TABS = [
  ['boards', 'Tableros'],
  ['liked', 'Me gusta'],
  ['saved', 'Guardados'],
  ['interests', 'Intereses'],
  ['network', 'Red'],
  ['suggested', 'Sugeridos'],
  ['activity', 'Actividad'],
  ['imported', 'Importados'],
]

function FollowButton({ userId, following, onDone }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  async function toggle() {
    setBusy(true)
    setError(false)
    try {
      await (following ? unfollowUser(DEMO_USER.id, userId) : followUser(DEMO_USER.id, userId))
      onDone?.()
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <button className="btn small" onClick={toggle} disabled={busy}>
        {busy ? '…' : following ? 'Dejar de seguir' : 'Seguir'}
      </button>
      {error && <span className="badge bad">No se pudo</span>}
    </>
  )
}

function UserList({ users, right }) {
  return (
    <div className="card">
      {users.map((u) => (
        <div key={u.user_id} className="user-row">
          <Avatar name={u.username || u.user_id} />
          <div>
            <strong>{u.username || 'Usuario'}</strong>
          </div>
          {right?.(u)}
        </div>
      ))}
    </div>
  )
}

function NetworkTab({ network }) {
  return (
    <Section title="A quién sigues">
      <AsyncBlock
        res={network}
        feature="Red social"
        isEmpty={(d) => !d?.following?.length}
        empty={<EmptyState title="Todavía no sigues a nadie" icon={Users} />}
      >
        {(d) => (
          <UserList
            users={d.following}
            right={(u) => (
              <div className="chips">
                {u.follows_back ? <span className="badge ok">Te sigue</span> : null}
                <FollowButton userId={u.user_id} following onDone={network.reload} />
              </div>
            )}
          />
        )}
      </AsyncBlock>
    </Section>
  )
}

// Al seguir a un sugerido lo quitamos de la lista y sumamos la relación a la red, sin refetch.
const withFollow = (user) => (d) =>
  d && {
    ...d,
    following: [
      ...(d.following || []),
      { user_id: user.user_id, username: user.username, follows_back: false, relation_back: null },
    ],
  }

function SuggestedTab({ network }) {
  const [minShared, setMinShared] = useState(3)
  const res = useAsync(() => getSuggestedUsers(DEMO_USER.id, { min_shared_tags: minShared, limit: 10 }), [minShared])
  const count = (value) => (network.loading ? '…' : network.error ? '—' : value ?? 0)
  return (
    <Section
      title="Personas con tus intereses"
      actions={
        <div className="chips">
          <span className="badge">Sigues a {count(network.data?.following?.length)}</span>
          <span className="badge">{count(network.data?.followers_count)} te siguen</span>
          <span className="badge">{count(network.data?.mutual_count)} mutuos</span>
          {[1, 3, 5].map((n) => (
            <button key={n} className={`chip ${minShared === n ? 'active' : ''}`} onClick={() => setMinShared(n)}>
              {n}+ temas
            </button>
          ))}
        </div>
      }
    >
      <AsyncBlock res={res} feature="Usuarios sugeridos" empty={<EmptyState title="Sin sugerencias" icon={UserPlus} />}>
        {(users) => (
          <UserList
            users={users}
            right={(u) => (
              <div className="chips">
                <span className="badge">{u.shared_tags_count} en común</span>
                <FollowButton
                  userId={u.user_id}
                  onDone={() => {
                    res.setData((list) => (list || []).filter((x) => x.user_id !== u.user_id))
                    network.setData(withFollow(u))
                  }}
                />
              </div>
            )}
          />
        )}
      </AsyncBlock>
    </Section>
  )
}

function ReactionTab({ kind, title, emptyTitle, icon }) {
  const res = useAsync(async () => {
    const rows = await getUserReactions(DEMO_USER.id, kind, 20)
    if (!rows.length) return []
    return getPinsByIds(rows.map((r) => r.pin_id))
  }, [kind])
  return (
    <Section title={title}>
      <PinGrid
        res={res}
        feature={title}
        emptyTitle={emptyTitle}
        emptyText="Los pines que marques con me gusta o guardes aparecerán aquí."
        skeletonCount={8}
        emptyIcon={icon}
      />
    </Section>
  )
}

// ---------- Actividad (Cassandra) ----------
const ACTIVITY_FILTERS = [
  ['all', 'Todo'],
  ['view', 'Vistas'],
  ['like', 'Me gusta'],
  ['save', 'Guardados'],
  ['search', 'Búsquedas'],
]

// "Todo" y "Búsquedas" vienen de events_by_user; vistas, me gusta y guardados de user_events_by_type
function loadActivity(filter) {
  if (filter === 'all') return getUserEvents(DEMO_USER.id, { limit: 40 }).then((r) => r.filter((e) => !isRedundantClick(e)).map(fromUserEvent))
  if (filter === 'search') return getUserEvents(DEMO_USER.id, { limit: 40, event_type: 'search' }).then((r) => r.map(fromUserEvent))
  return getUserEventsByType(DEMO_USER.uuid, filter, 40).then((r) => r.map(fromTypedEvent))
}

function ActivityTab() {
  const [filter, setFilter] = useState('all')
  const res = useAsync(() => loadActivity(filter).then((items) => items.sort(byDateDesc)), [filter])
  return (
    <Section
      title="Tu actividad"
      actions={
        <div className="chips">
          {ACTIVITY_FILTERS.map(([k, label]) => (
            <button key={k} className={`chip ${filter === k ? 'active' : ''}`} onClick={() => setFilter(k)}>
              {label}
            </button>
          ))}
        </div>
      }
    >
      <AsyncBlock
        res={res}
        feature="Actividad"
        skeleton={<SkeletonList count={6} />}
        empty={<EmptyState title="Sin actividad todavía" text="Abre pines, dales me gusta o busca etiquetas." icon={Activity} />}
      >
        {(items) => <ActivityFeed items={items} />}
      </AsyncBlock>
    </Section>
  )
}

// ---------- Datos importados de Pinterest (Cassandra) ----------
const clean = (v) => (v == null || v === 'None' || v === '' ? null : v)
const parseList = (v) => {
  if (Array.isArray(v)) return v
  const s = clean(v)
  if (!s) return []
  try {
    return JSON.parse(s.replace(/'/g, '"'))
  } catch {
    return []
  }
}

function ImportedProfile() {
  const res = useAsync(() => getCassandraProfile(DEMO_IDS.cassandraProfile), [])
  return (
    <AsyncBlock res={res} feature="Perfil importado" skeleton={<SkeletonList count={3} />} empty={<EmptyState title="Perfil no encontrado" />}>
      {(p) => (
        <div className="card imported-profile">
          <Avatar name={clean(p.nickname) || clean(p.name) || p.profile_id} src={clean(p.profile_picture)} size={72} />
          <div className="stack tight">
            <strong className="imported-name">{clean(p.name) || clean(p.nickname)}</strong>
            {clean(p.nickname) && <span className="muted">@{p.nickname}</span>}
            {clean(p.bio) && <p style={{ margin: 0 }}>{p.bio}</p>}
            <div className="profile-stats small">
              <span>{p.follower_count ?? 0} seguidores</span>
              <span>{p.following_count ?? 0} siguiendo</span>
              <span>{p.boards_num ?? 0} tableros</span>
            </div>
            {clean(p.url) && (
              <a className="small linklike" href={p.url} target="_blank" rel="noreferrer">
                Ver en Pinterest <ExternalLink size={13} aria-hidden="true" />
              </a>
            )}
          </div>
        </div>
      )}
    </AsyncBlock>
  )
}

function ImportedPostModal({ postId, onClose }) {
  const res = useAsync(() => getCassandraPost(postId), [postId])
  return (
    <Modal onClose={onClose}>
      <AsyncBlock res={res} feature="Publicación" skeleton={<SkeletonList count={5} />} empty={<EmptyState title="Publicación no encontrada" />}>
        {(post) => {
          // En posts_by_id "url" es el enlace a Pinterest; la imagen está en image_video_url / attached_files
          const image = clean(post.image_video_url) || parseList(post.attached_files)[0] || null
          const tags = [...parseList(post.categories), ...parseList(post.hashtags)].slice(0, 8)
          return (
            <div className="stack">
              <SmartImage src={image} alt={clean(post.title) || ''} ratio={1} />
              <h2>{clean(post.title) || 'Publicación'}</h2>
              <div className="muted small">
                {clean(post.user_name) && `@${post.user_name} · `}
                {formatDate(post.date_posted)}
              </div>
              {clean(post.content) && <p style={{ margin: 0 }}>{post.content}</p>}
              <div className="profile-stats small">
                <span>{post.likes ?? 0} me gusta</span>
                <span>{post.comments_num ?? 0} comentarios</span>
                <span>{post.followers ?? 0} seguidores del autor</span>
              </div>
              {tags.length > 0 && (
                <div className="chips">
                  {tags.map((t) => (
                    <Link key={t} className="chip link" to={`/explore?tag=${encodeURIComponent(t)}`} onClick={onClose}>
                      {t}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )
        }}
      </AsyncBlock>
    </Modal>
  )
}

function ImportedTab() {
  const [creator, setCreator] = useState(DEMO_IDS.cassandraCreators[0])
  const [openPost, setOpenPost] = useState(null)
  const posts = useAsync(() => getCassandraPostsByUser(creator, 24), [creator])
  return (
    <>
      <Section title="Perfil de Pinterest importado">
        <ImportedProfile />
      </Section>
      <Section
        title="Publicaciones por creador"
        actions={
          <div className="chips">
            {DEMO_IDS.cassandraCreators.map((id, i) => (
              <button key={id} className={`chip ${creator === id ? 'active' : ''}`} onClick={() => setCreator(id)}>
                Creador {i + 1}
              </button>
            ))}
          </div>
        }
      >
        <AsyncBlock res={posts} feature="Publicaciones" empty={<EmptyState title="Sin publicaciones" icon={FileText} />}>
          {(list) => (
            <div className="masonry">
              {list.map((p) => (
                <div key={p.post_id} className="masonry-item pin-card">
                  <button type="button" className="pin-media" onClick={() => setOpenPost(p.post_id)} aria-label={`Abrir ${p.title || 'publicación'}`}>
                    <SmartImage src={clean(p.image_video_url)} alt={p.title || ''} ratio={ratioFor(p.post_id)} />
                  </button>
                  {clean(p.title) && <div className="pin-title">{p.title}</div>}
                  <div className="muted small" style={{ padding: '0 4px' }}>{formatDate(p.date_posted)}</div>
                </div>
              ))}
            </div>
          )}
        </AsyncBlock>
      </Section>
      {openPost && <ImportedPostModal postId={openPost} onClose={() => setOpenPost(null)} />}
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
        <div className="muted">@{DEMO_USER.username}</div>
        <div className="profile-stats">
          <span>{network.loading ? '…' : network.error ? '—' : following ?? 0} siguiendo</span>
          <span>{network.loading ? '…' : network.error ? '—' : network.data?.mutual_count ?? 0} mutuos</span>
          <span>{boards.data ? `${boards.data.length} ${boards.data.length === 1 ? 'tablero' : 'tableros'}` : '…'}</span>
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
        <Section title="Tableros">
          <AsyncBlock res={boards} feature="Tableros" empty={<EmptyState title="Sin tableros" icon={FolderOpen} />}>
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
      {tab === 'liked' && <ReactionTab kind="liked" title="Me gusta" emptyTitle="Sin me gusta" icon={Heart} />}
      {tab === 'saved' && <ReactionTab kind="saved" title="Guardados" emptyTitle="Sin guardados" icon={Bookmark} />}
      {tab === 'interests' && (
        <Section title="Intereses principales">
          <AsyncBlock res={tags} feature="Intereses" skeleton={<SkeletonList count={2} />} empty={<EmptyState title="Sin intereses" icon={Tag} />}>
            {(list) => (
              <div className="chips">
                {list.map((t) => (
                  <Link key={t.tag} className="chip link" to={`/explore?tag=${encodeURIComponent(t.tag)}`}>
                    {t.tag}
                    <span className="count">{t.board_count}</span>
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
      {tab === 'imported' && <ImportedTab />}
      {tab === 'suggested' && <SuggestedTab network={network} />}
    </>
  )
}
