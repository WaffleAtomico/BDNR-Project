import { useEffect, useState } from 'react'

export function parseHash() {
  const raw = (window.location.hash || '#/').slice(1)
  const [pathname, queryString = ''] = raw.split('?')
  const path = pathname || '/'
  return {
    path,
    segments: path.split('/').filter(Boolean),
    query: new URLSearchParams(queryString),
  }
}

export function useHashRoute() {
  const [route, setRoute] = useState(parseHash)
  useEffect(() => {
    const onChange = () => {
      setRoute(parseHash())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return route
}

export function go(path) {
  window.location.hash = path
}

export function queryString(params) {
  const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')
  return entries.length ? `?${new URLSearchParams(entries)}` : ''
}
