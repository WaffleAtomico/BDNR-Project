import { useState } from 'react'
import { Link, NavLink, useNavigate, useSearchParams } from 'react-router-dom'
import { Search } from 'lucide-react'
import Avatar from './Avatar.jsx'
import { DEMO_USER, logSearch, track } from '../api/client.js'

const NAV = [
  ['/', 'Para ti'],
  ['/explore', 'Explorar'],
  ['/discover', 'Descubrir'],
  ['/boards', 'Tableros'],
  ['/upload', 'Crear'],
  ['/admin', 'Estado'],
]

export default function Header() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [q, setQ] = useState(params.get('tag') || '')

  function submit(e) {
    e.preventDefault()
    const value = q.trim()
    if (!value) return
    logSearch(DEMO_USER.id, value).catch(() => {})
    track('search', 'post', '', { query: value })
    navigate(`/explore?tag=${encodeURIComponent(value)}`)
  }

  return (
    <header className="header">
      <Link to="/" className="logo" aria-label="Inicio">
        <span className="logo-mark">P</span>
        <span className="logo-text">Pinclone</span>
      </Link>
      <nav className="nav">
        {NAV.map(([to, label]) => (
          <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            {label}
          </NavLink>
        ))}
      </nav>
      <form className="search" onSubmit={submit} role="search">
        <Search size={17} aria-hidden="true" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar"
          aria-label="Buscar por etiqueta"
        />
      </form>
      <Link to="/profile" className="me" title={DEMO_USER.username}>
        <Avatar name={DEMO_USER.username} size={36} />
      </Link>
    </header>
  )
}
