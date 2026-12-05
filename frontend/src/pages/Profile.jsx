import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Bookmark, FolderOpen, Heart, Tag, UserPlus, Users } from 'lucide-react'
import Section from '../components/Section.jsx'
import BoardCard from '../components/BoardCard.jsx'
import Avatar from '../components/Avatar.jsx'
import PinGrid from '../components/PinGrid.jsx'
import { AsyncBlock, EmptyState, SkeletonList } from '../components/States.jsx'
import { useAsync } from '../lib/useAsync.js'
import {
  DEMO_USER,
  followUser,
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
      {tab === 'suggested' && <SuggestedTab network={network} />}
    </>
  )
}
