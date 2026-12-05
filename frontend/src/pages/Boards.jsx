import { useState } from 'react'
import { Activity, FolderOpen, Plus, Users } from 'lucide-react'
import Section from '../components/Section.jsx'
import BoardCard from '../components/BoardCard.jsx'
import Modal from '../components/Modal.jsx'
import ActivityFeed from '../components/ActivityFeed.jsx'
import { AsyncBlock, EmptyState, SkeletonList } from '../components/States.jsx'
import { useAsync } from '../lib/useAsync.js'
import { newId } from '../lib/normalize.js'
import { loadBoardActivity } from '../lib/activity.js'
import { DEMO_USER, createBoard, getRecommendedBoards, getUserBoards, recordBoardEvent } from '../api/client.js'

function CreateBoardModal({ onClose, onCreated }) {
  const [form, setForm] = useState({ title: '', description: '', tags: '' })
  const [state, setState] = useState({ sending: false, error: null })
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  async function submit(e) {
    e.preventDefault()
    if (!form.title.trim()) return
    setState({ sending: true, error: null })
    const board = {
      board_id: newId(),
      title: form.title.trim(),
      description: form.description.trim(),
      tags: form.tags.split(',').map((t) => t.trim()).filter(Boolean),
      author_id: DEMO_USER.id,
      created_at: new Date().toISOString(),
    }
    try {
      await createBoard(board)
      recordBoardEvent('create', board)
      onCreated(board)
      onClose()
    } catch (err) {
      setState({ sending: false, error: err.message })
    }
  }

  return (
    <Modal onClose={onClose}>
      <h2 style={{ marginBottom: 16 }}>Crear tablero</h2>
      <form className="stack" onSubmit={submit}>
        <div className="field">
          <label>Nombre</label>
          <input className="input" value={form.title} onChange={set('title')} placeholder="Recetas para perros" required />
        </div>
        <div className="field">
          <label>Descripción</label>
          <textarea className="textarea" value={form.description} onChange={set('description')} />
        </div>
        <div className="field">
          <label>Etiquetas</label>
          <input className="input" value={form.tags} onChange={set('tags')} placeholder="Animals, Dog Treats" />
        </div>
        {state.error && <p className="form-error">No se pudo crear: {state.error}</p>}
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn primary" disabled={state.sending || !form.title.trim()}>
            {state.sending ? 'Creando…' : 'Crear'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export default function Boards() {
  const mine = useAsync(() => getUserBoards(DEMO_USER.id), [])
  const recommended = useAsync(() => getRecommendedBoards(DEMO_USER.id, 10), [])
  const [creating, setCreating] = useState(false)
  const activity = useAsync(() => loadBoardActivity(20), [])

  return (
    <>
      <h1 className="page-title">Tableros</h1>

      <Section
        title="Tus tableros"
        actions={
          <button className="btn primary" onClick={() => setCreating(true)}>
            <Plus size={16} aria-hidden="true" /> Crear tablero
          </button>
        }
      >
        <AsyncBlock
          res={mine}
          feature="Tableros del usuario"
          empty={<EmptyState title="Aún no tienes tableros" icon={FolderOpen} />}
        >
          {(boards) => (
            <div className="board-grid">
              {boards.map((b) => (
                <BoardCard key={b.board_id} board={b} to={`/boards/${b.board_id}`} />
              ))}
            </div>
          )}
        </AsyncBlock>
      </Section>

      <Section title="Recomendados">
        <AsyncBlock
          res={recommended}
          feature="Tableros recomendados"
          empty={<EmptyState title="Sin recomendaciones por ahora" icon={Users} />}
        >
          {(boards) => (
            <div className="board-grid">
              {boards.map((b) => (
                <BoardCard key={b.board_id} board={{ ...b, title: b.board_name }} to={`/boards/${b.board_id}`} />
              ))}
            </div>
          )}
        </AsyncBlock>
      </Section>

      <Section title="Actividad en tableros">
        <AsyncBlock
          res={activity}
          feature="Actividad en tableros"
          skeleton={<SkeletonList count={4} />}
          empty={<EmptyState title="Sin actividad en tableros" text="Crea o visita un tablero y aparecerá aquí." icon={Activity} />}
        >
          {(items) => <ActivityFeed items={items.slice(0, 10)} />}
        </AsyncBlock>
      </Section>

      {creating && <CreateBoardModal onClose={() => setCreating(false)} onCreated={(b) => (mine.setData([b, ...(mine.data || [])]), setTimeout(activity.reload, 400))} />}
    </>
  )
}
