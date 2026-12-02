import { useEffect, useRef, useState } from 'react'
import { ImagePlus, Trash2, TriangleAlert } from 'lucide-react'
import SmartImage from '../components/SmartImage.jsx'
import {
  DEMO_USER,
  createPin,
  deleteUploadedImage,
  getUploadedImages,
  uploadImage,
} from '../api/client.js'
import { usePinModal } from '../components/PinModal.jsx'
import { useAsync } from '../lib/useAsync.js'

const ALLOWED = ['image/png', 'image/jpeg', 'image/gif']
const MAX_BYTES = 5 * 1024 * 1024

function validate(file) {
  if (!file) return 'Selecciona un archivo.'
  const ext = file.name.split('.').pop().toLowerCase()
  if (!ALLOWED.includes(file.type) && !['png', 'jpg', 'jpeg', 'gif'].includes(ext)) return 'Formato no permitido: usa PNG, JPG, JPEG o GIF.'
  if (file.size > MAX_BYTES) return `El archivo pesa ${(file.size / 1024 / 1024).toFixed(1)} MB; el máximo es 5 MB.`
  return null
}

export default function Upload() {
  const { openPin } = usePinModal()
  const inputRef = useRef(null)
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const [fileError, setFileError] = useState(null)
  const [drag, setDrag] = useState(false)
  const [form, setForm] = useState({ title: '', description: '', tags: '', url: '' })
  const [save, setSave] = useState({ status: 'idle', error: null, pin: null })
  const uploaded = useAsync(() => getUploadedImages(12), [])

  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview])

  function pick(f) {
    const err = validate(f)
    setFileError(err)
    if (err) {
      setFile(null)
      setPreview(null)
      return
    }
    setFile(f)
    setPreview(URL.createObjectURL(f))
    setForm((prev) => ({ ...prev, url: '' }))
  }

  function chooseUploaded(item) {
    setFile(null)
    setPreview(null)
    setFileError(null)
    setForm((prev) => ({ ...prev, url: item.url }))
  }

  async function removeUploaded(e, key) {
    e.stopPropagation()
    try {
      await deleteUploadedImage(key)
      uploaded.reload()
    } catch {
      // El fallo al borrar no debe bloquear la publicación.
    }
  }

  async function submit(e) {
    e.preventDefault()
    setSave({ status: 'sending', error: null, pin: null })
    try {
      let url = form.url.trim()
      if (file) {
        const r = await uploadImage(file, 'images')
        url = r?.data?.url || url
        uploaded.reload()
      }
      if (!url) throw new Error('Selecciona una imagen de tu computadora o pega una URL.')

      const pin = {
        pin_id: String(Date.now()) + Math.floor(Math.random() * 1000),
        title: form.title.trim(),
        description: form.description.trim(),
        url,
        tags: form.tags.split(',').map((t) => t.trim()).filter(Boolean),
        author_id: DEMO_USER.id,
        created_at: new Date().toISOString(),
        size_bytes: file?.size || 0,
        save_count: 0,
      }
      await createPin(pin)
      setSave({ status: 'done', error: null, pin })
    } catch (err) {
      setSave({ status: 'error', error: err.message, pin: null })
    }
  }

  const canSave = form.title.trim() && (file || form.url.trim()) && save.status !== 'sending'
  const imageSrc = preview || form.url.trim()

  return (
    <>
      <h1 className="page-title">Crear pin</h1>
      <div className="upload-layout">
        <div className="stack">
          <input
            ref={inputRef}
            type="file"
            accept=".png,.jpg,.jpeg,.gif,image/png,image/jpeg,image/gif"
            className="visually-hidden"
            onChange={(e) => pick(e.target.files?.[0])}
          />
          {imageSrc ? (
            <>
              <SmartImage key={imageSrc} src={imageSrc} ratio={1.25} />
              <button className="btn" onClick={() => inputRef.current?.click()}>
                Cambiar imagen
              </button>
            </>
          ) : (
            <label
              className={`dropzone ${drag ? 'drag' : ''}`}
              onDragOver={(e) => {
                e.preventDefault()
                setDrag(true)
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault()
                setDrag(false)
                pick(e.dataTransfer.files?.[0])
              }}
            >
              <ImagePlus size={32} strokeWidth={1.5} aria-hidden="true" />
              <strong>Arrastra una imagen o haz clic</strong>
              <span className="small">PNG, JPG, JPEG o GIF · máx. 5 MB</span>
            </label>
          )}
          {fileError && <p className="form-error">{fileError}</p>}
          {file && (
            <div className="muted small">
              {file.name} · {(file.size / 1024).toFixed(0)} KB · se subirá a R2 al publicar
            </div>
          )}

          {uploaded.data?.length > 0 && (
            <div className="field">
              <label>Imágenes ya subidas</label>
              <div className="upload-thumbs">
                {uploaded.data.map((item) => (
                  <div key={item.key} className={`upload-thumb ${form.url === item.url ? 'active' : ''}`}>
                    <button type="button" className="upload-thumb-pick" onClick={() => chooseUploaded(item)} title="Usar esta imagen">
                      <img src={item.url} alt="" loading="lazy" />
                    </button>
                    <button
                      type="button"
                      className="upload-thumb-del"
                      aria-label="Borrar imagen"
                      onClick={(e) => removeUploaded(e, item.key)}
                    >
                      <Trash2 size={12} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <form className="stack" onSubmit={submit}>
          <div className="field">
            <label>Título</label>
            <input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required maxLength={200} />
          </div>
          <div className="field">
            <label>Descripción</label>
            <textarea className="textarea" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
          <div className="field">
            <label>URL de la imagen (opcional)</label>
            <input
              className="input"
              type="url"
              value={form.url}
              onChange={(e) => {
                setForm({ ...form, url: e.target.value })
                setFile(null)
                setPreview(null)
              }}
              placeholder="Se llena sola al subir desde tu computadora"
            />
          </div>
          <div className="field">
            <label>Etiquetas</label>
            <input className="input" value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder="Animals, DIY" />
          </div>
          {save.status === 'error' && (
            <p className="form-error">
              <TriangleAlert size={14} aria-hidden="true" /> No se pudo publicar: {save.error}
            </p>
          )}
          {save.status === 'done' && (
            <p className="form-ok">
              Pin publicado.{' '}
              <button type="button" className="btn small" onClick={() => openPin({ id: save.pin.pin_id, image: save.pin.url, title: save.pin.title })}>
                Ver pin
              </button>
            </p>
          )}
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button className="btn primary" disabled={!canSave}>
              {save.status === 'sending' ? (file ? 'Subiendo y publicando…' : 'Publicando…') : 'Publicar pin'}
            </button>
          </div>
        </form>
      </div>
    </>
  )
}
