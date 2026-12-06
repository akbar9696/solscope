/* SolScope — client-side only. No keys, no backend, no mock data.
   Every fetch has an 8s timeout; one dead source never kills the other boards.
   A cell whose data could not be fetched shows "—", never an invented number. */
"use strict";

const $ = (s) => document.querySelector(s);

/* ---------------- endpoints (all public, free, no key) ---------------- */
const CG_URL =
  "https://api.coingecko.com/api/v3/simple/price?ids=solana,bitcoin,ethereum&vs_currencies=usd&include_24hr_change=true";
const JUP_URL =
  "https://lite-api.jup.ag/price/v3?ids=So11111111111111111111111111111111111111112,7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs";
const DLOB_URL = (m) => `https://dlob.drift.trade/l2?marketName=${m}&marketType=perp`;
const PHOENIX_URL = "https://api.phoenix.trade/v1/all-markets";
const GAMMA_URL =
  "https://gamma-api.polymarket.com/markets?limit=12&order=volume24hr&ascending=false";
const CLOB_HISTORY_URL = (token) =>
  `https://clob.polymarket.com/prices-history?market=${token}&interval=1d&fidelity=60`;

const FETCH_TIMEOUT_MS = 8000;
const REFRESH_MS = 30000;
const WATCH_KEY = "solscope-watchlist-v1";

const PERPS = [
  { symbol: "SOL-PERP", cgId: "solana", jupMint: "So11111111111111111111111111111111111111112", phx: "SOL" },
  { symbol: "BTC-PERP", cgId: "bitcoin", jupMint: null, phx: "BTC" }, // Jupiter has no usable BTC mint
  { symbol: "ETH-PERP", cgId: "ethereum", jupMint: "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs", phx: "ETH" },
];

/* ---------------- state ---------------- */
const state = {
  perps: [],          // {symbol, mark, markSrc, chg24, funding, oi, vol24}
  preds: [],          // {id, slug, question, yes, no, vol24, hist[], histChg}
  sources: {},        // key -> {status: 'pending'|'live'|'unreachable'|'degraded', note}
  watchlist: new Set(JSON.parse(localStorage.getItem(WATCH_KEY) || "[]")),
  watchOnly: false,
  query: "",
  firstLoad: true,
  nextRefreshAt: 0,
};

const SOURCE_DEFS = [
  ["coingecko", "CoinGecko"],
  ["jupiter", "Jupiter"],
  ["drift", "Drift DLOB"],
  ["phoenix", "Phoenix"],
  ["gamma", "Polymarket Gamma"],
  ["clob", "Polymarket CLOB"],
];
for (const [k] of SOURCE_DEFS) state.sources[k] = { status: "pending", note: "waiting…" };

/* ---------------- helpers ---------------- */
async function fetchJSON(url, ms = FETCH_TIMEOUT_MS) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}
const num = (v) => (typeof v === "number" && isFinite(v) ? v : null);
const asNum = (v) => {
  const n = typeof v === "string" ? parseFloat(v) : v;
  return num(n);
};
const fmtPrice = (v) =>
  v == null ? "—" : "$" + v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtPct = (v) =>
  v == null ? "—" : (v > 0 ? "+" : "") + v.toFixed(2) + "%";
const fmtVol = (v) =>
  v == null ? "—" : "$" + Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(v);
const pctCls = (v) => (v == null ? "" : v > 0 ? "up" : v < 0 ? "down" : "");
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
const setSource = (key, status, note) => {
  state.sources[key] = { status, note };
  renderSources();
};

/* ---------------- clock (WIB) ---------------- */
function tickClock() {
  const now = new Date();
  const timeFmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  });
  const dateFmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta", day: "2-digit", month: "short", year: "numeric",
  });
  $("#clock").textContent = timeFmt.format(now);
  $("#clock-date").textContent = dateFmt.format(now);
  const secs = Math.max(0, Math.ceil((state.nextRefreshAt - Date.now()) / 1000));
  const rs = $("#refresh-state");
  if (!state.firstLoad) {
    rs.textContent = `Updated ${timeFmt.format(new Date(state.lastUpdated))} WIB · next refresh in ${secs}s`;
  }
}

