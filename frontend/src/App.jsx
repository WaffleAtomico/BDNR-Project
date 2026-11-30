import { useEffect, useMemo, useState } from 'react'
import { DEMO } from './api/client.js'
import { go, useHashRoute } from './router.jsx'
import { Modal } from './components/ui.jsx'
import Home from './pages/Home.jsx'
import Discover from './pages/Discover.jsx'
import Tags from './pages/Tags.jsx'
import { BoardDetail, Boards } from './pages/Boards.jsx'
import Profile from './pages/Profile.jsx'
import Upload from './pages/Upload.jsx'
import Admin from './pages/Admin.jsx'
import PinDetail from './pages/PinDetail.jsx'

const NAV = [
  { label: 'Inicio', path: '/', match: (s) => s.length === 0 },
  { label: 'Descubrir', path: '/discover', match: (s) => s[0] === 'discover' },
  { label: 'Etiquetas', path: '/tags', match: (s) => s[0] === 'tags' },
  { label: 'Tableros', path: '/boards', match: (s) => s[0] === 'boards' },
  { label: 'Perfil', path: '/profile', match: (s) => s[0] === 'profile' },
  { label: 'Crear', path: '/upload', match: (s) => s[0] === 'upload' },
  { label: 'Estado', path: '/admin', match: (s) => s[0] === 'admin' },
]

function routeObject(str) {
  const [pathname, queryString = ''] = str.replace(/^#/, '').split('?')
  const path = pathname || '/'
  return { path, segments: path.split('/').filter(Boolean), query: new URLSearchParams(queryString) }
}

function renderPage(route) {
  const [first, second] = route.segments
  switch (first) {
    case undefined:
      return <Home />
    case 'discover':
      return <Discover />
    case 'tags':
      return <Tags route={route} />
    case 'boards':
      return second ? <BoardDetail route={route} /> : <Boards />
    case 'profile':
      return <Profile />
    case 'upload':
      return <Upload />
    case 'admin':
      return <Admin />
    default:
      return (
        <div className="page">
          <div className="state">
            <div className="state-icon" aria-hidden="true">🧭</div>
            <h3>Página no encontrada</h3>
            <a className="btn" href="#/">Volver al inicio</a>
          </div>
        </div>
      )
  }
}

export default function App() {
  const route = useHashRoute()
  const isPin = route.segments[0] === 'pin' && !!route.segments[1]
  const current = route.path + (route.query.toString() ? `?${route.query}` : '')
  const [background, setBackground] = useState('/')
  const [search, setSearch] = useState('')

  useEffect(() => {
    if (!isPin) setBackground(current)
  }, [current, isPin])

  const backgroundRoute = useMemo(() => routeObject(background), [background])

  function onSearch(e) {
    e.preventDefault()
    const value = search.trim()
    if (!value) return
    go(`/tags/${encodeURIComponent(value.toLowerCase().replace(/\s+/g, '-'))}?name=${encodeURIComponent(value)}`)
    setSearch('')
  }

  return (
    <div className="app">
      <header className="header">
        <a className="logo" href="#/" aria-label="Pinto, inicio">
          <span className="logo-mark" aria-hidden="true">P</span>
          <span className="logo-text">Pinto</span>
        </a>

        <nav className="nav" aria-label="Principal">
          {NAV.map((item) => (
            <a
              key={item.path}
              href={`#${item.path}`}
              className={item.match(route.segments) ? 'active' : ''}
              aria-current={item.match(route.segments) ? 'page' : undefined}
            >
              {item.label}
            </a>
          ))}
        </nav>

        <form className="search" onSubmit={onSearch} role="search">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar ideas…"
            aria-label="Buscar pines por etiqueta"
          />
          <button type="submit" className="btn btn-small">Buscar</button>
        </form>

        <div className="demo-user" title="Usuario demo hasta que exista autenticación">
          <div className="avatar" aria-hidden="true">A</div>
          <span>allyboo24</span>
        </div>
      </header>

      <main>{renderPage(isPin ? backgroundRoute : route)}</main>

      {isPin && (
        <Modal title="Detalle del pin" onClose={() => go(background)} wide>
          <PinDetail pinId={route.segments[1]} />
        </Modal>
      )}

      <footer className="footer">
        <span>Proyecto BDNR · MongoDB + Cassandra + Dgraph</span>
        <span className="mono small">Usuario demo {DEMO.dgraphUser}</span>
      </footer>
    </div>
  )
}
