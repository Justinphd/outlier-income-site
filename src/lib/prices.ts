/**
 * Price adapter. Twelve Data is not connected yet, so this always returns null
 * and anything that needs prices shows <PlaceholderCard /> instead.
 */
export interface Close { date: string; close: number }
export async function getDailyCloses(_symbol: string, _from: string, _to: string): Promise<Close[] | null> {
  return null;
}
