export default function Section({ title, subtitle, source, actions, children }) {
  return (
    <section className="section">
      <div className="section-head">
        <div>
          <h2>
            {title} {source && <span className={`src src-${source.toLowerCase()}`}>{source}</span>}
          </h2>
          {subtitle && <p className="muted">{subtitle}</p>}
        </div>
        {actions && <div className="section-actions">{actions}</div>}
      </div>
      {children}
    </section>
  )
}