/* ---------------- source status UI ---------------- */
function renderSources() {
  const wrap = $("#source-status");
  wrap.innerHTML = "";
  for (const [key, label] of SOURCE_DEFS) {
    const s = state.sources[key];
    const pill = el("span", `pill ${s.status}`, `${label}: ${s.status.toUpperCase()}`);
    pill.title = s.note;
    wrap.appendChild(pill);
  }
  const detail = $("#source-detail");
  detail.innerHTML = "";
  for (const [key, label] of SOURCE_DEFS) {
    const s = state.sources[key];
    const li = document.createElement("li");
    const dot = el("span", `dot-${s.status}`, s.status === "live" ? "● " : s.status === "unreachable" ? "● " : "● ");
    li.appendChild(dot);
    li.appendChild(document.createTextNode(`${label} — ${s.status}: ${s.note}`));
    detail.appendChild(li);
  }
}

/* ---------------- Drift DLOB parsing (defensive: shape unverified) ---------------- */
function bookPrice(entry) {
  if (entry == null) return null;
  if (Array.isArray(entry)) return asNum(entry[0]);
  if (typeof entry === "object") return asNum(entry.price ?? entry.p ?? entry[0]);
  return asNum(entry);
}
function dlobMid(json) {
  if (!json || typeof json !== "object") return null;
  const bids = json.bids || json.bid || [];
  const asks = json.asks || json.ask || [];
  if (!Array.isArray(bids) || !Array.isArray(asks) || !bids.length || !asks.length) return null;
  const bb = bookPrice(bids[0]);
  const ba = bookPrice(asks[0]);
  if (bb == null || ba == null || bb <= 0 || ba <= 0) return null;
  return (bb + ba) / 2;
}

/* ---------------- Phoenix parsing (defensive: shape unverified) ---------------- */
function phoenixSpot(json, base) {
  if (!json) return null;
  const list = Array.isArray(json) ? json : json.markets || json.data || [];
  if (!Array.isArray(list)) return null;
  for (const m of list) {
    if (!m || typeof m !== "object") continue;
    const sym = String(m.symbol || m.name || m.market || "");
    const b = String(m.baseSymbol || m.base || "");
    const q = String(m.quoteSymbol || m.quote || "");
    const isPair =
      sym.toUpperCase().includes(base + "/USDC") || sym.toUpperCase().includes(base + "-USDC") ||
      (b.toUpperCase() === base && q.toUpperCase() === "USDC");
    if (!isPair) continue;
    const p = asNum(m.markPrice ?? m.lastPrice ?? m.price ?? m.midPrice ?? m.last);
    if (p != null && p > 0) return p;
  }
  return null;
}

