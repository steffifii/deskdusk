import type { Cents } from '../types'

const amount = new Intl.NumberFormat('en-SG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** 1250 -> "S$12.50", -1250 -> "-S$12.50" */
export function formatCents(cents: Cents, opts: { signed?: boolean } = {}): string {
  const sign = cents < 0 ? '-' : opts.signed && cents > 0 ? '+' : ''
  return `${sign}S$${amount.format(Math.abs(cents) / 100)}`
}

/** "12.5" -> 1250. Returns null if not a valid positive amount. */
export function parseDollarsToCents(input: string): Cents | null {
  const trimmed = input.trim().replace(/^S?\$/i, '')
  if (!/^\d+(\.\d{0,2})?$/.test(trimmed)) return null
  const [whole, frac = ''] = trimmed.split('.')
  return Number(whole) * 100 + Number(frac.padEnd(2, '0'))
}

/** 2000 -> "20%" */
export function formatBps(bps: number): string {
  return `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 2)}%`
}
