export interface FundSummary {
  ticker: string; name: string | null; group: string; holds: string; page: boolean;
  net_assets: number; nav: number; latest_payout: number; current_rate: number;
  trailing_rate: number | null; payouts_12: number[];
}
export interface Leg {
  type: 'Call' | 'Put'; side: 'Written' | 'Bought'; underlying: string; strike: number; expiry: string;
  contracts: number; mark: number; market_value: number; pct: number; distance: number | null;
  first_date: string; first_mark: number;
}
export interface Month { month: string; ret: number; options: number; other: number }
export interface Payout { ex: string; pay: string; amount: number | null; as_published: boolean }
export interface Coverage { date: string; short_calls: number; long_calls: number; short_puts: number; long_puts: number }
export interface Fund extends FundSummary {
  asof: string; tracking_since: string; book: string; options_on: string; shares_outstanding: number;
  cash_pct: number; holdings_pct: number; holdings_note: string | null; legs: Leg[];
  levels: Record<string, { level: number; from_fund: string } | null>; buyback_cost: number;
  payouts: Payout[]; months: Month[]; coverage: Coverage[];
  daily: { date: string; pnl: number; estimated: boolean; net_assets: number }[]; mtd: number | null;
  pnl_headline: string | null;
  sec_quarter: { period: string; legs: { type: string; strike: number; expiry: string; contracts: number; mark: number; gain: number; opened_at: number }[] } | null;
}
