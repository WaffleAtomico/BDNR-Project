import { useEffect, useRef, useState } from 'react'
import SmartImage from '../components/SmartImage.jsx'
import { DEMO_USER, createPin, uploadImage } from '../api/client.js'
import { newId } from '../lib/normalize.js'
import { usePinModal } from '../components/PinModal.jsx'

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
  const [upload, setUpload] = useState({ status: 'idle', key: null, error: null })
  const [form, setForm] = useState({ title: '', description: '', tags: '', url: '' })
  const [save, setSave] = useState({ status: 'idle', error: null, pin: null })

  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview])

  function pick(f) {
    const err = validate(f)
    setFileError(err)
    setUpload({ status: 'idle', key: null, error: null })
    if (err) {
      setFile(null)
      setPreview(null)
      return
    }
    setFile(f)
    setPreview(URL.createObjectURL(f))
  }

  async function doUpload() {
    setUpload({ status: 'sending', key: null, error: null })
    try {
      const r = await uploadImage(file, 'images')
      setUpload({ status: 'done', key: r?.data?.key, error: null })
    } catch (err) {
      setUpload({ status: 'error', key: null, error: err })
    }
  }

  async function submit(e) {
    e.preventDefault()
    setSave({ status: 'sending', error: null, pin: null })
    const pin = {
      pin_id: String(Date.now()) + Math.floor(Math.random() * 1000),
      title: form.title.trim(),
      description: form.description.trim(),
      // R2 sólo devuelve una key (no URL pública): se usa la URL que indique el usuario o la key
      url: form.url.trim() || upload.key || '',
      tags: form.tags.split(',').map((t) => t.trim()).filter(Boolean),
      author_id: DEMO_USER.id,
      created_at: new Date().toISOString(),
      size_bytes: file?.size || 0,
      save_count: 0,
    }
    try {
      await createPin(pin)
      setSave({ status: 'done', error: null, pin })
    } catch (err) {
      setSave({ status: 'error', error: err.message, pin: null })
    }
  }

  const canSave = form.title.trim() && (form.url.trim() || upload.key) && save.status !== 'sending'

  return (
    <>
      <h1 className="page-title">Crear pin</h1>
      <p className="page-sub">Sube una imagen a Cloudflare R2 y publica el pin en MongoDB.</p>
      <div className="upload-layout">
        <div className="stack">
          {preview ? (
            <>
              <SmartImage key={preview} src={preview} ratio={1.25} />
              <button className="btn" onClick={() => inputRef.current?.click()}>
                Cambiar imagen
              </button>
            </>
          ) : (
            <div
              className={`dropzone ${drag ? 'drag' : ''}`}
              onClick={() => inputRef.current?.click()}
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
              <div style={{ fontSize: 36 }}>⬆️</div>
              <strong>Arrastra una imagen o haz clic</strong>
              <span className="small">PNG, JPG, JPEG o GIF · máx. 5 MB</span>
            </div>
          )}
          <input ref={inputRef} type="file" accept=".png,.jpg,.jpeg,.gif,image/png,image/jpeg,image/gif" hidden onChange={(e) => pick(e.target.files?.[0])} />
          {fileError && <p className="form-error">{fileError}</p>}
          {file && (
            <>
              <div className="muted small">
                {file.name} · {(file.size / 1024).toFixed(0)} KB
              </div>
              <button className="btn dark" onClick={doUpload} disabled={upload.status === 'sending'}>
                {upload.status === 'sending' ? 'Subiendo…' : 'Subir a R2'}
              </button>
            </>
          )}
          {upload.status === 'done' && (
            <p className="form-ok">
              Subida correcta. Key: <code>{upload.key}</code>
            </p>
          )}
          {upload.status === 'error' &&
            (upload.error?.routeMissing ? (
              <div className="notice">
                🚧 <strong>Subida a R2 no disponible:</strong> el backend no expone <code>POST /r2/upload</code>. Puedes publicar el pin igualmente
                indicando una URL de imagen.
              </div>
            ) : (
              <p className="form-error">No se pudo subir: {upload.error?.message}</p>
            ))}
        </div>

        <form className="stack" onSubmit={submit}>
          <div className="notice">
            Integración incompleta: R2 devuelve una <em>key</em>, no una URL pública. Para que la imagen se vea en el feed, indica una URL pública de la
            imagen.
          </div>
          <div className="field">
            <label>Título *</label>
            <input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required maxLength={200} />
          </div>
          <div className="field">
            <label>Descripción</label>
            <textarea className="textarea" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
          <div className="field">
            <label>URL de la imagen {upload.key ? '(opcional, si no se usa la key de R2)' : '*'}</label>
            <input className="input" type="url" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://…" />
          </div>
          <div className="field">
            <label>Etiquetas (separadas por coma)</label>
            <input className="input" value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder="Animals, DIY" />
          </div>
          <div className="field">
            <label>Tablero</label>
            <select className="input" disabled title="Próximamente: no hay endpoint para guardar pines en tableros">
              <option>Próximamente</option>
            </select>
          </div>
          {save.status === 'error' && <p className="form-error">No se pudo publicar: {save.error}</p>}
          {save.status === 'done' && (
            <p className="form-ok">
              ¡Pin publicado! ID {save.pin.pin_id}.{' '}
              <button type="button" className="btn small" onClick={() => openPin({ id: save.pin.pin_id, image: save.pin.url, title: save.pin.title })}>
                Ver pin
              </button>
            </p>
          )}
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button className="btn primary" disabled={!canSave}>
              {save.status === 'sending' ? 'Publicando…' : 'Publicar pin'}
            </button>
          </div>
        </form>
      </div>
    </>
  )
}
