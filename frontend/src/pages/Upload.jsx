import { useEffect, useState } from 'react'
import { DEMO, createPin, uploadImage } from '../api/client.js'

const MAX_BYTES = 5 * 1024 * 1024
const ALLOWED = ['image/png', 'image/jpeg', 'image/gif']

export default function Upload() {
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const [upload, setUpload] = useState({ loading: false, error: null, data: null })
  const [form, setForm] = useState({ title: '', description: '', tags: '' })
  const [saved, setSaved] = useState(null)
  const [saveError, setSaveError] = useState(null)

  useEffect(() => {
    if (!file) return setPreview(null)
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  function pickFile(next) {
    setSaved(null)
    setSaveError(null)
    setUpload({ loading: false, error: null, data: null })
    if (!next) return setFile(null)
    if (!ALLOWED.includes(next.type)) {
      setFile(null)
      return setUpload({ loading: false, error: new Error('Formato no válido. Usa PNG, JPG o GIF.'), data: null })
    }
    if (next.size > MAX_BYTES) {
      setFile(null)
      return setUpload({ loading: false, error: new Error('La imagen supera los 5 MB.'), data: null })
    }
    setFile(next)
  }

  async function onUpload(e) {
    e.preventDefault()
    if (!file) return
    setUpload({ loading: true, error: null, data: null })
    try {
      const res = await uploadImage(file)
      if (!res?.success) throw new Error(res?.message || 'La subida no se completó.')
      setUpload({ loading: false, error: null, data: res.data })
    } catch (err) {
      setUpload({ loading: false, error: err, data: null })
    }
  }

  async function onCreatePin(e) {
    e.preventDefault()
    if (!upload.data?.key && !preview) return
    setSaveError(null)
    try {
      await createPin({
        pin_id: crypto.randomUUID(),
        title: form.title.trim() || 'Pin sin título',
        description: form.description.trim(),
        // shortcoming: R2 only returns an object key and the backend has no public URL
        // builder, so the stored URL is a reference, not a renderable image. Upgrade when
        // a public URL endpoint or CDN domain exists.
        url: upload.data?.key || 'local-preview',
        tags: form.tags.split(',').map((t) => t.trim()).filter(Boolean),
        author_id: DEMO.mongoUser,
        created_at: new Date().toISOString(),
        size_bytes: file?.size || 0,
        save_count: 0,
      })
      setSaved('Pin creado en MongoDB.')
      setForm({ title: '', description: '', tags: '' })
    } catch (err) {
      setSaveError(err)
    }
  }

  return (
    <div className="page narrow">
      <div className="hero">
        <h1>Crear pin</h1>
        <p className="muted">Sube una imagen (PNG, JPG o GIF, máx. 5 MB) y guarda los metadatos.</p>
      </div>

      <div className="upload-layout">
        <form className="card" onSubmit={onUpload}>
          <h2>1. Imagen</h2>
          <label className="dropzone">
            <input
              type="file"
              accept={ALLOWED.join(',')}
              onChange={(e) => pickFile(e.target.files?.[0])}
              className="visually-hidden"
            />
            {preview ? (
              <img src={preview} alt="Vista previa" />
            ) : (
              <span>
                <strong>Haz clic para elegir una imagen</strong>
                <small>o arrástrala aquí</small>
              </span>
            )}
          </label>

          {file && (
            <p className="muted small">
              {file.name} · {(file.size / 1024).toFixed(0)} KB
            </p>
          )}
          {upload.error && (
            <p className="form-error">
              {upload.error.message}
              {upload.error.status === 404 && ' El endpoint /r2/upload no está montado en el backend actual.'}
            </p>
          )}
          {upload.data?.key && (
            <p className="form-success">
              Imagen subida: <span className="mono">{upload.data.key}</span>
              <br />
              <small>R2 devuelve una clave, no una URL pública. El pin guardará esa referencia.</small>
            </p>
          )}

          <button className="btn btn-primary" disabled={!file || upload.loading}>
            {upload.loading ? 'Subiendo…' : 'Subir imagen'}
          </button>
        </form>

        <form className="card" onSubmit={onCreatePin}>
          <h2>2. Detalles</h2>
          <label>
            Título
            <input
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              maxLength={120}
              placeholder="Un título descriptivo"
            />
          </label>
          <label>
            Descripción
            <textarea
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              rows={3}
              maxLength={500}
              placeholder="¿Qué hace especial a este pin?"
            />
          </label>
          <label>
            Etiquetas
            <input
              value={form.tags}
              onChange={(e) => setForm({ ...form, tags: e.target.value })}
              placeholder="animales, hogar, diy"
            />
            <small className="muted">Separadas por comas.</small>
          </label>
          {saveError && <p className="form-error">{saveError.message}</p>}
          {saved && <p className="form-success">{saved}</p>}
          <button className="btn btn-primary" disabled={!upload.data || !form.title.trim()}>
            Crear pin
          </button>
          <small className="muted">Publicar no será visible con imagen hasta que exista una URL pública de R2.</small>
        </form>
      </div>
    </div>
  )
}
