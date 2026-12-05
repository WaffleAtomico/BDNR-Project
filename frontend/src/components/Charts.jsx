import { Link } from 'react-router-dom'

// Gráficos simples en HTML/CSS: una sola serie, un solo color (--viz-1), valores visibles.

export function StatTile({ label, value, hint }) {
  return (
    <div className="stat-tile">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {hint && <div className="muted small">{hint}</div>}
    </div>
  )
}

// Barras horizontales: magnitud por categoría, con el valor escrito al lado de cada barra
export function HBarChart({ data, format = (v) => v, linkFor, label }) {
  const max = Math.max(1, ...data.map((d) => d.value))
  return (
    <div className="hbar-chart" role="table" aria-label={label}>
      {data.map((d) => {
        const name = linkFor ? (
          <Link to={linkFor(d)} className="hbar-label" title={d.label}>
            {d.label}
          </Link>
        ) : (
          <span className="hbar-label" title={d.label}>
            {d.label}
          </span>
        )
        return (
          <div key={d.label} className="hbar-row" role="row" tabIndex={0} title={`${d.label}: ${format(d.value)}`}>
            <span role="rowheader">{name}</span>
            <span className="hbar-track" role="cell">
              <span className="hbar-fill" style={{ width: `${(d.value / max) * 100}%` }} />
            </span>
            <span className="hbar-value" role="cell">
              {format(d.value)}
            </span>
          </div>
        )
      })}
    </div>
  )
}

// Columnas por día. El valor de cada columna aparece al pasar el cursor o enfocar,
// y la tabla debajo da los mismos datos sin depender del hover.
export function ColumnChart({ data, label, format = (v) => v }) {
  const max = Math.max(1, ...data.map((d) => d.value))
  const ticks = [max, Math.round(max / 2), 0]
  return (
    <figure className="col-chart" aria-label={label}>
      <div className="col-plot">
        <div className="col-axis" aria-hidden="true">
          {ticks.map((t, i) => (
            <span key={i}>{t}</span>
          ))}
        </div>
        <div className="col-bars">
          {data.map((d) => (
            <div key={d.key} className="col" tabIndex={0} aria-label={`${d.label}: ${format(d.value)}`}>
              <span className="col-tip" role="tooltip">
                <strong>{format(d.value)}</strong> {d.label}
              </span>
              <span className="col-fill" style={{ height: `${(d.value / max) * 100}%` }} />
            </div>
          ))}
        </div>
      </div>
      <div className="col-labels" aria-hidden="true">
        {data.map((d, i) => (
          <span key={d.key}>{i % 2 === 0 || data.length <= 8 ? d.short : ''}</span>
        ))}
      </div>
      <details className="chart-table">
        <summary>Ver datos</summary>
        <table className="data">
          <thead>
            <tr>
              <th>Día</th>
              <th>Eventos</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.key}>
                <td>{d.label}</td>
                <td>{format(d.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  )
}
