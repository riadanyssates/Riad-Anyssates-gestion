// Facture de plusieurs pages : assemble photos et PDF en un seul PDF (dans le navigateur, pdf-lib).

export interface DocPage { file: File; rotation: number } // rotation : 0, 90, 180 ou 270 (sens horaire)

// Le justificatif est envoyé encodé en base64 (+33 %) et le serveur refuse au-delà de 4,5 Mo.
export const MAX_PDF_BYTES = 3_000_000
export const MAX_PAGES = 15

const A4: [number, number] = [595.28, 841.89]
const MARGIN = 18 // laisse la place au bandeau ajouté par le dossier comptable

// Du plus net au plus léger : on ne baisse la qualité que si le PDF est trop lourd.
const QUALITIES = [
  { side: 2200, q: 0.75 }, { side: 2000, q: 0.65 }, { side: 1800, q: 0.6 }, { side: 1600, q: 0.5 },
]

// Pages d'origine de chaque PDF assemblé, pour pouvoir en ajouter ou en retirer ensuite
const sources = new WeakMap<File, DocPage[]>()
export const pagesOf = (file: File): DocPage[] => sources.get(file) ?? [{ file, rotation: 0 }]

const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name)

async function pageToJpeg(p: DocPage, side: number, q: number): Promise<Uint8Array> {
  const url = URL.createObjectURL(p.file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image()
      i.onload = () => resolve(i)
      i.onerror = () => reject(new Error(`Photo illisible : ${p.file.name}`))
      i.src = url
    })
    const scale = Math.min(1, side / Math.max(img.width, img.height))
    const w = Math.round(img.width * scale), h = Math.round(img.height * scale)
    const turned = p.rotation % 180 !== 0
    const canvas = document.createElement('canvas')
    canvas.width = turned ? h : w
    canvas.height = turned ? w : h
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.translate(canvas.width / 2, canvas.height / 2)
    ctx.rotate(p.rotation * Math.PI / 180)
    ctx.drawImage(img, -w / 2, -h / 2, w, h)
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(b => b ? resolve(b) : reject(new Error('Conversion de la photo impossible')), 'image/jpeg', q))
    canvas.width = canvas.height = 0 // libère la mémoire (iPhone)
    return new Uint8Array(await blob.arrayBuffer())
  } finally { URL.revokeObjectURL(url) }
}

export async function buildMultiPagePdf(pages: DocPage[]): Promise<File> {
  if (pages.length > MAX_PAGES) throw new Error(`${MAX_PAGES} pages maximum par facture.`)
  const { PDFDocument, degrees } = await import('pdf-lib')
  const hasPhoto = pages.some(p => !isPdf(p.file))
  for (const { side, q } of hasPhoto ? QUALITIES : QUALITIES.slice(0, 1)) {
    const doc = await PDFDocument.create()
    for (const p of pages) {
      if (isPdf(p.file)) {
        const src = await PDFDocument.load(await p.file.arrayBuffer()).catch(() => { throw new Error(`PDF illisible ou protégé : ${p.file.name}`) })
        for (const page of await doc.copyPages(src, src.getPageIndices())) {
          page.setRotation(degrees((page.getRotation().angle + p.rotation) % 360))
          doc.addPage(page)
        }
        continue
      }
      const img = await doc.embedJpg(await pageToJpeg(p, side, q))
      const [pw, ph] = img.width > img.height ? [A4[1], A4[0]] : A4
      const s = Math.min((pw - 2 * MARGIN) / img.width, (ph - 2 * MARGIN) / img.height)
      const w = img.width * s, h = img.height * s
      doc.addPage([pw, ph]).drawImage(img, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h })
    }
    const count = doc.getPageCount()
    const bytes = await doc.save()
    if (bytes.length <= MAX_PDF_BYTES) {
      const file = new File([bytes as BlobPart], `facture-${count}-page${count > 1 ? 's' : ''}.pdf`, { type: 'application/pdf' })
      sources.set(file, pages)
      return file
    }
  }
  throw new Error('Document trop lourd (3 Mo maximum) : retirez une page ou joignez un PDF plus léger.')
}

// Une seule page non tournée : le fichier d'origine est gardé tel quel. Sinon : un PDF unique.
export async function pagesToFile(pages: DocPage[]): Promise<File> {
  if (pages.length === 1 && pages[0].rotation === 0) return pages[0].file
  return buildMultiPagePdf(pages)
}

// Plusieurs fichiers choisis ou glissés d'un coup → un seul justificatif
export const filesToOne = (files: File[]): Promise<File> => pagesToFile(files.map(file => ({ file, rotation: 0 })))
