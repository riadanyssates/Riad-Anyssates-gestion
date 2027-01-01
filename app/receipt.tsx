'use client'
// Pas de ticket pour une dépense ou un encaissement : on l'indique « Sans facture », ou « Bon »
// quand on a un bon à la place de la facture (le bon est alors photographié, c'est obligatoire). Partagé entre l'interface manager et celle des employés.

export type Receipt = 'sans_facture' | 'bon' | null

export const RECEIPT_LABELS: Record<'sans_facture' | 'bon', string> = { sans_facture: '🚫 Sans facture', bon: '📝 Bon' }

// Choix dans le formulaire d'ajout : un second clic sur le même bouton l'annule
// Un bon doit toujours être photographié : hasFile dit si la photo est déjà jointe
export function ReceiptChoice({ value, onChange, color = 'var(--terracotta)', hasFile = false }: { value: Receipt; onChange: (r: Receipt) => void; color?: string; hasFile?: boolean }) {
  const chip = (active: boolean): React.CSSProperties => ({
    padding: '0.3rem 0.7rem', borderRadius: '999px', cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600,
    border: `1px solid ${active ? color : '#ddd'}`, background: active ? color : 'white', color: active ? 'white' : 'var(--text)',
  })
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap', marginTop: '0.6rem', fontSize: '0.8rem', color: '#666' }}>
      Pas de ticket ?
      {(['sans_facture', 'bon'] as const).map(r => (
        <button key={r} type="button" style={chip(value === r)} onClick={() => onChange(value === r ? null : r)}>{RECEIPT_LABELS[r]}</button>
      ))}
      {value === 'bon' && !hasFile && <span style={{ color: 'var(--red)', fontWeight: 600 }}>📷 Photographiez le bon (obligatoire)</span>}
    </div>
  )
}

// Pastille dans les listes, pour une opération sans ticket joint
export function ReceiptBadge({ value }: { value: Receipt | undefined }) {
  if (!value) return null
  const bon = value === 'bon'
  return (
    <span style={{ fontSize: '0.72rem', fontWeight: 700, whiteSpace: 'nowrap', padding: '0.1rem 0.4rem', borderRadius: '0.3rem',
      background: bon ? '#FEF3C7' : '#F3F4F6', color: bon ? '#92400E' : '#6B7280' }}>{RECEIPT_LABELS[value]}</span>
  )
}
