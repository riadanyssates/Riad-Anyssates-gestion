// Ticket ventilé : une seule facture, donc UNE SEULE dépense au montant total.
// La répartition par catégorie est gardée à côté (colonne `splits`), sans créer d'autres lignes.
export interface Split { category: string; amount: number }

const round = (n: number) => Math.round(n * 100) / 100

// Additionne les lignes d'une même catégorie, la plus grosse en premier
export function mergeSplits(list: Split[]): Split[] {
  const by = new Map<string, number>()
  for (const s of list) by.set(s.category, (by.get(s.category) || 0) + Number(s.amount))
  return Array.from(by, ([category, amount]) => ({ category, amount: round(amount) })).sort((a, b) => b.amount - a.amount)
}

export function parseSplits(v: unknown): Split[] {
  if (typeof v !== 'string' || !v) return []
  try {
    const l = JSON.parse(v)
    return Array.isArray(l) ? l.filter(s => s && typeof s.category === 'string' && isFinite(Number(s.amount))).map(s => ({ category: s.category, amount: Number(s.amount) })) : []
  } catch { return [] }
}

// Répartition d'une dépense : ses catégories ventilées, ou sa catégorie unique
export function splitsOf(e: { category?: unknown; amount?: unknown; splits?: unknown }): Split[] {
  const l = parseSplits(e.splits)
  return l.length ? l : [{ category: String(e.category || 'Autre'), amount: Number(e.amount) || 0 }]
}

export const sumSplits = (l: Split[]) => round(l.reduce((s, x) => s + x.amount, 0))

const LABEL = 'Ticket ventilé'
const fmt = (n: number) => n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/[\u202f\u00a0]/g, ' ')

// Texte libre de la description, sans la mention « Ticket ventilé … »
export function stripSplitLabel(d: unknown): string {
  return String(d ?? '').replace(/(?:^| — )Ticket ventilé(?: : .*)?$/, '').trim()
}
export function splitDescription(d: unknown, splits: Split[]): string | null {
  const own = stripSplitLabel(d)
  if (splits.length < 2) return own || null
  return `${own ? own + ' — ' : ''}${LABEL} : ${splits.map(s => `${s.category} ${fmt(s.amount)}`).join(' · ')}`
}

// ── Anciens tickets ventilés, enregistrés en plusieurs dépenses ──────────────
type Row = { id: number; type?: unknown; employee_name?: unknown; date?: unknown; supplier?: unknown; payment?: unknown; cash_location?: unknown; currency?: unknown; description?: unknown; invoice_url?: unknown; splits?: unknown; created_at?: unknown }

const isOldSplit = (e: Row) => e.type === 'cb' && !e.splits && String(e.description ?? '').endsWith(LABEL)
const time = (e: Row) => Date.parse(String(e.created_at ?? '').replace(' ', 'T') + 'Z')
const KEYS = ['employee_name', 'date', 'supplier', 'payment', 'cash_location', 'currency', 'description', 'invoice_url'] as const
const sameTicket = (a: Row, b: Row) => KEYS.every(k => (a[k] ?? null) === (b[k] ?? null)) && Math.abs(time(a) - time(b)) <= 60_000

// Regroupe les lignes venant d'un même ticket : même photo, mêmes informations, enregistrées au même moment
export function oldSplitGroups<T extends Row>(entries: T[]): T[][] {
  const groups: T[][] = []
  for (const e of entries.filter(isOldSplit).sort((a, b) => a.id - b.id)) {
    const g = groups.find(x => sameTicket(x[0], e))
    if (g) g.push(e); else groups.push([e])
  }
  return groups.filter(g => g.length > 1)
}
