import { useState } from 'react'
import Section from '../components/Section.jsx'
import { AsyncBlock, EmptyState, ErrorState, SkeletonList, UnavailableState } from '../components/States.jsx'
import { useAsync } from '../lib/useAsync.js'
import * as api from '../api/client.js'

// Endpoints que espera el frontend (según la especificación) para comparar con /openapi.json
const SPEC = [
  ['GET', '/'], ['GET', '/health'],
  ['POST', '/mongodb/pins'], ['POST', '/mongodb/boards'], ['POST', '/mongodb/comments'],
  ['GET', '/mongodb/pins/by-ids'], ['GET', '/mongodb/pins/top-saved'], ['GET', '/mongodb/pins/largest'],
  ['GET', '/mongodb/pins/by-tag'], ['GET', '/mongodb/pins/recent'], ['GET', '/mongodb/pins/{pin_id}/comments'],
  ['GET', '/mongodb/users/{user_id}/top-tags'], ['GET', '/mongodb/users/{user_id}/boards'],
  ['GET', '/cassandra/health'], ['GET', '/cassandra/tables'], ['GET', '/cassandra/rows/{table}'],
  ['POST', '/cassandra/events'], ['GET', '/cassandra/events/{user_id}'], ['POST', '/cassandra/searches'],
  ['GET', '/cassandra/profiles/{profile_id}'], ['GET', '/cassandra/posts/{post_id}'], ['GET', '/cassandra/posts/user/{user_id}'],
  ['GET', '/dgraph/users/{user_id}/recommended-pins'], ['GET', '/dgraph/tags/{tag_id}/related-tags'],
  ['GET', '/dgraph/users/{user_id}/recommended-boards'], ['GET', '/dgraph/users/{user_id}/network'],
  ['GET', '/dgraph/users/{user_id}/suggested-users'], ['GET', '/dgraph/pins/{pin_id}/hierarchy'],
  ['GET', '/dgraph/users/{user_id}/discover-pins'], ['GET', '/dgraph/users/{user_id}/boards/{board_id}/collaborator-suggestions'],
  ['GET', '/dgraph/stats'], ['POST', '/r2/upload'],
]
// Normaliza nombres de parámetros: /users/{id} == /users/{user_id}
const shape = (p) => p.replace(/\{[^}]+\}/g, '{}')

const ACTIVITY = {
  'search-history': { label: 'Historial de búsqueda', fn: (id) => api.getSearchHistory(id), needsType: false },
  'user-activity': { label: 'Actividad de usuario', fn: (id) => api.getUserActivity(id), needsType: false },
  'category-interactions': { label: 'Interacciones por categoría', fn: (id) => api.getCategoryInteractions(id), needsType: false },
  'interaction-activity': { label: 'Actividad sobre creador', fn: (id) => api.getInteractionActivity(id), needsType: false },
  'user-events-by-type': { label: 'Eventos por tipo', fn: (id, t) => api.getUserEventsByType(id, t), needsType: true },
  'board-events': { label: 'Eventos de tablero', fn: (id, t) => api.getBoardEvents(id, t), needsType: true },
}

