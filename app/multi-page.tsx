'use client'
// Bouton « Plusieurs pages » : photographier une facture page par page, puis en faire un PDF unique.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { MAX_PAGES, pagesOf, pagesToFile, type DocPage } from '@/lib/multipage'

interface Item extends DocPage { id: number; url: string | null }
let nextId = 1
const toItem = (p: DocPage): Item => ({ ...p, id: nextId++, url: p.file.type.startsWith('image/') ? URL.createObjectURL(p.file) : null })

const pill: React.CSSProperties = { padding: '0.5rem 0.875rem', background: '#F8F8F8', border: '1px solid #ddd', borderRadius: '0.5rem', color: '#555', fontWeight: 600, cursor: 'pointer', fontSize: '0.8rem' }

export function MultiPageButton({ current, onFile, style }: { current?: File | null; onFile: (f: File) => void; style?: React.CSSProperties }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={e => { e.stopPropagation(); setOpen(true) }} style={{ ...pill, ...style }}>
        {!current ? '📑 Plusieurs pages' : pagesOf(current).length > 1 ? '📑 Modifier les pages' : '➕ Ajouter une page'}
      </button>
      {open && <PagesDialog initial={current ? pagesOf(current) : []} onClose={() => setOpen(false)} onDone={f => { setOpen(false); onFile(f) }} />}
    </>
  )
}

function PagesDialog({ initial, onClose, onDone }: { initial: DocPage[]; onClose: () => void; onDone: (f: File) => void }) {
  const [items, setItems] = useState<Item[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const urls = useRef<string[]>([])

  const make = (pages: DocPage[]) => pages.map(p => { const it = toItem(p); if (it.url) urls.current.push(it.url); return it })
  useEffect(() => {
    setItems(make(initial))
    return () => { urls.current.forEach(u => URL.revokeObjectURL(u)); urls.current = [] }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function add(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    if (!files.length) return
    if (items.length + files.length > MAX_PAGES) { setError(`${MAX_PAGES} pages maximum par facture.`); return }
    setError('')
    const added = make(files.map(file => ({ file, rotation: 0 })))
    setItems(prev => [...prev, ...added])
  }
  const move = (i: number, d: number) => setItems(prev => { const n = [...prev];[n[i], n[i + d]] = [n[i + d], n[i]]; return n })
  const rotate = (id: number) => setItems(prev => prev.map(p => p.id === id ? { ...p, rotation: (p.rotation + 90) % 360 } : p))
  const remove = (id: number) => setItems(prev => prev.filter(p => p.id !== id))

  async function finish() {
    setBusy(true); setError('')
    try { onDone(await pagesToFile(items.map(({ file, rotation }) => ({ file, rotation })))) }
    catch (err) { setError((err as Error).message || 'Le PDF n\'a pas pu être créé.'); setBusy(false) }
  }

  const small: React.CSSProperties = { border: '1px solid #ddd', background: 'white', borderRadius: '0.35rem', width: 34, height: 34, cursor: 'pointer', fontSize: '0.95rem', padding: 0 }
  const big: React.CSSProperties = { ...pill, padding: '0.75rem 1rem', fontSize: '0.9rem', textAlign: 'center' }

  return createPortal(
    <div onClick={e => e.stopPropagation()} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: '0.75rem' }}>
      <div role="dialog" aria-modal="true" aria-label="Facture de plusieurs pages" className="card" style={{ width: '100%', maxWidth: 560, maxHeight: '92dvh', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        <div>
          <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>📑 Facture de plusieurs pages</div>
          <div style={{ fontSize: '0.8rem', color: '#666', marginTop: '0.2rem' }}>Photographiez chaque page, bien à plat et en entier. Elles seront réunies dans un seul PDF.</div>
        </div>
        {items.length > 0 && (
          <div style={{ overflowY: 'auto', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(135px, 1fr))', gap: '0.6rem' }}>
            {items.map((p, i) => (
              <div key={p.id} style={{ border: '1px solid #EDE0D6', borderRadius: '0.5rem', padding: '0.4rem', textAlign: 'center', background: '#FAFAFA' }}>
                <div style={{ fontSize: '0.78rem', fontWeight: 700, marginBottom: '0.3rem' }}>Page {i + 1}</div>
                <div style={{ height: 130, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                  {p.url
                    ? <img src={p.url} alt={`Page ${i + 1}`} style={{ maxWidth: 120, maxHeight: 120, transform: `rotate(${p.rotation}deg)` }} />
                    : <span style={{ fontSize: '0.75rem', color: '#666', wordBreak: 'break-word' }}>📄<br />{p.file.name}</span>}
                </div>
                <div style={{ display: 'flex', justifyContent: 'center', gap: '0.2rem', marginTop: '0.35rem', flexWrap: 'wrap' }}>
                  <button type="button" style={{ ...small, opacity: i === 0 ? 0.35 : 1 }} disabled={busy || i === 0} onClick={() => move(i, -1)} title="Avancer la page" aria-label={`Avancer la page ${i + 1}`}>‹</button>
                  <button type="button" style={{ ...small, opacity: i === items.length - 1 ? 0.35 : 1 }} disabled={busy || i === items.length - 1} onClick={() => move(i, 1)} title="Reculer la page" aria-label={`Reculer la page ${i + 1}`}>›</button>
                  {p.url && <button type="button" style={small} disabled={busy} onClick={() => rotate(p.id)} title="Tourner" aria-label={`Tourner la page ${i + 1}`}>↻</button>}
                  <button type="button" style={{ ...small, color: 'var(--red)' }} disabled={busy} onClick={() => remove(p.id)} title="Retirer" aria-label={`Retirer la page ${i + 1}`}>×</button>
                </div>
              </div>
            ))}
          </div>
        )}
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <label style={{ ...big, flex: 2, background: '#FFF5F0', border: '1px solid var(--terracotta)', color: 'var(--terracotta)' }}>
            📷 Photographier la page {items.length + 1}
            <input type="file" accept="image/*" capture="environment" onChange={add} disabled={busy} style={{ display: 'none' }} />
          </label>
          <label style={{ ...big, flex: 1 }}>
            📁 Fichiers
            <input type="file" accept="image/*,application/pdf" multiple onChange={add} disabled={busy} style={{ display: 'none' }} />
          </label>
        </div>
        {error && <p role="alert" style={{ color: 'var(--red)', fontSize: '0.85rem', fontWeight: 600, margin: 0 }}>{error}</p>}
        <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
          <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>Annuler</button>
          <button type="button" className="btn-primary" onClick={finish} disabled={busy || items.length === 0}>
            {busy ? 'Création du PDF…' : items.length > 1 ? `✓ Créer le PDF (${items.length} pages)` : '✓ Terminer'}
          </button>
        </div>
      </div>
    </div>, document.body)
}
