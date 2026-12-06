# SolScope — Build Notes

Static single-page terminal. `index.html` + `styles.css` + `app.js`. No build step,
no framework, no keys, no backend, no paid services. Open from GitHub Pages as-is.
All fetches are client-side, direct from the visitor's browser, 8s timeout each;
one dead source never kills the other boards.

## Endpoints used

| # | Endpoint | Purpose | Status |
|---|----------|---------|--------|
| 1 | `https://api.coingecko.com/api/v3/simple/price?ids=solana,bitcoin,ethereum&vs_currencies=usd&include_24hr_change=true` | Spot price + 24h change (mark fallback, 24h column) | ✅ VERIFIED LIVE from VM, 6 Dec 2026 ~19:55 WIB — SOL $61.53 (+13.06%), BTC $46,702 (+11.73%), ETH $1,440.65 (+10.26%) |
| 2 | `https://lite-api.jup.ag/price/v3?ids=<SOL mint>,<ETH wormhole mint>` | Spot price + 24h change (second fallback) | ✅ VERIFIED LIVE from VM, 6 Dec 2026 — SOL $61.42 (+13.67%), ETH $1,439.78 (+10.72%). BTC mint `3NZ9…` returns no data — deliberately NOT used for BTC |
| 3 | `https://dlob.drift.trade/l2?marketName=<SOL\|BTC\|ETH>-PERP&marketType=perp` | Perp order book; mark = (best bid + best ask) / 2 | ⚠️ CLIENT-SIDE ONLY — VM egress blocks this host (curl returns 000, 6 Dec 2026). Code tries it first, parses defensively (array- or object-shaped book entries, string/number prices), falls back honestly if unreachable or unparseable. Response shape NOT verified — see "Fallback decisions" |
| 4 | `https://api.phoenix.trade/v1/all-markets` | Spot market list; SOL/BTC/ETH-USDC price as last-resort spot ref | ⚠️ CLIENT-SIDE ONLY — VM egress blocks this host (curl returns 000). Defensive parse (array or `{markets:[…]}`, several symbol/price field spellings). Response shape NOT verified |
| 5 | `https://gamma-api.polymarket.com/markets?limit=12&order=volume24hr&ascending=false` | Top markets by volume 24h | ✅ VERIFIED LIVE from VM, 6 Dec 2026 — 12 markets; top: "Will Satoshi move any Bitcoin in 2026?" vol24 $8.67M, Yes 5.85%. Fields used: `question`, `volume24hr`, `outcomePrices` (Yes first), `clobTokenIds`, `active`, `closed`, `slug`, `id` |
| 6 | `https://clob.polymarket.com/prices-history?market=<yesTokenId>&interval=1d&fidelity=60` | Yes-token price history → sparkline + movers Δ | ✅ VERIFIED LIVE from VM, 6 Dec 2026 — with a real token id from Gamma: 20 points over ~24h. (An earlier probe with a guessed token id returned `{"history":[]}` — token ids must come from Gamma, never hardcoded.) App takes the last 48 points |
| 7 | `https://hermes.pyth.network/v2/price_feeds?query=sol%2Fusd` | Pyth SOL/USD feed id (reserve) | ✅ VERIFIED LIVE from VM earlier (feed id `ef0d8b…56d`) but NOT wired in — CoinGecko + Jupiter already give two independent spot fallbacks; adding a third parser was not worth the code. Documented here so a later iteration can add it in ~10 lines |

## Fallback decisions (the honest-degradation rules)

1. **Mark price priority:** Drift DLOB mid → CoinGecko spot → Jupiter spot → Phoenix spot → "—".
   The label under each price says which source it is: `Mark (Drift)` vs `Mark (spot ref)`.
   Spot is never presented as a perp mark without the label.
2. **24h change** comes from CoinGecko (`usd_24h_change`), else Jupiter (`priceChange24h`).
   It is spot-based; the board note says so.
3. **Funding / open interest / volume 24h are "—" by design, not by bug.** Neither Drift
   DLOB (order book only) nor Phoenix (spot AMM) publishes funding/OI/perp-volume through a
   public, keyless, client-side API. No guessed third-party endpoint was added, and no number
   is invented. If a verified public endpoint for Drift funding/OI appears later, it slots into
   `fetchPerps()` — the movers-radar extreme-funding flag (`|funding| ≥ 0.10%/8h`) is already
   implemented and will activate automatically once `funding` is non-null.
4. **Prediction board:** client-side filter `active === true && closed === false && volume24hr > 0`,
   sorted by `volume24hr` desc, top 10. A market whose `outcomePrices`/`clobTokenIds` fail to
   parse is skipped, not rendered with zeros. A missing price history renders "— no history",
   not a flat line.
5. **Movers radar:** perps use the spot-based 24h change; predictions use the Yes-price
   history delta `(last − first) / first` over the fetched ~24h window, labelled as such.
   Ranked by |change|, top 6.
6. **Per-source status** (header pills + footer detail): `live` = usable data parsed,
   `degraded` = reachable but no usable data / partial, `unreachable` = fetch failed or 8s timeout.
   Status is per source, updated every refresh cycle.

## What was NOT done (deliberately)

- No wallet, no program on-chain, no transactions — read-only by design (per brief).
- No PREDICT pm-AMM integration — SolScope is not eligible for the PREDICT Spark bounty
  and does not claim it (see HACKATHON-REQUIREMENTS.md).
- No deploy, no submit — files only, per brief. Deploy target: `akbar9696/solscope` on
  GitHub Pages; submit via the hackathon site before Wed 9 Dec 04:00 WIB (manual, needs login).

## Local test results (6 Dec 2026, ~20:00 WIB)

- `node --check app.js` — syntax OK.
- Served with `python3 -m http.server` on localhost; `index.html`, `styles.css`, `app.js`
  all return HTTP 200.
- Live API re-verified from the VM during the build (see table above): CoinGecko, Jupiter,
  Polymarket Gamma + CLOB history all returned real data; Drift DLOB + Phoenix are
  unreachable from VM egress (expected — they are client-side-only sources).
- No headless browser is installed on this VM, so the rendered DOM could not be
  screenshot-verified here. The render path was checked by: syntax check, serving the files,
  and verifying every upstream payload the render code consumes. **Before submit, open the
  GitHub Pages demo once in a real browser and confirm:** Drift pill turns LIVE (or the
  perps board honestly shows "spot ref" + Drift UNREACHABLE), sparklines draw, and the
  movers radar lists 6 items.

## Files

- `index.html` — structure (header/clock/status, controls, perps + predictions + movers, footer)
- `styles.css` — dark terminal theme; ≤720px the tables become cards
- `app.js` — all data + rendering logic
- `BUILD-NOTES.md` — this file
- `HACKATHON-REQUIREMENTS.md`, `SUBMISSION.md` — provided by coordinator (not edited)