/* ---------------- perps fetch ---------------- */
async function fetchPerps() {
  // Spot references (verified live from VM, 6 Dec 2026)
  const cgP = fetchJSON(CG_URL).then(
    (j) => { setSource("coingecko", "live", "spot prices + 24h change OK"); return j; },
    (e) => { setSource("coingecko", "unreachable", String(e.message || e)); return null; }
  );
  const jupP = fetchJSON(JUP_URL).then(
    (j) => { setSource("jupiter", "live", "spot prices + 24h change OK"); return j; },
    (e) => { setSource("jupiter", "unreachable", String(e.message || e)); return null; }
  );
  // Drift DLOB mid-price per market (client-side only; VM egress blocks this host)
  const dlobPs = PERPS.map((p) =>
    fetchJSON(DLOB_URL(p.symbol)).then(
      (j) => ({ symbol: p.symbol, mid: dlobMid(j), rawOk: true }),
      () => ({ symbol: p.symbol, mid: null, rawOk: false })
    )
  );
  // Phoenix all-markets (client-side only; VM egress blocks this host)
  const phxP = fetchJSON(PHOENIX_URL).then(
    (j) => { setSource("phoenix", "live", "market list received"); return j; },
    (e) => { setSource("phoenix", "unreachable", String(e.message || e)); return null; }
  );

  const [cg, jup, dlobs, phx] = await Promise.all([cgP, jupP, Promise.all(dlobPs), phxP]);

  const dlobLive = dlobs.filter((d) => d.mid != null).length;
  const dlobAnyOk = dlobs.some((d) => d.rawOk);
  if (dlobLive === PERPS.length) setSource("drift", "live", `mid-price for ${dlobLive}/${PERPS.length} markets`);
  else if (dlobLive > 0) setSource("drift", "degraded", `mid-price for ${dlobLive}/${PERPS.length} markets only`);
  else if (dlobAnyOk) setSource("drift", "degraded", "reachable but order-book shape unparseable");
  else setSource("drift", "unreachable", "request failed / timed out (8s)");

  let phxUsed = false;
  if (phx != null) {
    const any = PERPS.some((p) => phoenixSpot(phx, p.phx) != null);
    if (!any) setSource("phoenix", "degraded", "reachable but no usable SOL/BTC/ETH-USDC price parsed");
    phxUsed = any;
  }

  state.perps = PERPS.map((p) => {
    const dlob = dlobs.find((d) => d.symbol === p.symbol);
    const cgRow = cg ? cg[p.cgId] : null;
    const jupRow = jup && p.jupMint ? jup[p.jupMint] : null;
    const cgPrice = cgRow ? asNum(cgRow.usd) : null;
    const cgChg = cgRow ? asNum(cgRow.usd_24h_change) : null;
    const jupPrice = jupRow ? asNum(jupRow.usdPrice) : null;
    const jupChg = jupRow ? asNum(jupRow.priceChange24h) : null;
    const phxPrice = phx ? phoenixSpot(phx, p.phx) : null;

    let mark = null, markSrc = null;
    if (dlob && dlob.mid != null) { mark = dlob.mid; markSrc = "Drift"; }
    else if (cgPrice != null) { mark = cgPrice; markSrc = "spot ref"; }
    else if (jupPrice != null) { mark = jupPrice; markSrc = "spot ref"; }
    else if (phxPrice != null) { mark = phxPrice; markSrc = "spot ref"; }

    return {
      symbol: p.symbol,
      mark, markSrc,
      chg24: cgChg != null ? cgChg : jupChg,
      // Funding / OI / 24h volume: not published by the public client-side
      // APIs used (DLOB = order book only; Phoenix = spot). Shown as "—".
      funding: null, oi: null, vol24: null,
    };
  });
  if (phxUsed) setSource("phoenix", "live", "spot prices parsed for perps fallback");
}

/* ---------------- predictions fetch ---------------- */
async function fetchPreds() {
  let markets;
  try {
    markets = await fetchJSON(GAMMA_URL);
    if (!Array.isArray(markets)) throw new Error("unexpected shape");
    setSource("gamma", "live", `${markets.length} markets received`);
  } catch (e) {
    setSource("gamma", "unreachable", String(e.message || e));
    setSource("clob", "unreachable", "skipped — Gamma failed");
    state.preds = [];
    return;
  }

  const rows = [];
  for (const m of markets) {
    if (!m || m.active !== true || m.closed !== false) continue;
    const vol24 = asNum(m.volume24hr);
    if (vol24 == null || vol24 <= 0) continue;
    let prices;
    try { prices = JSON.parse(m.outcomePrices || "[]"); } catch { continue; }
    const yes = asNum(prices[0]);
    const no = asNum(prices[1]);
    if (yes == null || no == null) continue;
    let tokens;
    try { tokens = JSON.parse(m.clobTokenIds || "[]"); } catch { tokens = []; }
    rows.push({
      id: String(m.id), slug: m.slug || "", question: m.question || "(no question)",
      yes, no, vol24, yesToken: tokens && tokens[0] ? String(tokens[0]) : null,
      hist: [], histChg: null,
    });
  }
  rows.sort((a, b) => b.vol24 - a.vol24);
  const top = rows.slice(0, 10);

  // Sparklines: Yes-token price history, last ~48 points (verified live from VM)
  const histResults = await Promise.allSettled(
    top.map((r) =>
      r.yesToken
        ? fetchJSON(CLOB_HISTORY_URL(r.yesToken)).then((j) => {
            const h = Array.isArray(j.history) ? j.history : [];
            return h.map((p) => asNum(p.p)).filter((v) => v != null).slice(-48);
          })
        : Promise.resolve([])
    )
  );
  let withHist = 0;
  histResults.forEach((res, i) => {
    if (res.status === "fulfilled" && res.value.length >= 2) {
      top[i].hist = res.value;
      withHist++;
      const first = res.value[0], last = res.value[res.value.length - 1];
      if (first > 0) top[i].histChg = ((last - first) / first) * 100;
    }
  });
  const anyHistFailed = histResults.some((r) => r.status === "rejected");
  if (withHist === top.length) setSource("clob", "live", `history for ${withHist}/${top.length} markets`);
  else if (withHist > 0) setSource("clob", "degraded", `history for ${withHist}/${top.length} markets`);
  else if (anyHistFailed) setSource("clob", "unreachable", "history requests failed / timed out (8s)");
  else setSource("clob", "degraded", "history returned no points");

  state.preds = top;
}

