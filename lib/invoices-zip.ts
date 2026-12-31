// Dossier comptable en fichiers séparés : un PDF par facture, réunis dans un ZIP.
// Chaque PDF est nommé mois + jour + fournisseur (ex. decembre26_aswak.pdf).
import type { Entry } from '@/types'
import type { Invoice } from '@/lib/invoice'
import { attachmentToPdf, invoiceFileName } from '@/lib/attachments'

export async function buildInvoicesZip(entries: Entry[], invoices: Record<number, Invoice> = {}): Promise<{ zip: Blob; count: number; missing: number }> {
  const { default: JSZip } = await import('jszip')
  const { buildInvoicePdf } = await import('@/lib/invoice-pdf')
  const zip = new JSZip()
  const used = new Map<string, number>()
  // Deux factures le même jour chez le même fournisseur : decembre26_aswak, decembre26_aswak-2…
  const unique = (base: string) => {
    const n = (used.get(base) ?? 0) + 1
    used.set(base, n)
    return n === 1 ? base : `${base}-${n}`
  }
  let count = 0, missing = 0
  for (const e of [...entries].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id)) {
    const inv = invoices[e.id]
    if (inv) {
      // Facture client établie par l'application : nommée avec son numéro
      const name = unique(invoiceFileName(e.date, inv.number))
      zip.file(`${name}.pdf`, await buildInvoicePdf(inv))
      count++
    } else if (e.invoice_url) {
      const name = unique(invoiceFileName(e.date, e.supplier || e.category))
      zip.file(`${name}.pdf`, await attachmentToPdf(e.invoice_url as string, name))
      count++
    } else {
      missing++
    }
  }
  return { zip: await zip.generateAsync({ type: 'blob' }), count, missing }
}
