import { useEffect, useState } from 'react'
import { Link, NavLink, useNavigate, useSearchParams } from 'react-router-dom'
import Avatar from './Avatar.jsx'
import { DEMO_USER, getHealth, logSearch, track } from '../api/client.js'

const NAV = [
  ['/', 'Para ti'],
  ['/explore', 'Explorar'],
  ['/discover', 'Descubrir'],
  ['/boards', 'Tableros'],
  ['/upload', 'Crear'],
  ['/admin', 'Estado'],
]

function HealthDot() {
  const [health, setHealth] = useState(null)
  const [err, setErr] = useState(false)
  useEffect(() => {
    let alive = true
    const load = () =>
      getHealth()
        .then((h) => alive && (setHealth(h), setErr(false)))
        .catch(() => alive && setErr(true))
    load()
    const t = setInterval(load, 30000)
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [])
  const entries = health ? Object.entries(health) : []
  const okCount = entries.filter(([, v]) => v === 'OK').length
  const level = err ? 'down' : !health ? 'unknown' : okCount === entries.length ? 'ok' : okCount === 0 ? 'down' : 'partial'
  const title = err
    ? 'Backend no responde'
    : entries.map(([k, v]) => `${k}: ${v === 'OK' ? 'OK' : 'error'}`).join('\n') || 'Comprobando…'
  return (
    <Link to="/admin" className={`health-dot ${level}`} title={title}>
      <span className="dot" />
      <span className="health-label">{err ? 'Sin backend' : health ? `${okCount}/${entries.length} servicios` : '…'}</span>
    </Link>
  )
}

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
        <span aria-hidden="true">🔍</span>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar por etiqueta exacta (p. ej. Animals)"
          aria-label="Buscar"
        />
      </form>
      <HealthDot />
      <Link to="/profile" className="me" title={`${DEMO_USER.username} (usuario demo)`}>
        <Avatar name={DEMO_USER.username} size={36} />
      </Link>
    </header>
  )
}
