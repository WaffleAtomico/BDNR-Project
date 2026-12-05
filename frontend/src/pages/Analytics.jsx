import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ChartColumn, RefreshCw, Sparkles } from 'lucide-react'
import Section from '../components/Section.jsx'
import ActivityFeed from '../components/ActivityFeed.jsx'
import { ColumnChart, HBarChart, StatTile } from '../components/Charts.jsx'
import { AsyncBlock, EmptyState, SkeletonList } from '../components/States.jsx'
import { useAsync } from '../lib/useAsync.js'
import { normalizePins } from '../lib/normalize.js'
import { KIND_LABELS, byDateDesc, countBy, dayKey, fromTypedEvent, fromUserEvent, isRedundantClick, loadBoardActivity } from '../lib/activity.js'
import {
  DEMO_IDS,
  DEMO_USER,
  getCategoryInteractions,
  getInteractionActivity,
  getRecentPins,
  getSearchHistory,
  getUserActivity,
  getUserBoards,
  getUserEvents,
  logSearch,
  recordBoardEvent,
  recordCategories,
  recordInteraction,
  toUuid,
  trackAt,
} from '../api/client.js'

const DAYS = 14

// Todas las consultas de analítica de Cassandra, en paralelo. Una que falle no tumba las demás.
async function loadAnalytics() {
  const safe = (p) => p.catch(() => [])
  const [events, activity, searches, categories, boards, onMyPins] = await Promise.all([
    safe(getUserEvents(DEMO_USER.id, { limit: 1000 }).then((r) => r.filter((e) => !isRedundantClick(e)))),
    safe(getUserActivity(DEMO_USER.uuid, 1000)),
    safe(getSearchHistory(DEMO_USER.uuid, 500)),
    safe(getCategoryInteractions(DEMO_USER.uuid, 1000)),
    safe(loadBoardActivity(200)),
    safe(getInteractionActivity(DEMO_USER.uuid, 200)),
  ])
  return { events, activity, searches, categories, boards, onMyPins }
}

function lastDays(n) {
  const out = []
  const today = new Date()
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i)
    out.push({
      key: dayKey(d),
      label: d.toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short' }),
      short: d.toLocaleDateString('es-MX', { day: 'numeric', month: 'numeric' }),
    })
  }
  return out
}

// ---------- Actividad de ejemplo ----------
const pick = (list) => list[Math.floor(Math.random() * list.length)]
function randomDate(daysBack) {
  const d = new Date()
  d.setDate(d.getDate() - Math.floor(Math.random() * daysBack))
  d.setHours(8 + Math.floor(Math.random() * 14), Math.floor(Math.random() * 60), Math.floor(Math.random() * 60), Math.floor(Math.random() * 1000))
  return d > new Date() ? new Date(Date.now() - Math.random() * 3600e3) : d
}

// Escribe ~2 semanas de actividad realista del usuario demo con pines y tableros reales
async function seedActivity(onProgress) {
  const pins = normalizePins(await getRecentPins()).filter((p) => p.image && p.tags.length && p.title !== 'string')
  const boards = await getUserBoards(DEMO_USER.id).catch(() => [])
  if (!pins.length) throw new Error('No hay pines en MongoDB para generar actividad')
  const total = 45
  for (let i = 0; i < total; i++) {
    const pin = pick(pins)
    const date = randomDate(DAYS)
    const r = Math.random()
    const kind = r < 0.6 ? 'view' : r < 0.85 ? 'like' : 'save'
    const level = kind === 'view' ? 2 : kind === 'like' ? 4 : 5
    await Promise.all([
      trackAt(kind, 'post', pin.id, { source: 'ejemplo' }, date.toISOString()),
      recordCategories(pin.tags, level, { date: date.toISOString() }),
      recordInteraction(pin.id, pin.authorId, kind, date.toISOString()),
    ])
    onProgress(Math.round(((i + 1) / (total + 12)) * 100))
  }
  // Búsquedas con etiquetas de esos pines
  const tags = [...new Set(pins.flatMap((p) => p.tags))]
  for (let i = 0; i < 8; i++) {
    const date = randomDate(DAYS).toISOString()
    const tag = pick(tags)
    await Promise.all([logSearch(DEMO_USER.id, tag, date).catch(() => {}), recordCategories([tag], 1, { date })])
  }
  // Visitas a tableros
  for (const b of boards.slice(0, 4)) await recordBoardEvent('view', b, randomDate(DAYS).toISOString())
  // Otros usuarios interactuando con el pin del usuario demo
  for (let i = 0; i < 6; i++) {
    await recordInteraction(DEMO_IDS.pin, DEMO_USER.id, pick(['view', 'view', 'like', 'save']), randomDate(DAYS).toISOString(), toUuid(`ejemplo-${i}`))
  }
  onProgress(100)
}