/* ---------------- rendering ---------------- */
function starButton(id) {
  const b = el("button", "star" + (state.watchlist.has(id) ? " on" : ""), state.watchlist.has(id) ? "★" : "☆");
  b.type = "button";
  b.title = state.watchlist.has(id) ? "Remove from watchlist" : "Add to watchlist";
  b.setAttribute("aria-label", b.title);
  b.addEventListener("click", () => {
    if (state.watchlist.has(id)) state.watchlist.delete(id);
    else state.watchlist.add(id);
    localStorage.setItem(WATCH_KEY, JSON.stringify([...state.watchlist]));
    renderBoards();
  });
  return b;
}

function skeletonRows(tbody, cols, n) {
  tbody.innerHTML = "";
  for (let i = 0; i < n; i++) {
    const tr = el("tr", "skeleton");
    for (let c = 0; c < cols; c++) {
      const td = document.createElement("td");
      td.appendChild(el("span", "skel"));
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }
}

function matchesQuery(text) {
  return !state.query || text.toLowerCase().includes(state.query);
}
function watchFilter(id) {
  return !state.watchOnly || state.watchlist.has(id);
}

function renderPerps() {
  const tbody = $("#perps-body");
  tbody.innerHTML = "";
  const rows = state.perps.filter((r) => watchFilter("perp:" + r.symbol) && matchesQuery(r.symbol));
  $("#perps-count").textContent = `${rows.length}/${state.perps.length} markets`;
  if (!rows.length) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 7; td.className = "missing";
    td.textContent = state.perps.length ? "No markets match the current filter." : "No perps data — all sources unreachable. Try Refresh.";
    tr.appendChild(td); tbody.appendChild(tr);
    return;
  }
  for (const r of rows) {
    const tr = document.createElement("tr");

    const tdStar = document.createElement("td");
    tdStar.className = "c-star-cell"; tdStar.setAttribute("data-label", "");
    tdStar.appendChild(starButton("perp:" + r.symbol));
    tr.appendChild(tdStar);

    const tdSym = document.createElement("td");
    tdSym.setAttribute("data-label", "Market");
    tdSym.appendChild(el("span", "symbol", r.symbol));
    tr.appendChild(tdSym);

    const tdMark = document.createElement("td");
    tdMark.className = "num"; tdMark.setAttribute("data-label", "Mark price");
    tdMark.appendChild(document.createTextNode(fmtPrice(r.mark)));
    if (r.markSrc) {
      const lbl = el("span", "src-label" + (r.markSrc === "Drift" ? " live" : ""),
        r.markSrc === "Drift" ? "Mark (Drift)" : "Mark (spot ref)");
      tdMark.appendChild(lbl);
    }
    tr.appendChild(tdMark);

    const tdChg = document.createElement("td");
    tdChg.className = "num " + pctCls(r.chg24); tdChg.setAttribute("data-label", "24h");
    tdChg.textContent = fmtPct(r.chg24);
    tr.appendChild(tdChg);

    for (const [key, label] of [["funding", "Funding"], ["oi", "Open interest"], ["vol24", "Vol 24h"]]) {
      const td = document.createElement("td");
      td.className = "num missing"; td.setAttribute("data-label", label);
      td.textContent = "—";
      td.title = "Not published by the public client-side APIs used";
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }
}

function renderPreds() {
  const tbody = $("#pred-body");
  tbody.innerHTML = "";
  const rows = state.preds.filter((r) => watchFilter("poly:" + r.id) && matchesQuery(r.question));
  $("#pred-count").textContent = `${rows.length}/${state.preds.length} markets`;
  if (!rows.length) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 6; td.className = "missing";
    td.textContent = state.preds.length ? "No markets match the current filter." : "No prediction data — Polymarket Gamma unreachable. Try Refresh.";
    tr.appendChild(td); tbody.appendChild(tr);
    return;
  }
  for (const r of rows) {
    const tr = document.createElement("tr");

    const tdStar = document.createElement("td");
    tdStar.className = "c-star-cell"; tdStar.setAttribute("data-label", "");
    tdStar.appendChild(starButton("poly:" + r.id));
    tr.appendChild(tdStar);

    const tdQ = document.createElement("td");
    tdQ.className = "q"; tdQ.setAttribute("data-label", "Question");
    const a = document.createElement("a");
    a.href = r.slug ? `https://polymarket.com/event/${r.slug}` : "https://polymarket.com/";
    a.target = "_blank"; a.rel = "noopener"; a.textContent = r.question;
    tdQ.appendChild(a);
    tr.appendChild(tdQ);

    const tdYes = document.createElement("td");
    tdYes.className = "num " + (r.yes >= 0.5 ? "up" : "down");
    tdYes.setAttribute("data-label", "Yes");
    tdYes.textContent = (r.yes * 100).toFixed(1) + "%";
    tr.appendChild(tdYes);

    const tdNo = document.createElement("td");
    tdNo.className = "num " + (r.no >= 0.5 ? "up" : "down");
    tdNo.setAttribute("data-label", "No");
    tdNo.textContent = (r.no * 100).toFixed(1) + "%";
    tr.appendChild(tdNo);

    const tdVol = document.createElement("td");
    tdVol.className = "num"; tdVol.setAttribute("data-label", "Vol 24h");
    tdVol.textContent = fmtVol(r.vol24);
    tr.appendChild(tdVol);

    const tdSpark = document.createElement("td");
    tdSpark.setAttribute("data-label", "Sparkline · 24h");
    if (r.hist.length >= 2) {
      const c = document.createElement("canvas");
      c.className = "spark"; c.width = 120; c.height = 36;
      c.setAttribute("aria-label", "Yes price sparkline, last 24 hours");
      tdSpark.appendChild(c);
      requestAnimationFrame(() => drawSpark(c, r.hist));
    } else {
      tdSpark.appendChild(el("span", "spark-missing", "— no history"));
    }
    tr.appendChild(tdSpark);

    tbody.appendChild(tr);
  }
}

