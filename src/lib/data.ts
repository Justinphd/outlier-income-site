import funds from '../data/funds.json';
import site from '../data/site.json';
import type { Fund, FundSummary } from './types';

export const allFunds = funds as FundSummary[];
export const siteData = site;
const pages = import.meta.glob<{ default: Fund }>('../data/fund/*.json', { eager: true });
/** Funds whose page is switched on in data/funds.yaml. */
export const fundPages: Fund[] = Object.values(pages).map((p) => p.default)
  .filter((f) => allFunds.find((s) => s.ticker === f.ticker)?.page);
