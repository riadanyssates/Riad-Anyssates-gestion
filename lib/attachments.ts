// Les justificatifs sont stockés en « data URL » (data:image/jpeg;base64,…).
// Les navigateurs bloquent l'ouverture directe de ces adresses dans un nouvel onglet :
// on les convertit en fichier temporaire (blob) avant de les ouvrir.

export function dataUrlToBlob(url: string): Blob {
  const comma = url.indexOf(',')
  const meta = url.slice(5, comma) // ex : "image/jpeg;base64"
  const mime = meta.split(';')[0] || 'application/octet-stream'
  const isBase64 = meta.includes(';base64')
  const data = url.slice(comma + 1)
  if (!isBase64) return new Blob([decodeURIComponent(data)], { type: mime })
  const bin = atob(data)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type: mime })
}

export function openAttachment(url: string | null | undefined) {
  if (!url) return
  if (!url.startsWith('data:')) { window.open(url, '_blank', 'noopener'); return }
  const blobUrl = URL.createObjectURL(dataUrlToBlob(url))
  const w = window.open(blobUrl, '_blank')
  // Bloqueur de fenêtres (ex : iPhone) : on ouvre dans l'onglet courant
  if (!w) window.location.href = blobUrl
  setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000)
}

// Convertit un fichier choisi par l'utilisateur en data URL.
// Les photos sont réduites (1200 px de large, JPEG 75 %) pour rester légères.
export function fileToDataUrl(file: File): Promise<string> {
  if (file.type.startsWith('image/')) {
    return new Promise((resolve, reject) => {
      const img = new Image()
      const url = URL.createObjectURL(file)
      img.onload = () => {
        const scale = Math.min(1, 1200 / img.width)
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(img.width * scale)
        canvas.height = Math.round(img.height * scale)
        canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
        URL.revokeObjectURL(url)
        resolve(canvas.toDataURL('image/jpeg', 0.75))
      }
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Erreur image')) }
      img.src = url
    })
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(new Error('Erreur lecture fichier'))
    reader.readAsDataURL(file)
  })
}

// Nom d'un justificatif téléchargé : mois + jour + endroit, ex. « decembre26_aswak » (facture du 26 décembre chez Aswak).
// Sans accents : certains navigateurs ignorent un nom de fichier accentué.
const MOIS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre']
export function invoiceFileName(date: string, place: string | null | undefined): string {
  const [, m, d] = date.split('-').map(Number)
  const lieu = (place || 'facture')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'facture'
  return `${MOIS[(m || 1) - 1]}${d || ''}_${lieu}`
}

// Justificatif → PDF : une photo devient une page de PDF, un PDF reste tel quel.
export async function attachmentToPdf(url: string, name: string): Promise<Blob> {
  const src = url.startsWith('data:') ? dataUrlToBlob(url) : await (await fetch(url)).blob()
  let pdf: Blob = src
  if (src.type !== 'application/pdf') {
    const { PDFDocument } = await import('pdf-lib')
    const doc = await PDFDocument.create()
    const bytes = new Uint8Array(await (await toJpeg(src)).arrayBuffer())
    const img = await doc.embedJpg(bytes)
    const [pw, ph] = img.width > img.height ? [841.89, 595.28] : [595.28, 841.89]
    const s = Math.min((pw - 36) / img.width, (ph - 36) / img.height)
    doc.addPage([pw, ph]).drawImage(img, { x: (pw - img.width * s) / 2, y: (ph - img.height * s) / 2, width: img.width * s, height: img.height * s })
    doc.setTitle(name)
    pdf = new Blob([await doc.save() as BlobPart], { type: 'application/pdf' })
  }
  return pdf
}

// Enregistre un fichier sur l'appareil sous le nom donné
export function saveBlobAs(blob: Blob, filename: string) {
  const href = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = href
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(href), 60_000)
}

// Télécharge un justificatif en PDF sous le nom donné
export async function downloadAttachmentPdf(url: string | null | undefined, name: string) {
  if (!url) return
  saveBlobAs(await attachmentToPdf(url, name), `${name}.pdf`)
}

// Photo (JPEG, PNG, HEIC lu par le navigateur…) → JPEG, pour l'insérer dans le PDF
async function toJpeg(blob: Blob): Promise<Blob> {
  if (blob.type === 'image/jpeg') return blob
  const url = URL.createObjectURL(blob)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image()
      i.onload = () => resolve(i)
      i.onerror = () => reject(new Error('Photo illisible'))
      i.src = url
    })
    const canvas = document.createElement('canvas')
    canvas.width = img.width
    canvas.height = img.height
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0)
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('Conversion impossible')), 'image/jpeg', 0.85))
  } finally { URL.revokeObjectURL(url) }
}
