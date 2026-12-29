// Fund page calculator. Each fund page sets window.FUND (wording) and
// loads data/<ticker>.js, which sets window.FUND_DATA (monthly figures).
(function () {
  const F = window.FUND, D = window.FUND_DATA;
  const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const usd = n => '$' + Math.round(n).toLocaleString('en-US');
  const my = s => MN[+s.slice(5, 7) - 1] + ' ' + s.slice(0, 4);
  const took = (a, b) => {
    const m = Math.max(1, Math.round((Date.parse(b) - Date.parse(a)) / 864e5 / 30.4375));
    const y = Math.floor(m / 12), k = m % 12, p = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
    return m < 24 ? p(m, 'month') : p(y, 'year') + (k ? ' ' + p(k, 'month') : '');
  };
  const $ = id => document.getElementById(id);
  const LAST_YEAR = D.months[D.months.length - 1].slice(0, 4);
  const state = { amt: 100000, from: 0, yr: LAST_YEAR };
  const crashes = D.cr.slice().sort((a, b) => a.fall - b.fall);

  // Static parts that depend only on the fund
  $('from').innerHTML =
    '<option value="0">January 2007</option>' +
    `<option value="${D.h}">${LONG[+D.months[D.h].slice(5) - 1]} ${D.months[D.h].slice(0, 4)} (${F.ticker} launch)</option>`;
  $('presets').innerHTML = [50000, 100000, 300000, 500000]
    .map(v => `<button type="button" data-v="${v}">$${v / 1000}k</button>`).join('');

  $('amt').addEventListener('change', e => {
    state.amt = Math.min(1e8, +String(e.target.value).replace(/[^0-9]/g, '') || 0);
    render();
  });
  $('from').addEventListener('change', e => { state.from = +e.target.value; state.yr = LAST_YEAR; render(); });
  $('presets').addEventListener('click', e => {
    const b = e.target.closest('button'); if (b) { state.amt = +b.dataset.v; render(); }
  });
  $('bars').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    state.yr = state.yr === b.dataset.y ? null : b.dataset.y; render();
  });
  $('months').addEventListener('click', e => {
    if (e.target.closest('.close')) { state.yr = null; render(); }
  });

  function render() {
    const A = state.amt, f = state.from, N = D.months.length;
    const base = f === 0 ? 1 : D.cap[f];
    const s = f === 0 ? 0 : f + 1;
    const pay = D.pay.slice(s).map(v => v / base * A), mon = D.months.slice(s);
    const total = pay.reduce((a, b) => a + b, 0);
    const byYear = {};
    mon.forEach((m, i) => { const y = m.slice(0, 4); (byYear[y] = byYear[y] || []).push(pay[i]); });
    const ys = Object.keys(byYear).map(y => ({ y, v: byYear[y].reduce((a, b) => a + b, 0) / byYear[y].length }));
    const lo = ys.reduce((a, b) => b.v < a.v ? b : a), hi = ys.reduce((a, b) => b.v > a.v ? b : a);
    const handYear = +D.months[D.h].slice(0, 4) + (f === 0 && D.months[D.h].slice(5) !== '01' ? 1 : 0);
    const left = D.cap[N - 1] / base * A, ch = left / A - 1;
    const amt = usd(A), fromLabel = f === 0 ? 'January 2007' : LONG[+D.months[f].slice(5) - 1] + ' ' + D.months[f].slice(0, 4);

    // Inputs and headline results
    $('amt').value = A ? A.toLocaleString('en-US') : '';
    $('from').value = String(f);
    $('presets').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.v === A)));
    $('avg').textContent = usd(total / pay.length);
    $('total').textContent = usd(total);
    $('lean').textContent = usd(lo.v);
    $('lean-year').textContent = lo.y;
    $('best').textContent = usd(hi.v);
    $('best-year').textContent = hi.y;
    $('left').textContent = usd(left);
    $('left').className = 'num ' + (ch < -0.005 ? 'pink' : 'jade');
    $('left-note').textContent = ch < -0.005
      ? Math.abs(ch * 100).toFixed(0) + '% of your money is gone'
      : (ch * 100).toFixed(0) + '% more than you put in';
    document.querySelectorAll('.js-amt').forEach(el => { el.textContent = amt; });
    $('from-label').textContent = fromLabel;
    const yrs = Math.round(pay.length / 12);
    $('left-sentence').innerHTML = `After ${yrs} years of payments, to ${LONG[+D.months[N - 1].slice(5) - 1]} ${D.months[N - 1].slice(0, 4)}, you would have had <b class="${ch < -0.005 ? 'bad' : 'good'}">${usd(left)}</b> left: ` +
      (ch < -0.005 ? `${Math.abs(ch * 100).toFixed(0)}% less than you put in.` : `${(ch * 100).toFixed(0)}% more than you put in.`);

    // Yearly pay bars
    const mx = hi.v || 1, sel = state.yr;
    $('bars').innerHTML = ys.map(b => `
      <button type="button" class="bar" data-y="${b.y}" aria-expanded="${sel === b.y}"
        aria-label="${b.y}, ${usd(b.v)} a month on average. Show each month">
        <span class="v">${usd(b.v)}</span>
        <span class="fill" style="height:${Math.round(b.v / mx * 190)}px;background:${+b.y >= handYear ? '#0F9C78' : '#9DB0C9'}"></span>
        <span class="yr">${b.y}</span>
      </button>`).join('');

    // Month-by-month panel for the chosen year
    if (sel) {
      let sum = 0, spread = false;
      const cells = MN.map((n, k) => {
        const i = D.months.indexOf(sel + '-' + String(k + 1).padStart(2, '0'));
        if (i < s) return { n, v: '–', bg: '#F3F7F8', x: null };
        const x = pay[i - s], old = i <= D.h; sum += x; if (old) spread = true;
        return { n, v: usd(x), bg: old ? '#E3EAF2' : '#D3F2E7', x };
      });
      const got = cells.filter(c => c.x !== null).map(c => c.x), a = Math.min(...got), b = Math.max(...got);
      $('months').hidden = false;
      $('months').innerHTML = `
        <div class="months-head">
          <div><h3>${sel} month by month</h3>
          <p class="muted">${usd(sum)} in all. ${usd(a) === usd(b) ? 'Every month was ' + usd(a) + '.' : 'Lowest month ' + usd(a) + ', highest ' + usd(b) + '.'}</p></div>
          <button type="button" class="close">Close</button>
        </div>
        <div class="month-grid">${cells.map(c => `<div class="month" style="background:${c.bg}"><div class="n">${c.n}</div><div class="num">${c.v}</div></div>`).join('')}</div>
        ${spread ? `<p class="small muted">${F.proxy} paid every three months, so its grey months each show a third of a quarterly payment.</p>` : ''}`;
    } else {
      $('months').hidden = true;
      $('months').innerHTML = '';
    }
    $('legend-old').hidden = f !== 0;

    // Value-of-your-money chart
    const pts = [{ i: s - 1, v: A }].concat(D.cap.slice(s).map((c, j) => ({ i: s + j, v: c / base * A })));
    const top = Math.max(...pts.map(p => p.v), 1) * 1.08, span = pts.length - 1 || 1;
    const X = i => (i - (s - 1)) / span * 1000, Y = v => 320 - v / top * 320;
    const path = a => a.map((p, j) => (j ? 'L' : 'M') + X(p.i).toFixed(1) + ' ' + Y(p.v).toFixed(1)).join(' ');
    const raw = top / 4, mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map(k => k * mag).find(k => k >= raw) || raw;
    const yTicks = [];
    for (let v = 0; v <= top; v += step) {
      const l = v >= 1e6 ? '$' + (v / 1e6).toFixed(1) + 'm' : v >= 1000 ? '$' + (v / 1000).toLocaleString('en-US', { maximumFractionDigits: 1 }) + 'k' : usd(v);
      yTicks.push(`<div style="top:${Y(v) / 320 * 100}%">${l}</div>`);
    }
    $('y-axis').innerHTML = yTicks.join('');
    const at = d => D.months.indexOf(d.slice(0, 7)) - 1 + (+d.slice(8, 10)) / 31;
    const bands = D.cr.filter(c => at(c.low) > s).map((c, k) => {
      const a = Math.max(0, X(at(c.peak)) / 10), b = X(at(c.low)) / 10;
      const mid = (a + b) / 2, side = mid > 80 ? 'right' : mid < 12 ? 'left' : 'mid';
      return `<div class="band" style="left:${a}%;width:${Math.max(b - a, 0.5)}%"></div>` +
        `<div class="band-label ${side} ${k % 2 ? 'low' : ''}" style="left:${mid}%"><span class="full">${c.name.replace(/^The /, '')}</span><span class="short">${c.peak.slice(0, 4) === '2007' ? '2008' : c.low.slice(0, 4)}</span></div>`;
    }).join('');
    const pOld = f === 0 ? path(pts.filter(p => p.i <= D.h)) : '';
    const pNew = path(pts.filter(p => p.i >= D.h));
    $('plot').innerHTML = bands + `
      <svg viewBox="0 0 1000 320" preserveAspectRatio="none" role="img" aria-label="Line chart of what the investment was worth each month">
        <line x1="0" x2="1000" y1="${Y(A)}" y2="${Y(A)}" stroke="#11264A" stroke-width="1.5" stroke-dasharray="5 5" vector-effect="non-scaling-stroke"/>
        <path d="${pOld}" fill="none" stroke="#6D84A3" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
        <path d="${pNew}" fill="none" stroke="#0F9C78" stroke-width="3.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
      </svg>`;
    const every = f === 0 ? 5 : 1, xTicks = [];
    D.months.forEach((m, i) => {
      if (i >= s && m.slice(5) === '01' && (+m.slice(0, 4) - 2007) % every === 0 && X(i - 1) < 960)
        xTicks.push({ y: m.slice(0, 4), l: Math.max(0, X(i - 1) / 10) });
    });
    if (f === 0 && xTicks[0] && xTicks[0].y !== '2007') xTicks.unshift({ y: '2007', l: 0 });
    $('x-axis').innerHTML = xTicks.map(x => `<div style="left:${x.l}%">${x.y}</div>`).join('');

    // Crash table
    $('crashes').innerHTML = crashes.map(c => {
      const lowI = D.months.indexOf(c.low.slice(0, 7)), mix = lowI <= D.h && lowI + 12 > D.h;
      const inc = mix ? 'Not comparable' : usd(c.before * A) + ' before, ' + usd(c.after * A) + ' after';
      const rec = c.rec ? took(c.peak, c.rec) + ' (' + my(c.rec).replace(' ', '\u00a0') + ')' : 'Still not recovered';
      return `<tr>
        <th scope="row"><div class="crash">${c.name}</div><div class="when">${my(c.peak)} to ${my(c.low)}</div></th>
        <td><div class="fall">\u2212${Math.abs(c.fall * 100).toFixed(0)}%</div></td>
        <td><b>${usd(A * (1 + c.fall))}</b></td>
        <td><b>${inc}</b>${mix ? '<div class="small muted">The older fund hands over here</div>' : ''}</td>
        <td>${rec}</td>
      </tr>`;
    }).join('');
    document.dispatchEvent(new CustomEvent('fund:render', { detail: { amt: A } }));
  }

  render();
})();
