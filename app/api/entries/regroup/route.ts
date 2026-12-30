import { NextRequest, NextResponse } from 'next/server'
import sql, { ensureDb, sqlBatch } from '@/lib/db'
import { getManagerSession } from '@/lib/auth'
import { mergeSplits, oldSplitGroups, splitDescription, sumSplits } from '@/lib/splits'

export const dynamic = 'force-dynamic'

// Ancien ticket ventilé en plusieurs dépenses → une seule dépense au montant total.
// Reçoit les lignes affichées à l'écran ; refuse si elles ne forment pas exactement un ticket.
export async function POST(req: NextRequest) {
  try {
    if (!(await getManagerSession())) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })
    await ensureDb()
    const body = await req.json()
    const ids: number[] = Array.isArray(body.ids) ? body.ids.map(Number).filter(Number.isInteger).sort((a: number, b: number) => a - b) : []
    const first = ids.length > 1 ? (await sql`SELECT date, employee_name FROM entries WHERE id = ${ids[0]}`)[0] : null
    if (!first) return NextResponse.json({ error: 'Ticket introuvable — rechargez la page.' }, { status: 404 })
    const rows = await sql`SELECT * FROM entries WHERE type = 'cb' AND date = ${first.date} AND employee_name = ${first.employee_name}` as unknown as Array<{ id: number; category: string; amount: number; description: string | null; status: string; pointed: number; to_accountant: number }>
    const group = oldSplitGroups(rows).find(g => g.some(e => e.id === ids[0]))
    if (!group || group.map(e => e.id).join() !== ids.join()) {
      return NextResponse.json({ error: 'Les lignes de ce ticket ont changé ou sont en partie masquées : effacez les filtres et réessayez.' }, { status: 409 })
    }
    const linked = await sqlBatch([{ sql: `SELECT 1 FROM payable_payments WHERE entry_id IN (${ids.map(() => '?').join()})`, args: ids }])
    if (linked[0].length) return NextResponse.json({ error: 'Une de ces lignes règle une facture fournisseur : elle ne peut pas être regroupée.' }, { status: 409 })

    const splits = mergeSplits(group.map(e => ({ category: e.category, amount: Number(e.amount) })))
    const json = JSON.stringify(splits)
    const [keep, ...others] = ids
    const all = (f: (e: (typeof rows)[number]) => boolean) => group.every(f)
    const validated = all(e => e.status === 'validated')
    // Les autres lignes ne sont supprimées que si la ligne gardée porte bien le total
    await sqlBatch([
      { sql: 'BEGIN IMMEDIATE' },
      { sql: `UPDATE entries SET amount = ?, category = ?, splits = ?, description = ?, status = ?, validated_at = CASE WHEN ? THEN validated_at ELSE NULL END, pointed = ?, to_accountant = ? WHERE id = ? AND splits IS NULL`,
        args: [sumSplits(splits), splits[0].category, json, splitDescription(group[0].description, splits), validated ? 'validated' : 'pending', validated ? 1 : 0, all(e => !!e.pointed) ? 1 : 0, group.some(e => !!e.to_accountant) ? 1 : 0, keep] },
      { sql: `DELETE FROM entries WHERE id IN (${others.map(() => '?').join()}) AND EXISTS (SELECT 1 FROM entries k WHERE k.id = ? AND k.splits = ?)`, args: [...others, keep, json] },
      { sql: 'COMMIT' },
    ])
    return NextResponse.json((await sql`SELECT * FROM entries WHERE id = ${keep}`)[0])
  } catch (error) {
    console.error('POST regroup error:', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}
