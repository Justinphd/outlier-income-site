// Set these when they exist. While null, the buttons that need them are not shown.
export const YOUTUBE_URL: string | null = null;

export const DISCLAIMER =
  'Education only, not financial advice. Data from SEC filings and fund-issuer files and may contain errors. Not affiliated with NEOS Investments.';

export const GROUPS: Record<string, { name: string; how: string }> = {
  'covered-calls': { name: 'Covered calls', how: 'Holds the stocks and sells two call strikes against them.' },
  'put-protection': { name: 'Calls with put protection', how: 'Holds the stocks, sells calls and buys a put spread.' },
  synthetic: { name: 'Synthetic exposure plus calls', how: 'Uses options to get exposure, then sells calls on top.' },
  'put-spreads': { name: 'Put spreads on T-bills or bonds', how: 'Holds T-bills or bonds and trades weekly S&P 500 put spreads.' },
};
