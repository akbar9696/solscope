# SolScope — Submission Package

## Project
- **Name:** SolScope
- **One-line pitch:** Solana perps and prediction markets, side by side, in one read-only terminal — no wallet, no sign-up, live data.
- **Repo:** https://github.com/akbar9696/solscope
- **Live demo:** https://akbar9696.github.io/solscope/
- **Hackathon:** Solana Foundation — Perps and Prediction Markets (hackathons.solana.com), main track $50,000
- **Built:** 6–8 Dec 2026, during the hackathon window. 100% new code.

## Description (paste into the submit form)
SolScope is a single-page trading terminal that puts Solana perpetuals and prediction markets side by side so a trader can read both books at a glance. The perps board shows SOL, BTC and ETH perp markets (mark price, 24h change, funding rate, open interest, 24h volume) sourced from Drift's public DLOB and Phoenix, with CoinGecko/Jupiter spot prices as a labelled fallback. The prediction board shows the top Polymarket markets by 24h volume with Yes/No prices and sparklines from live price history. A movers radar flags the biggest 24h movers on both boards and extreme funding. Search and a local watchlist round it out. Everything is read-only: no wallet connection, no transactions, no account — open the page and it works.

## How it meets the judging criteria
- **Real user & problem:** Perps traders and prediction-market traders watch two different screens today (a perp venue + Polymarket). SolScope merges them into one glanceable terminal, and the movers radar surfaces what actually moved — the exact workflow of a trader checking "what's hot, what's crowded, what's about to liquidate".
- **Working end-to-end demo:** Live demo URL above. All data comes from public, free APIs (Drift DLOB, Phoenix, Polymarket Gamma + CLOB, CoinGecko, Jupiter Lite, Pyth). No mock data anywhere — any cell the live feed cannot fill shows "—" with a per-source status indicator.
- **Why it belongs on Solana:** The perps side is Solana-native venues (Drift, Phoenix) — the markets this hackathon is about — and the whole product is a static page deployable on GitHub Pages for $0, the same way Solana's own trading front-ends are served. Prediction markets are the natural complement: Polymarket prices are the market's probability, perps funding is the market's positioning — together they are the two sides of "what does the market believe".
- **Quality of execution:** Single static page, no build step, no keys, no backend; auto-refresh every 30s; responsive dark terminal UI; search + persistent watchlist; graceful degradation per data source with honest status reporting.

## Data sources (all public, free, no keys)
- Drift DLOB — perp order books (client-side; primary perps source)
- Phoenix API — perp markets (client-side)
- Polymarket Gamma API — top markets by volume24hr (verified live)
- Polymarket CLOB prices-history — sparklines (verified live)
- CoinGecko simple price — spot mark + 24h change fallback (verified live)
- Jupiter Lite price API — spot price fallback (verified live)
- Pyth Hermes — price-feed fallback (verified live)

## Screenshots
- Live demo verified serving (6 Dec 2026 ~20:10 WIB): https://akbar9696.github.io/solscope/ returns HTTP 200 with the exact shipped files (index.html 4,787 B, app.js 22,608 B, styles.css 8,875 B); Pages status "built".
- Live data re-verified at the same time: SOL $61.58 (+13.9%), BTC $46,700 (+12.6%), ETH $1,437.80 (+11.9%) via CoinGecko; top Polymarket market "Will Satoshi move any Bitcoin in 2026?" vol24 $8.67M, Yes 5.8%.
- Screenshot of the rendered page in a real browser: PENDING — no browser available on the build VM. Take one before submitting and attach it here (check: Drift pill status, sparklines drawn, movers radar = 6 items).

## Notes for the submitter (user)
- Submit at: https://hackathons.solana.com/hackathons/perps-and-prediction-markets → Register → Submit Project, before Wed 9 Dec 04:00 WIB.
- Links required: at least one of GitHub / live demo / video. This package provides GitHub + live demo.
- Do NOT claim the PREDICT Spark $1,000 bounty — SolScope does not use the pm-AMM.
