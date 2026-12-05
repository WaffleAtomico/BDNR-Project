import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ChartColumn, CircleAlert, CircleCheck, Database, Table } from 'lucide-react'
import Section from '../components/Section.jsx'
import { AsyncBlock, EmptyState, ErrorState, SkeletonList } from '../components/States.jsx'
import { useAsync } from '../lib/useAsync.js'
import * as api from '../api/client.js'

function DataTable({ rows }) {
  if (!Array.isArray(rows)) rows = rows ? [rows] : []
  if (!rows.length) return <EmptyState title="Sin filas" icon={Table} />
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

function RowsViewer({ tables }) {
  const [table, setTable] = useState('')
  const [limit, setLimit] = useState(20)
  const [query, setQuery] = useState(null)
  const res = useAsync(() => api.getCassandraRows(query.table, query.limit), [query?.table, query?.limit], { enabled: !!query })
  return (
    <div className="stack">
      <form className="row" onSubmit={(e) => (e.preventDefault(), table && setQuery({ table, limit }))}>
        <select className="input" style={{ maxWidth: 260 }} value={table} onChange={(e) => setTable(e.target.value)} aria-label="Tabla">
          <option value="">Selecciona una tabla</option>
          {(tables || []).map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <input className="input" style={{ maxWidth: 100 }} type="number" min={1} max={500} value={limit} onChange={(e) => setLimit(Number(e.target.value) || 20)} aria-label="Límite de filas" />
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

export default function Admin() {
  const health = useAsync(api.getHealth, [])
  const cassHealth = useAsync(api.getCassandraHealth, [])
  const tables = useAsync(api.getCassandraTables, [])
  const stats = useAsync(api.getDgraphStats, [])

  return (
    <>
      <div className="section-head">
        <h1 className="page-title">Estado del sistema</h1>
        <Link to="/analytics" className="btn dark small">
          <ChartColumn size={15} aria-hidden="true" /> Ver analítica de actividad
        </Link>
      </div>

      <div className="two-col">
        <Section title="Servicios" actions={<button className="btn small" onClick={() => health.reload()}>Actualizar</button>}>
          <AsyncBlock res={health} feature="Servicios" skeleton={<SkeletonList count={4} />}>
            {(h) => (
              <dl className="kv">
                {Object.entries(h).map(([k, v]) => (
                  <div key={k} style={{ display: 'contents' }}>
                    <dt>{k}</dt>
                    <dd>
                      {v === 'OK' ? (
                        <span className="badge ok"><CircleCheck size={12} aria-hidden="true" /> OK</span>
                      ) : (
                        <span className="badge bad"><CircleAlert size={12} aria-hidden="true" /> Error</span>
                      )}{' '}
                      {v !== 'OK' && <span className="muted mono">{v}</span>}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </AsyncBlock>
        </Section>

        <Section title="Grafo">
          <AsyncBlock res={stats} feature="Estadísticas" isEmpty={(d) => !d} skeleton={<SkeletonList count={4} />}>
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
      </div>

      <Section title="Cassandra">
        <div className="stack">
          <div className="small">
            Estado:{' '}
            {cassHealth.loading ? '…' : cassHealth.error ? (
              <span className="badge bad">Error</span>
            ) : (
              <>
                <span className="badge ok">{cassHealth.data?.status}</span> keyspace <code>{cassHealth.data?.keyspace}</code>
              </>
            )}
          </div>
          <RowsViewer tables={tables.data} />
          {tables.error && <ErrorState error={tables.error} onRetry={tables.reload} />}
          {!tables.loading && !tables.error && tables.data?.length === 0 && <EmptyState title="No hay tablas disponibles" icon={Database} />}
        </div>
      </Section>
    </>
  )
}