function DataTable({ rows }) {
  if (!Array.isArray(rows)) rows = rows ? [rows] : []
  if (!rows.length) return <EmptyState title="Sin filas" icon="🗃️" />
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r || {})))]
  const fmt = (v) => (v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v))
  return (
    <div className="table-wrap" style={{ maxHeight: 420 }}>
      <table className="data">
        <thead>
          <tr>{cols.map((c) => <th key={c}>{c}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>{cols.map((c) => <td key={c} title={fmt(r[c])}>{fmt(r[c])}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Coverage() {
  const res = useAsync(api.getOpenApi, [])
  return (
    <AsyncBlock res={res} feature="OpenAPI">
      {(doc) => {
        const have = new Set(Object.entries(doc.paths || {}).flatMap(([p, ms]) => Object.keys(ms).map((m) => `${m.toUpperCase()} ${shape(p)}`)))
        const missing = SPEC.filter(([m, p]) => !have.has(`${m} ${shape(p)}`))
        return (
          <>
            <p className="muted small">
              {SPEC.length - missing.length} de {SPEC.length} endpoints de la especificación existen en el backend.
            </p>
            {missing.length > 0 && (
              <div className="chips">
                {missing.map(([m, p]) => (
                  <span key={m + p} className="badge bad mono">
                    {m} {p}
                  </span>
                ))}
              </div>
            )}
          </>
        )
      }}
    </AsyncBlock>
  )
}

function RowsViewer({ tables }) {
  const [table, setTable] = useState('')
  const [limit, setLimit] = useState(20)
  const [query, setQuery] = useState(null)
  const res = useAsync(() => api.getCassandraRows(query.table, query.limit), [query?.table, query?.limit], { enabled: !!query })
  return (
    <div className="stack">
      <form className="row" onSubmit={(e) => (e.preventDefault(), table && setQuery({ table, limit }))}>
        <input className="input" style={{ maxWidth: 260 }} list="cass-tables" value={table} onChange={(e) => setTable(e.target.value)} placeholder="Tabla (p. ej. posts)" />
        <datalist id="cass-tables">{(tables || []).map((t) => <option key={t} value={t} />)}</datalist>
        <input className="input" style={{ maxWidth: 100 }} type="number" min={1} max={500} value={limit} onChange={(e) => setLimit(Number(e.target.value) || 20)} />
        <button className="btn dark" disabled={!table}>Ver filas</button>
      </form>
      {query && (
        <AsyncBlock res={res} feature="Filas" isEmpty={() => false}>
          {(rows) => <DataTable rows={rows} />}
        </AsyncBlock>
      )}
    </div>
  )
}

function ActivityViewer() {
  const [kind, setKind] = useState('search-history')
  const [id, setId] = useState('')
  const [type, setType] = useState('view')
  const [query, setQuery] = useState(null)
  const res = useAsync(() => ACTIVITY[query.kind].fn(query.id, query.type), [query], { enabled: !!query })
  return (
    <div className="stack">
      <p className="muted small">Estas tablas usan UUIDs como user_id / creator_id (no los IDs numéricos de Pinterest).</p>
      <form className="row" onSubmit={(e) => (e.preventDefault(), id.trim() && setQuery({ kind, id: id.trim(), type }))}>
        <select className="input" style={{ maxWidth: 240 }} value={kind} onChange={(e) => setKind(e.target.value)}>
          {Object.entries(ACTIVITY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <input className="input" style={{ maxWidth: 340 }} value={id} onChange={(e) => setId(e.target.value)} placeholder="UUID" />
        {ACTIVITY[kind].needsType && (
          <input className="input" style={{ maxWidth: 140 }} value={type} onChange={(e) => setType(e.target.value)} placeholder="event_type" />
        )}
        <button className="btn dark" disabled={!id.trim()}>Consultar</button>
      </form>
      {query && (
        <AsyncBlock res={res} feature="Actividad" isEmpty={() => false}>
          {(rows) => <DataTable rows={rows} />}
        </AsyncBlock>
      )}
    </div>
  )
}

export default function Admin() {
  const health = useAsync(api.getHealth, [])
  const root = useAsync(api.getRoot, [])
  const cassHealth = useAsync(api.getCassandraHealth, [])
  const tables = useAsync(api.getCassandraTables, [])
  const stats = useAsync(api.getDgraphStats, [])

  return (
    <>
      <h1 className="page-title">Estado del sistema</h1>
      <p className="page-sub">Salud de las bases de datos y herramientas de inspección (sólo lectura).</p>

      <div className="two-col">
        <Section title="Servicios" actions={<button className="btn small" onClick={() => (health.reload(), root.reload())}>Actualizar</button>}>
          {root.error ? (
            <ErrorState error={root.error} onRetry={root.reload} />
          ) : (
            <p className="small">
              Backend: {root.loading ? '…' : <span className="badge ok">conectado</span>} <span className="muted mono">{root.data?.message}</span>
            </p>
          )}
          <AsyncBlock res={health} feature="Health" skeleton={<SkeletonList count={4} />}>
            {(h) => (
              <dl className="kv">
                {Object.entries(h).map(([k, v]) => (
                  <div key={k} style={{ display: 'contents' }}>
                    <dt>{k}</dt>
                    <dd>
                      {v === 'OK' ? <span className="badge ok">OK</span> : <span className="badge bad">Error</span>}{' '}
                      {v !== 'OK' && <span className="muted mono">{v}</span>}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </AsyncBlock>
        </Section>

        <Section title="Cobertura de la API" subtitle="Especificación del frontend vs. /openapi.json">
          <Coverage />
        </Section>
      </div>

      <Section title="Estadísticas del grafo" source="Dgraph">
        <AsyncBlock res={stats} feature="Estadísticas de Dgraph" isEmpty={(d) => !d}>
          {(s) => (
            <div className="card-grid">
              {Object.entries(s).map(([k, v]) => (
                <div key={k} className="card">
                  <div className="muted small">{k}</div>
                  <div style={{ fontSize: '1.6rem', fontWeight: 700 }}>{typeof v === 'object' ? JSON.stringify(v) : String(v)}</div>
                </div>
              ))}
            </div>
          )}
        </AsyncBlock>
      </Section>

      <Section title="Cassandra" source="Cassandra">
        <div className="stack">
          <div className="small">
            Estado:{' '}
            {cassHealth.loading ? '…' : cassHealth.error ? (
              <span className="badge bad">{cassHealth.error.message}</span>
            ) : (
              <>
                <span className="badge ok">{cassHealth.data?.status}</span> keyspace <code>{cassHealth.data?.keyspace}</code>
              </>
            )}
          </div>
          <div className="small">
            Tablas:{' '}
            {tables.loading ? '…' : tables.error ? (
              tables.error.routeMissing ? <UnavailableState feature="Tablas" /> : <span className="badge bad">{tables.error.message}</span>
            ) : tables.data?.length ? (
              <span className="chips" style={{ display: 'inline-flex' }}>{tables.data.map((t) => <span key={t} className="chip">{t}</span>)}</span>
            ) : (
              <span className="badge warn">El keyspace no tiene tablas (¿falta ejecutar schema/init y el populate?)</span>
            )}
          </div>
          <h3 style={{ marginTop: 12 }}>Explorar filas</h3>
          <RowsViewer tables={tables.data} />
          <h3 style={{ marginTop: 12 }}>Tablas de actividad</h3>
          <ActivityViewer />
        </div>
      </Section>
    </>
  )
}