function drawSpark(canvas, pts) {
  const dpr = window.devicePixelRatio || 1;
  const W = 120, H = 36;
  canvas.width = W * dpr; canvas.height = H * dpr;
  canvas.style.width = W + "px"; canvas.style.height = H + "px";
  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  const min = Math.min(...pts), max = Math.max(...pts);
  const span = max - min || 1;
  const x = (i) => (i / (pts.length - 1)) * (W - 4) + 2;
  const y = (v) => H - 4 - ((v - min) / span) * (H - 8);
  const up = pts[pts.length - 1] >= pts[0];
  ctx.beginPath();
  pts.forEach((v, i) => (i === 0 ? ctx.moveTo(x(i), y(v)) : ctx.lineTo(x(i), y(v))));
  ctx.strokeStyle = up ? "#2ee06f" : "#ff5470";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.lineTo(x(pts.length - 1), H - 2); ctx.lineTo(x(0), H - 2); ctx.closePath();
  ctx.fillStyle = up ? "rgba(46,224,111,0.12)" : "rgba(255,84,112,0.12)";
  ctx.fill();
}

function renderMovers() {
  const list = $("#movers-list");
  list.innerHTML = "";
  const items = [];
  for (const r of state.perps) {
    if (r.chg24 != null) items.push({ name: r.symbol, board: "PERPS", chg: r.chg24, note: "spot-based 24h change" });
  }
  for (const r of state.preds) {
    if (r.histChg != null) items.push({ name: r.question, board: "PREDICT", chg: r.histChg, note: "Yes-price history, ~24h" });
  }
  items.sort((a, b) => Math.abs(b.chg) - Math.abs(a.chg));
  const top = items.slice(0, 6);
  if (!top.length) {
    const li = el("li", "empty", "No mover data yet — waiting for the first successful refresh.");
    list.appendChild(li);
  } else {
    top.forEach((m, i) => {
      const li = document.createElement("li");
      li.appendChild(el("span", "rank mono", String(i + 1).padStart(2, "0")));
      li.appendChild(el("span", "m-name", m.name));
      li.appendChild(el("span", "m-board", m.board));
      const chg = el("span", "m-change " + pctCls(m.chg),
        (m.chg > 0 ? "▲ +" : m.chg < 0 ? "▼ " : "") + m.chg.toFixed(2) + "%");
      li.appendChild(chg);
      li.appendChild(el("span", "m-note", m.note));
      list.appendChild(li);
    });
  }
  // Extreme-funding flag — only when funding data actually exists.
  const extreme = state.perps.filter((r) => r.funding != null && Math.abs(r.funding) >= 0.1);
  const ff = $("#funding-flag");
  if (extreme.length) {
    ff.innerHTML = "";
    ff.appendChild(el("b", null, "⚠ Extreme funding: "));
    ff.appendChild(document.createTextNode(
      extreme.map((r) => `${r.symbol} ${r.funding.toFixed(3)}%/8h`).join(" · ")
    ));
  } else if (state.perps.some((r) => r.funding != null)) {
    ff.textContent = "Funding: live, no market at or beyond ±0.10%/8h this cycle.";
  } else {
    ff.textContent = "Funding: no funding data available from the public client-side APIs used this cycle, so no extreme-funding flags can be raised. (Flag rule, when data exists: |funding| ≥ 0.10% per 8h.)";
  }
}

