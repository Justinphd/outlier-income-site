const M = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const int = (n: number) => Math.round(n).toLocaleString('en-US');
export const pct = (n: number, d = 1) => `${n.toFixed(d)}%`;
export const payout = (n: number) => `$${n.toFixed(4)}`;
export const usd = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** $6.1m, $12.3bn. Signed amounts get a real minus sign. */
export function money(n: number): string {
  const a = Math.abs(n), s = n < 0 ? '−' : '';
  for (const [size, unit] of [[1e9, 'bn'], [1e6, 'm'], [1e3, 'k']] as const)
    if (a >= size) return `${s}$${(a / size).toFixed(a / size < 10 || unit === 'bn' ? 1 : 0)}${unit}`;
  return `${s}$${a.toFixed(0)}`;
}
export const signedPct = (n: number, d = 1) => `${n < 0 ? '−' : '+'}${Math.abs(n).toFixed(d)}%`;
/** "2026-12-17" → "17 December 2026" */
export function day(iso: string, year = true): string {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${M[m - 1]}${year ? ` ${y}` : ''}`;
}
export function month(iso: string): string {
  const [y, m] = iso.split('-').map(Number);
  return `${M[m - 1]} ${y}`;
}
export const toDate = (iso: string) => new Date(`${iso.length === 7 ? `${iso}-01` : iso}T00:00:00Z`);
export const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);