export default function Analytics() {
  const res = useAsync(loadAnalytics, [])
  const [seeding, setSeeding] = useState(null)
  const [seedError, setSeedError] = useState(null)

  async function seed() {
    setSeedError(null)
    setSeeding(0)
    try {
      await seedActivity(setSeeding)
      res.reload()
    } catch (e) {
      setSeedError(e.message)
    } finally {
      setSeeding(null)
    }
  }

  const actions = (
    <div className="row">
      <button className="btn small" onClick={res.reload} disabled={res.loading}>
        <RefreshCw size={14} aria-hidden="true" /> Actualizar
      </button>
      <button className="btn small dark" onClick={seed} disabled={seeding != null} title="Escribe en Cassandra actividad de los últimos 14 días con pines reales">
        <Sparkles size={14} aria-hidden="true" /> {seeding != null ? `Generando… ${seeding}%` : 'Generar actividad de ejemplo'}
      </button>
    </div>
  )

  return (
    <>
      <div className="section-head">
        <div>
          <h1 className="page-title">Analítica</h1>
          <p className="muted" style={{ margin: 0 }}>
            Actividad de @{DEMO_USER.username} registrada en Cassandra.
          </p>
        </div>
        {actions}
      </div>
      {seedError && <p className="form-error">{seedError}</p>}

      <AsyncBlock
        res={res}
        feature="Analítica"
        skeleton={<SkeletonList count={8} />}
        isEmpty={(d) => !d.events.length && !d.activity.length && !d.searches.length && !d.categories.length}
        empty={
          <EmptyState title="Todavía no hay actividad" text="Navega por la app o genera actividad de ejemplo para ver las métricas." icon={ChartColumn} />
        }
      >
        {(d) => <Dashboard data={d} />}
      </AsyncBlock>
    </>
  )
}

function Dashboard({ data }) {
  const { events, activity, searches, categories, boards, onMyPins } = data
  const typed = activity.map(fromTypedEvent)
  const count = (k) => typed.filter((e) => e.kind === k).length

  // Actividad diaria: todos los eventos de events_by_user de los últimos 14 días
  const perDay = countBy(events, (e) => dayKey(e.event_time))
  const dayMap = new Map(perDay.map((x) => [x.label, x.value]))
  const days = lastDays(DAYS).map((d) => ({ ...d, value: dayMap.get(d.key) || 0 }))

  const byKind = countBy(typed, (e) => KIND_LABELS[e.kind] || e.kind)
  const topCategories = countBy(categories, (c) => c.category_tag, (c) => c.interaction_level || 1).slice(0, 8)
  const topSearches = countBy(searches, (s) => s.search_query?.trim()).slice(0, 8)
  const onMyPinsByAction = countBy(onMyPins, (r) => KIND_LABELS[r.action_type] || r.action_type)

  const recent = [...events.map(fromUserEvent), ...boards].sort(byDateDesc).slice(0, 12)

  return (
    <>
      <div className="stat-grid">
        <StatTile label="Vistas" value={count('view')} />
        <StatTile label="Me gusta" value={count('like')} />
        <StatTile label="Guardados" value={count('save')} />
        <StatTile label="Búsquedas" value={searches.length} />
        <StatTile label="Categorías exploradas" value={new Set(categories.map((c) => c.category_tag)).size} />
        <StatTile label="Visitas a tableros" value={boards.filter((b) => b.kind === 'board_view').length} />
      </div>

      <Section title="Actividad diaria" subtitle={`Eventos por día, últimos ${DAYS} días`}>
        <div className="card">
          <ColumnChart data={days} label="Eventos por día" />
        </div>
      </Section>

      <div className="two-col">
        <Section title="Acciones por tipo">
          <div className="card">
            {byKind.length ? <HBarChart data={byKind} label="Acciones por tipo" /> : <p className="muted small">Sin acciones registradas.</p>}
          </div>
        </Section>
        <Section title="Categorías con más interés" subtitle="Suma del nivel de interacción">
          <div className="card">
            {topCategories.length ? (
              <HBarChart data={topCategories} label="Categorías con más interés" linkFor={(c) => `/explore?tag=${encodeURIComponent(c.label)}`} />
            ) : (
              <p className="muted small">Sin categorías todavía.</p>
            )}
          </div>
        </Section>
        <Section title="Búsquedas más frecuentes">
          <div className="card">
            {topSearches.length ? (
              <HBarChart data={topSearches} label="Búsquedas más frecuentes" linkFor={(s) => `/explore?tag=${encodeURIComponent(s.label)}`} />
            ) : (
              <p className="muted small">Sin búsquedas todavía.</p>
            )}
          </div>
        </Section>
        <Section title="Interacciones en tus pines" subtitle="Lo que otros hacen con lo que publicas">
          <div className="card">
            {onMyPinsByAction.length ? (
              <HBarChart data={onMyPinsByAction} label="Interacciones en tus pines" />
            ) : (
              <p className="muted small">Nadie ha interactuado con tus pines todavía.</p>
            )}
          </div>
        </Section>
      </div>

      <Section title="Actividad reciente" actions={<Link to="/profile" className="btn small ghost">Ver todo en tu perfil</Link>}>
        {recent.length ? <ActivityFeed items={recent} /> : <p className="muted small">Sin actividad reciente.</p>}
      </Section>
    </>
  )
}
