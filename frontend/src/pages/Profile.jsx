import { useState } from 'react'
import { Link } from 'react-router-dom'
import { FolderOpen, Tag, UserPlus, Users } from 'lucide-react'
import Section from '../components/Section.jsx'
import BoardCard from '../components/BoardCard.jsx'
import Avatar from '../components/Avatar.jsx'
import { AsyncBlock, EmptyState, SkeletonList } from '../components/States.jsx'
import { useAsync } from '../lib/useAsync.js'
import { DEMO_USER, getSuggestedUsers, getUserBoards, getUserNetwork, getUserTopTags } from '../api/client.js'

const TABS = [
  ['boards', 'Tableros'],
  ['interests', 'Intereses'],
  ['network', 'Red'],
  ['suggested', 'Sugeridos'],
]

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
            right={(u) => (u.follows_back ? <span className="badge ok">Te sigue</span> : <span className="badge">Siguiendo</span>)}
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
      actions={
        <div className="chips">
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
          <UserList users={users} right={(u) => <span className="badge">{u.shared_tags_count} en común</span>} />
        )}
      </AsyncBlock>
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
    </>
  )
}
