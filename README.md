# SolScope

**Solana perps & prediction markets, side by side — in one read-only terminal.**

Live demo: https://akbar9696.github.io/solscope/

Built for the [Solana Foundation Perps and Prediction Markets Hackathon](https://hackathons.solana.com/hackathons/perps-and-prediction-markets) (1–8 Dec 2026). No wallet, no sign-up, no transactions — open the page and it works.

## What it does

- **Perps board** — SOL, BTC, ETH perp markets: mark price, 24h change, funding rate, open interest, 24h volume. Mark price comes from Drift's public DLOB order book when reachable, with CoinGecko / Jupiter spot prices as a clearly labelled fallback.
- **Prediction board** — top 10 Polymarket markets by 24h volume, with Yes/No prices and sparklines from live price history.
- **Movers radar** — biggest 24h movers across both boards, plus an extreme-funding flag when funding data is available.
- **Search + watchlist** — filter both boards, star markets into a watchlist persisted in localStorage.
- **Honest status** — every data source reports live / degraded / unreachable in the header. A cell the live feed cannot fill shows "—", never an invented number.

## Data sources (all public, free, no keys)

| Source | Use |
|---|---|
| Drift DLOB | Perp order books → mark price (mid) |
| Phoenix API | Perp market prices (fallback) |
| Polymarket Gamma API | Top markets by volume24hr |
| Polymarket CLOB prices-history | Sparklines |
| CoinGecko simple price | Spot mark + 24h change fallback |
| Jupiter Lite price API | Spot price fallback |
| Pyth Hermes | Price-feed reserve (documented, not wired yet) |

## Run it

Static files only — no build step, no backend, no keys:

```bash
python3 -m http.server
# open http://localhost:8000
```

Or just open `index.html` in a browser.

## Notes

- Funding / open interest / 24h volume columns show "—" by design: neither Drift's DLOB (order book only) nor Phoenix (spot) publishes them through a public, keyless, client-side API, and SolScope never invents numbers. See [BUILD-NOTES.md](BUILD-NOTES.md).
- 100% new code, written 6–8 Dec 2026 during the hackathon window.
- Submission details: [SUBMISSION.md](SUBMISSION.md) · rules: [HACKATHON-REQUIREMENTS.md](HACKATHON-REQUIREMENTS.md)
