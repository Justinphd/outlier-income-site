# Outlier Income

Plain static site in `site/`: HTML, one stylesheet (`styles.css`) and one script for the fund calculator (`fund.js`). Each fund's monthly figures are in `site/data/<ticker>.js`.

Run it locally with `npm run dev`, then open http://127.0.0.1:4321.

Cloudflare deploys every push to `main` (settings in `wrangler.jsonc`).

To add a fund, copy `site/spyi/index.html` to a new folder, change the wording, and add its data file.
