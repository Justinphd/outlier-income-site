export const glossary = {
  'covered call': 'Selling someone the right to buy what you own at a set price, in return for cash today.',
  call: 'A contract that gives its buyer the right to buy at a set price, up to a set date.',
  strike: 'The set price in an option contract. A call starts costing its seller money above this price.',
  expiry: 'The date an option contract ends.',
  NAV: 'Net asset value: what the fund owns minus what it owes. Per share, it is what one share is worth.',
  'ex-dividend date': 'The cut-off date for a payout. You need to own the shares before this day to receive it.',
  notional: 'The full value of the stocks or index an option covers, not the price of the option itself.',
  'put spread': 'Buying one put and selling another at a different strike, which limits both the cost and the payoff.',
  'synthetic long': 'A bought call and a sold put at the same strike. Together they move like owning the thing itself.',
  coverage: 'How much of the fund has calls sold against it. At 64%, the other 36% can still rise freely.',
  'distribution rate': 'The payout as a yearly percentage of the share’s value. It is not the fund’s total return.',
  premium: 'The cash an option seller receives up front.',
} as const;
export type TermKey = keyof typeof glossary;