function renderBoards() {
  renderPerps();
  renderPreds();
  renderMovers();
}

/* ---------------- refresh loop ---------------- */
let refreshing = false;
async function refreshAll(manual) {
  if (refreshing) return;
  refreshing = true;
  const btn = $("#refresh-btn");
  btn.disabled = true;
  btn.textContent = "⟳ Updating…";
  if (state.firstLoad) {
    skeletonRows($("#perps-body"), 7, 3);
    skeletonRows($("#pred-body"), 6, 8);
  } else {
    $("#refresh-state").textContent = "Updating…";
  }
  try {
    await Promise.allSettled([fetchPerps(), fetchPreds()]);
    state.lastUpdated = Date.now();
  } finally {
    state.firstLoad = false;
    state.nextRefreshAt = Date.now() + REFRESH_MS;
    refreshing = false;
    btn.disabled = false;
    btn.textContent = "⟳ Refresh";
    renderBoards();
    tickClock();
  }
}

/* ---------------- wire up ---------------- */
$("#search").addEventListener("input", (e) => {
  state.query = e.target.value.trim();
  renderBoards();
});
$("#watchlist-toggle").addEventListener("click", () => {
  state.watchOnly = !state.watchOnly;
  const b = $("#watchlist-toggle");
  b.classList.toggle("active", state.watchOnly);
  b.setAttribute("aria-pressed", String(state.watchOnly));
  b.textContent = state.watchOnly ? "★ Watchlist" : "☆ Watchlist";
  renderBoards();
});
$("#refresh-btn").addEventListener("click", () => refreshAll(true));

setInterval(tickClock, 1000);
setInterval(() => { if (!document.hidden) refreshAll(false); }, REFRESH_MS);
tickClock();
renderSources();
refreshAll(false);
