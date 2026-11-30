import { useState } from 'react'
import {
  asList,
  getCassandraHealth,
  getCassandraRows,
  getCassandraTables,
  getDgraphStats,
  getHealth,
} from '../api/client.js'
import { useAsync } from '../hooks.js'
import { EmptyState, ErrorState, Section, Spinner } from '../components/ui.jsx'

export default function Admin() {
  const health = useAsync(getHealth, [])
  const cassHealth = useAsync(getCassandraHealth, [])
  const stats = useAsync(getDgraphStats, [])
  const tables = useAsync(async () => asList(await getCassandraTables()), [])
  const [table, setTable] = useState('')
  const rows = useAsync(
    () => (table ? getCassandraRows(table, 50) : Promise.resolve([])),
    [table],
  )

  const healthEntries = health.data ? Object.entries(health.data) : []

  return (
    <div className="page">
      <div className="hero">
        <h1>Estado del sistema</h1>
        <p className="muted">Panel de depuración. Solo lectura.</p>
      </div>

      <Section title="Servicios" subtitle="GET /health">
        {health.loading && <Spinner />}
        {health.error && <ErrorState error={health.error} onRetry={health.retry} />}
        {!!healthEntries.length && (
          <div className="status-grid">
            {healthEntries.map(([service, status]) => {
              const ok = String(status).toUpperCase() === 'OK'
              return (
                <div className={`status-card ${ok ? 'ok' : 'bad'}`} key={service}>
                  <span className="status-dot" aria-hidden="true" />
                  <div>
                    <strong>{service}</strong>
                    <p className="small">{status}</p>
                  </div>
                </div>
              )
            })}
          </div>
        )}
        <p className="muted small">
          Cassandra directo: {cassHealth.loading ? '…' : cassHealth.error ? 'sin respuesta' : cassHealth.data?.status} ·
          keyspace {cassHealth.data?.keyspace || '—'}
        </p>
      </Section>

      <Section title="Dgraph" subtitle="GET /dgraph/stats">
        {stats.loading && <Spinner />}
        {stats.error && <ErrorState error={stats.error} onRetry={stats.retry} />}
        {stats.data && (
          <div className="status-grid">
            {Object.entries(stats.data).map(([node, count]) => (
              <div className="status-card" key={node}>
                <div>
                  <strong>{count}</strong>
                  <p className="small">{node}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section title="Tablas de Cassandra" subtitle="GET /cassandra/rows/{table}">
        {tables.loading && <Spinner />}
        {tables.error && <ErrorState error={tables.error} onRetry={tables.retry} />}
        {!!tables.data?.length && (
          <>
            <label className="inline-label">
              Tabla
              <select value={table} onChange={(e) => setTable(e.target.value)}>
                <option value="">Selecciona una tabla…</option>
                {tables.data.map((name) => (
                  <option value={typeof name === 'string' ? name : name.table_name || name.name} key={typeof name === 'string' ? name : JSON.stringify(name)}>
                    {typeof name === 'string' ? name : name.table_name || name.name}
                  </option>
                ))}
              </select>
            </label>

            {!table && <EmptyState icon="🔎" title="Elige una tabla" />}
            {table && rows.loading && <Spinner />}
            {table && rows.error && <ErrorState error={rows.error} onRetry={rows.retry} />}
            {table && !!rows.data?.length && (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      {Object.keys(rows.data[0]).map((column) => <th key={column}>{column}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.data.map((row, i) => (
                      <tr key={i}>
                        {Object.keys(rows.data[0]).map((column) => (
                          <td key={column}>{formatCell(row[column])}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {table && !rows.loading && !rows.error && rows.data?.length === 0 && (
              <EmptyState icon="🗃️" title="Tabla vacía" />
            )}
          </>
        )}
      </Section>
    </div>
  )
}

function formatCell(value) {
  if (value == null) return '—'
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}
