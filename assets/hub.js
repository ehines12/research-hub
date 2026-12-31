/* Research Hub front end: hash router + generic config-driven dashboard renderer.
   Data comes from data/*.json (written by fetch_data.py) or, in the single-file export,
   from window.HUB_INLINE. To add a dashboard: add a config in config/dashboards/, flip its
   area to "live" in config/hub.json, run refresh.sh. No front-end code changes needed. */
(function () {
  const TZ = "America/Chicago";
  const COLORS = ["#4ea1ff", "#f0883e", "#a371f7", "#3fb950", "#e3b341", "#ff7b72"];
  const ICONS = {
    gauge: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 17a8 8 0 1 1 16 0"/><path d="M12 17l4-5"/><circle cx="12" cy="17" r="1.2"/></svg>',
    globe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z"/></svg>',
    bank: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 9l9-5 9 5M4 9h16M5 9v9M9.5 9v9M14.5 9v9M19 9v9M3 20h18"/></svg>',
    table: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M3 14h18M9 9v11M15 9v11"/></svg>',
    shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z"/><circle cx="12" cy="11" r="3"/><path d="M12 8v-2M12 16v-2M9 11H7M17 11h-2"/></svg>',
    odds: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 16L16 8"/><circle cx="8.5" cy="8.5" r="1.6"/><circle cx="15.5" cy="15.5" r="1.6"/></svg>',
    building: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="5" y="3" width="14" height="18" rx="1.5"/><path d="M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2M11 21v-3h2v3"/></svg>',
    target: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.3"/><path d="M15.5 8.5L21 3"/></svg>',
    chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 20h18M6 16l4-5 3 3 5-7"/><circle cx="18" cy="7" r="1.2"/></svg>'
  };
  const EXT = '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.2" style="vertical-align:-1px"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';
  const app = document.getElementById("app"), crumbs = document.getElementById("crumbs"), stamp = document.getElementById("stamp");
  const INLINE = window.HUB_INLINE || null;
  const cache = {};
  let charts = [], range = localStorage.getItem("rh-range") || "5Y";

  async function load(name) {
    if (cache[name]) return cache[name];
    if (INLINE) return (cache[name] = INLINE[name]);
    const r = await fetch("data/" + name + ".json", { cache: "no-store" });
    if (!r.ok) throw new Error("data/" + name + ".json: HTTP " + r.status);
    return (cache[name] = await r.json());
  }
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const fmtTime = iso => new Date(iso).toLocaleString("en-US", { timeZone: TZ, month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) + " CT";
  function fmtDate(s, freq) {
    const d = new Date(s + "T00:00:00Z");
    if (freq === "Quarterly") return "Q" + (Math.floor(d.getUTCMonth() / 3) + 1) + " " + d.getUTCFullYear();
    if (freq === "Monthly") return d.toLocaleString("en-US", { timeZone: "UTC", month: "short", year: "numeric" });
    return d.toLocaleString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });
  }
  function fmtVal(v, f) {
    if (v == null) return "–";
    if (f === "pct1") return v.toFixed(1) + "%";
    if (f === "pct2") return v.toFixed(2) + "%";
    if (f === "pp2") return (v > 0 ? "+" : "") + v.toFixed(2) + " pp";
    if (f === "k0") return (v > 0 && v < 0 ? "" : "") + Math.round(v).toLocaleString() + "K";
    if (f === "usd2") return "$" + v.toFixed(2);
    if (f === "n1") return v.toFixed(1);
    if (f === "m2") return v.toFixed(2) + "M";
    if (f === "bn0") return "$" + Math.round(v).toLocaleString() + "bn";
    return v.toFixed(2);
  }
  function fmtChg(d, u) {
    const sgn = d > 0 ? "+" : d < 0 ? "−" : "±", a = Math.abs(d);
    if (u === "bp") return sgn + Math.round(a * 100) + " bp";
    if (u === "pp") return sgn + a.toFixed(1) + " pp";
    if (u === "k") return sgn + Math.round(a).toLocaleString() + "K";
    if (u === "pctc") return sgn + a.toFixed(1) + "%";
    if (u === "usd") return sgn + "$" + a.toFixed(2);
    return sgn + a.toFixed(2);
  }
  function cls(d, s) {
    if (s.chg === "bp" || Math.abs(d) < 1e-9) return "flat";
    return (d > 0) !== !!s.invert ? "pos" : "neg";
  }
  function destroy() { charts.forEach(c => c.destroy()); charts = []; }

  async function route() {
    destroy();
    const [h, q] = location.hash.replace(/^#\/?/, "").split("?");
    const rq = new URLSearchParams(q || "").get("r"); if (["1Y", "5Y", "10Y", "Max"].includes(rq)) range = rq;
    const hub = await load("hub");
    const hp = (h || "").split("/"), sub = hp[1] || new URLSearchParams(q || "").get("t");
    const area = hub.areas.find(a => a.id === hp[0]);
    const link = (hub.links || []).find(l => l.id === h && l.embed);
    document.body.classList.toggle("embedded", !!link);
    window.scrollTo(0, 0);
    try {
      if (link) return embed(link);
      if (!area) return home(hub);
      crumbs.innerHTML = '<a href="#/">Hub</a> / ' + esc(area.title);
      if (area.id === "companies") return sub ? companiesPage(sub) : companiesHome();
      if (area.id === "bank-ma") return bankMA(area);
      if (area.id === "kre-iwm") return kreIwm(area);
      if (area.id === "lenders-pipes") return lendersPipes(area);
      if (area.id === "guidance-tracker") return guidanceTracker(area, sub);
      if (area.status === "live") return dashboard(area);
      return soon(area);
    } catch (e) { app.innerHTML = '<p class="err">Failed to load: ' + esc(e.message) + "</p>"; }
  }

  async function home(hub) {
    crumbs.textContent = "";
    document.title = "Research Hub";
    app.innerHTML = '<h1>Research Hub</h1><p class="sub">Financials research workspace. Select an area.</p><div class="tiles">' +
      hub.areas.map(a => '<a class="tile" href="#/' + a.id + '"><span class="badge ' + (a.status === "live" ? "live\">LIVE" : "soon\">COMING SOON") + '</span><div class="ic">' + (ICONS[a.icon] || "") + "</div><h3>" + esc(a.title) + "</h3><p>" + esc(a.tagline) + "</p></a>").join("") + "</div>" +
      ((hub.links || []).length ? '<h2>Links</h2><div class="tiles">' + hub.links.map(l => (l.embed ? '<a class="tile ext" href="#/' + esc(l.id) + '" title="Opens inside the hub"><span class="badge ext">EMBEDDED</span>' : '<a class="tile ext" href="' + esc(l.url) + '" target="_blank" rel="noopener noreferrer" title="' + esc(l.url) + '"><span class="badge ext">EXTERNAL ' + EXT + '</span>') + '<div class="ic">' + (ICONS[l.icon] || "") + "</div><h3>" + esc(l.title) + "</h3><p>" + esc(l.tagline) + '</p><span class="url">' + esc(l.url.replace(/^https?:\/\//, "").replace(/\/$/, "")) + "</span></a>").join("") + "</div>" : "");
    const live = hub.areas.filter(a => a.status === "live");
    try { stamp.textContent = "Data last updated " + fmtTime(await lastChecked(live[0].id)); } catch (e) { stamp.textContent = ""; }
  }

  // last successful check time (data/status.json), falling back to the data file's own stamp
  async function lastChecked(id) {
    let st = null; try { st = await load("status"); } catch (e) {}
    const d = await load(id);
    return (st && st.dashboards && st.dashboards[id] && st.dashboards[id].checked_at) || d.updated_at;
  }

  function embed(l) {
    document.title = l.title + " · Research Hub";
    crumbs.innerHTML = '<a href="#/">Hub</a> / ' + esc(l.title);
    stamp.innerHTML = (l.source ? '<a class="srclink" href="' + esc(l.source.url) + '" target="_blank" rel="noopener noreferrer">Source: ' + esc(l.source.label) + " " + EXT + "</a>" : "") +
      '<a class="btn sm" href="' + esc(l.url) + '" target="_blank" rel="noopener noreferrer">Open in new tab ' + EXT + "</a>";
    app.innerHTML = '<iframe class="embed" src="' + esc(l.url) + '" title="' + esc(l.title) + '" loading="eager"></iframe>';
  }

  function soon(a) {
    document.title = a.title + " · Research Hub";
    stamp.textContent = "";
    app.innerHTML = '<div class="soonbox"><span class="badge soon" style="position:static">COMING SOON</span><h1 style="margin-top:12px">' + esc(a.title) + "</h1><p>" + esc(a.description) + '</p>' +
      (a.planned ? "<h2>Planned views</h2><ul>" + a.planned.map(p => "<li>" + esc(p) + "</li>").join("") + "</ul>" : "") + '<a class="btn" href="#/">Back to hub</a></div>';
  }

  function cutoff() {
    if (range === "Max") return null;
    const d = new Date(); d.setFullYear(d.getFullYear() - parseInt(range)); return d.getTime();
  }

  async function dashboard(area) {
    const D = await load(area.id), cfg = D.config, S = D.series;
    if (cfg.kind === "predictions") return predictionsPage(area, D);
    if (cfg.kind === "bank_conditions") return bankPage(area, D);
    document.title = cfg.title + " · Research Hub";
    const chk = await lastChecked(area.id);
    stamp.innerHTML = "Last updated " + fmtTime(chk) + (chk !== D.updated_at ? '<br><span style="opacity:.75">FRED data last changed ' + fmtTime(D.updated_at) + "</span>" : "");
    const inSec = new Set(cfg.sections.flatMap(sec => sec.kpis || []));
    const kpis = D.kpis ? D.kpis.map(t => chipTile(t, D.series)).join("") : cfg.series.filter(s => s.kpi !== false && !inSec.has(s.key)).map(s => kpiCard(S[s.key], S)).join("");
    const secs = cfg.sections.map((sec, i) => "<h2>" + esc(sec.title) + (sec.link ? ' <a class="hint" href="' + esc(sec.link) + '" target="_blank" rel="noopener noreferrer">source page ' + EXT + "</a>" : "") + "</h2>" + (sec.note ? '<p class="secnote">' + esc(sec.note) + "</p>" : "") +
      (sec.kpis ? '<div class="kpis sec' + (sec.kpi_cols === 3 ? " c3" : "") + '">' + sec.kpis.map(k => kpiCard(S[k], S)).join("") + "</div>" : "") + (sec.nowcast_table ? nowcastTable(sec.nowcast_table, S) : "") + (sec.growth5y && D.growth5y ? '<div id="g5">' + growthTable(D.growth5y) + "</div>" : "") + (sec.auctions ? auctionsTable(D.auctions) : "") + (sec.deposit_pricing ? depositTables(D.deposit_pricing) : "") + (sec.sloos ? '<div id="sloos">' + sloosTable(sec.sloos, S) + "</div>" : "") + (sec.quarterly && D.quarterly ? '<div id="qtr">' + quarterlyTable(D.quarterly, area.id) + "</div>" : "") + (sec.panels.length ? '<div class="panels' + (sec.cols === 2 ? " c2" : "") + '">' + sec.panels.map((p, j) =>
      '<div class="panel' + (p.wide ? " wide" : "") + (p.full ? " full" : "") + '"><h4>' + esc(p.title) + "</h4>" + (cfg.panel_latest ? panelLatest(p, S) : "") + '<div class="cv"><canvas id="c' + i + "_" + j + '"></canvas></div>' + (p.note ? '<div class="pnote">' + esc(p.note) + "</div>" : "") + '<div class="src">Source: ' + [...new Set(p.series.map(k => S[k].src_label || "FRED " + S[k].fred))].map(esc).join(" · ") + "</div></div>").join("") + "</div>" : "")).join("") +
      (D.summary ? summaryTable(D, cfg) : "");
    app.innerHTML = "<h1>" + esc(cfg.title) + '</h1><p class="sub">' + esc(cfg.subtitle) + '</p><div class="kpis">' + kpis + '</div><div class="toolbar"><span>Lookback</span><div class="seg">' +
      ["1Y", "5Y", "10Y", "Max"].map(r => '<button data-r="' + r + '" class="' + (r === range ? "on" : "") + '">' + r + "</button>").join("") + "</div></div>" + secs;
    app.querySelectorAll(".toolbar .seg button").forEach(b => b.onclick = () => {
      range = b.dataset.r; localStorage.setItem("rh-range", range);
      app.querySelectorAll(".toolbar .seg button").forEach(x => x.classList.toggle("on", x === b));
      drawAll(cfg, S);
    });
    const qb = app.querySelector("#qtr");
    if (qb) qb.addEventListener("click", e => {
      const b = e.target.closest("button[data-qv]"), dl = e.target.closest("button[data-csv]");
      const bk = e.target.closest("button[data-bk]");
      if (bk) { setBank(bk.dataset.bk); return; }
      if (b) { qView = b.dataset.qv; localStorage.setItem("rh-qview", qView); qb.innerHTML = quarterlyTable(D.quarterly, area.id); }
      if (dl) downloadCsv(D.quarterly, area.id);
    });
    const gb = app.querySelector("#g5");
    if (gb) gb.addEventListener("click", e => {
      const b = e.target.closest("button[data-gm],button[data-gb]"), dl = e.target.closest("button[data-gcsv]");
      const bk = e.target.closest("button[data-bk]");
      if (bk) { setBank(bk.dataset.bk); return; }
      if (b) { if (b.dataset.gm) gMetric = b.dataset.gm; if (b.dataset.gb) gBasis = b.dataset.gb; gb.innerHTML = growthTable(D.growth5y); g5scroll(); }
      if (dl) growthCsv(D.growth5y, area.id);
    });
    function setBank(k) {  // one bank-group selection drives both tables
      bankView = k; localStorage.setItem("rh-bank", k);
      if (qb) qb.innerHTML = quarterlyTable(D.quarterly, area.id);
      if (gb) { gb.innerHTML = growthTable(D.growth5y); g5scroll(); }
    }
    const sb = app.querySelector("#sloos");
    if (sb) sb.addEventListener("click", e => { if (e.target.closest("button[data-scsv]")) sloosCsv(cfg.sections.find(x => x.sloos).sloos, S); });
    g5scroll();
    drawAll(cfg, S);
  }

  // ---- 5-year loan & deposit growth: EOP or quarter-average basis, YoY or compounded LQA ----
  let gMetric = "yoy", gBasis = "eop", bankView = localStorage.getItem("rh-bank") || "S";
  const BANKS = { D: "Domestic total", L: "Large", S: "Small" }, BANKL = { D: "domestically chartered banks (total)", L: "large domestic banks", S: "small domestic banks" };
  const bankSeg = () => '<span class="glab">Banks</span><div class="seg">' + Object.entries(BANKS).map(([k, l]) => '<button data-bk="' + k + '" class="' + (k === bankView ? "on" : "") + '">' + l + "</button>").join("") + "</div>";
  const hasBanks = rows => rows.some(r => r.bank);
  function g5scroll() { const w = app.querySelector("#g5 .gwrap"); if (w) w.scrollLeft = w.scrollWidth; }  // open on the newest quarters
  const GB = { eop: "End of period (last weekly reading in quarter)", avg: "Quarter average" }, GM = { yoy: "YoY %", lqa: "LQA % (compounded)" };
  const shortD = s => fmtDate(s, "Daily").replace(/, \d{4}$/, "");
  function growthTable(G) {
    const seg = (attr, opts, cur) => '<div class="seg">' + Object.entries(opts).map(([k, l]) => '<button data-' + attr + '="' + k + '" class="' + (k === cur ? "on" : "") + '">' + l + "</button>").join("") + "</div>";
    const banked = hasBanks(G.rows), rows = banked ? G.rows.filter(r => r.bank === bankView) : G.rows;
    let h = '<div class="qbar"><div class="gtg">' + (banked ? bankSeg() : "") + '<span class="glab">Basis</span>' + seg("gb", { eop: "EOP", avg: "Average" }, gBasis) + '<span class="glab">Metric</span>' + seg("gm", { yoy: "YoY %", lqa: "LQA %" }, gMetric) + "</div>" +
      '<div class="qdl"><button class="btn sm" data-gcsv="1">Download CSV</button>' + (INLINE ? "" : '<a class="btn sm" href="data/h8-growth5y.xlsx" download>Download Excel</a>') + "</div></div>" +
      '<div class="gcap">Showing <b>' + esc(GM[gMetric]) + "</b> on a <b>" + esc(GB[gBasis]) + "</b> basis · " + (banked ? esc(BANKL[bankView]) : "all commercial banks") + ", SA · hover a cell for the $bn level and week · <i>scroll left for earlier quarters</i></div>" +
      '<div class="gwrap"><table class="sumtbl qtbl gtbl"><thead><tr><th class="sl">Series</th>' + G.columns.map(c => '<th class="r">' + esc(c.label) +
        (c.partial ? '<span class="qtag">QTD: ' + c.n + " wk" + (c.n > 1 ? "s" : "") + "</span>" : "") + (gBasis === "eop" ? '<span class="wk">wk ' + esc(shortD(c.eop_date)) + "</span>" : '<span class="wk">' + c.n + " wks avg</span>") + "</th>").join("") + "</tr></thead><tbody>";
    for (const r of rows) {
      const top = !r.lvl;
      h += '<tr class="' + (top ? "gtop" : "") + '"><td class="sl" title="FRED ' + esc(r.key) + '" style="padding-left:' + (10 + (r.lvl || 0) * 14) + 'px">' + esc(r.name) + (r.sa === "NSA" ? ' <span class="stl">NSA</span>' : "") + (r.status !== "ok" ? ' <span class="stl">' + esc(r.status.toUpperCase()) + "</span>" : "") + "</td>" +
        r.cells.map(c => { if (!c) return '<td class="r na">–</td>'; const b = c[gBasis], x = b[gMetric];
          const tip = (gBasis === "eop" ? "EOP week " + shortD(c.eop_date) : c.n + " weeks avg") + " · $" + b.level.toLocaleString("en-US", { maximumFractionDigits: 1 }) + "bn · YoY " + (b.yoy == null ? "n/a" : b.yoy.toFixed(2) + "%") + " · LQA " + (b.lqa == null ? "n/a" : b.lqa.toFixed(2) + "%");
          const k = x == null ? "na" : x > 0.005 ? "pos" : x < -0.005 ? "neg" : "flat";
          return '<td class="r ' + k + (c.partial ? " qtd" : "") + '" title="' + esc(tip) + '">' + (x == null ? "–" : (x > 0 ? "+" : x < 0 ? "−" : "") + Math.abs(x).toFixed(1) + "%") + "</td>"; }).join("") + "</tr>";
    }
    return h + "</tbody></table></div>" + (G.note ? '<div class="pnote">' + esc(G.note) + "</div>" : "");
  }
  function growthCsv(G, id) {
    const rows = [];
    for (const basis of ["eop", "avg"]) {
      const head = ["Bank group", "Basis", "Series", "FRED id", "SA/NSA"];
      G.columns.forEach(c => { const l = c.label + (c.partial ? " QTD" : ""); head.push(l + " level ($bn)", l + " YoY %", l + " LQA %", basis === "eop" ? l + " EOP week" : l + " weeks in qtr"); });
      rows.push(head);
      G.rows.forEach(r => { const row = [BANKS[r.bank] ? (r.bank === "D" ? "Domestic total" : BANKS[r.bank] + " domestic") : "", basis === "eop" ? "End of period" : "Quarter average", "  ".repeat(r.lvl || 0) + r.name, r.key, r.sa];
        r.cells.forEach(c => c ? row.push(c[basis].level, c[basis].yoy ?? "", c[basis].lqa ?? "", basis === "eop" ? c.eop_date : c.n) : row.push("", "", "", "")); rows.push(row); });
      rows.push([]);
    }
    if (G.note) rows.push([G.note]);
    const q = v => { v = String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    const blob = new Blob([rows.map(r => r.map(q).join(",")).join("\r\n")], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = id + "-growth5y.csv"; document.body.appendChild(a); a.click(); a.remove();
  }

  // ---- quarterly table (quarter-average levels, YoY, compounded LQA) ----
  let qView = localStorage.getItem("rh-qview") || "yoy";
  function qCell(c, v) {
    if (!c) return '<td class="r na">–</td>';
    const tip = c.n + (c.partial ? " obs so far (QTD), through " : " obs, through ") + fmtDate(c.last, "Daily") + " · avg $" + c.level.toLocaleString("en-US", { maximumFractionDigits: 1 }) + "bn" +
      " · YoY " + (c.yoy == null ? "n/a" : c.yoy.toFixed(2) + "%") + " · LQA " + (c.lqa == null ? "n/a" : c.lqa.toFixed(2) + "%");
    let txt, k = "";
    if (v === "level") txt = c.level.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    else { const x = c[v]; if (x == null) txt = "–"; else { txt = (x > 0 ? "+" : x < 0 ? "−" : "") + Math.abs(x).toFixed(2) + "%"; k = x > 0.005 ? "pos" : x < -0.005 ? "neg" : "flat"; } }
    return '<td class="r ' + k + (c.partial ? " qtd" : "") + '" title="' + esc(tip) + '">' + txt + (c.partial ? "<sup>QTD</sup>" : "") + "</td>";
  }
  function quarterlyTable(Q, id) {
    const V = { level: "Level ($bn, qtr avg)", yoy: "YoY %", lqa: "LQA % (compounded)" };
    const cols = Q.columns, nc = cols.length, banked = Q.groups.some(g => g.bank), groups = banked ? Q.groups.filter(g => !g.bank || g.bank === bankView) : Q.groups;
    // column header: mark QTD and summarize how much of the quarter is in, per frequency
    const hdr = cols.map((c, i) => {
      const part = {}; groups.forEach(g => g.rows.forEach(r => { const x = r.cells[i]; if (x && x.partial) part[r.freq] = x.n; }));
      const tag = Object.entries(part).map(([f, n]) => (f === "Monthly" ? "H.6 QTD: " + n + " of 3 mo" : "QTD: " + n + " wk" + (n > 1 ? "s" : ""))).join("; ");
      return '<th class="r">' + esc(c.label) + (tag ? '<span class="qtag">' + esc(tag) + "</span>" : "") + "</th>"; }).join("");
    let h = '<div class="qbar"><div class="gtg">' + (banked ? bankSeg() : "") + '<div class="seg">' + Object.entries(V).map(([k, l]) => '<button data-qv="' + k + '" class="' + (k === qView ? "on" : "") + '">' + l + "</button>").join("") + "</div></div>" +
      '<div class="qdl"><button class="btn sm" data-csv="1">Download CSV</button>' + (INLINE ? "" : '<a class="btn sm" href="data/' + esc(id) + '-quarterly.xlsx" download>Download Excel</a>') + "</div></div>" +
      '<div class="qwrap"><table class="sumtbl qtbl"><thead><tr><th class="sl">Series</th>' + hdr + "</tr></thead><tbody>";
    for (const g of groups) {
      h += '<tr class="grp"><td class="sl" colspan="1">' + esc(g.title) + '</td><td colspan="' + nc + '"></td></tr>';
      for (const r of g.rows) {
        const ind = (r.name.match(/^ */) || [""])[0].length / 2;
        h += '<tr><td class="sl" style="padding-left:' + (10 + ind * 14) + 'px">' + esc(r.name.trim()) + ' <span class="sid">' + esc(r.key) + "</span>" + (r.sa === "NSA" ? ' <span class="stl">NSA</span>' : "") + (r.status !== "ok" ? ' <span class="stl">' + esc(r.status.toUpperCase()) + "</span>" : "") + "</td>" + r.cells.map(c => qCell(c, qView)).join("") + "</tr>";
      }
    }
    return h + "</tbody></table></div>" + (Q.note ? '<div class="pnote">' + esc(Q.note) + "</div>" : "");
  }
  function downloadCsv(Q, id) {
    const head = ["Group", "Series", "FRED id", "SA/NSA", "Frequency"];
    Q.columns.forEach(c => head.push(c.label + " avg level ($bn)", c.label + " YoY %", c.label + " LQA %", c.label + " obs in qtr", c.label + " partial (QTD)"));
    const rows = [head];
    Q.groups.forEach(g => g.rows.forEach(r => { const row = [g.title, r.name.trim(), r.key, r.sa || "SA", r.freq || ""];
      r.cells.forEach(c => c ? row.push(c.level, c.yoy ?? "", c.lqa ?? "", c.n, c.partial ? "QTD" : "") : row.push("", "", "", "", "")); rows.push(row); }));
    if (Q.note) rows.push([], [Q.note]);
    const q = v => { v = String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    const blob = new Blob([rows.map(r => r.map(q).join(",")).join("\r\n")], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = id + "-quarterly.csv"; document.body.appendChild(a); a.click(); a.remove();
  }

  // ---- prediction markets ----
  const pp = x => x == null ? "–" : (x > 0 ? "+" : x < 0 ? "−" : "±") + Math.abs(x * 100).toFixed(Math.abs(x) < 0.1 ? 1 : 0) + " pp";
  const pct = x => (x * 100 < 1 && x > 0 ? "<1" : x * 100 > 99 && x < 1 ? ">99" : Math.round(x * 100)) + "%";
  const money = (v, venue) => (venue === "Kalshi" ? "" : "$") + (v >= 1e6 ? (v / 1e6).toFixed(1) + "M" : v >= 1e3 ? Math.round(v / 1e3) + "K" : Math.round(v)) + (venue === "Kalshi" ? " ct" : "");
  const shortClose = s => s ? new Date(s).toLocaleDateString("en-US", { timeZone: TZ, month: "short", day: "numeric", year: "numeric" }) : "–";
  function venueBlock(v) {
    const rows = v.outcomes.map(o => '<div class="pmo"><span class="pml" title="' + esc(o.label) + '">' + esc(o.label) + '</span><span class="pmb"><i style="width:' + Math.max(1, Math.min(100, o.p * 100)).toFixed(1) + '%"></i></span><b>' + pct(o.p) + "</b>" +
      '<span class="pmc ' + (o.chg24h > 0.0005 ? "pos" : o.chg24h < -0.0005 ? "neg" : "flat") + '" title="24h change">' + pp(o.chg24h) + '</span><span class="pmc ' + (o.chg7d > 0.0005 ? "pos" : o.chg7d < -0.0005 ? "neg" : "flat") + '" title="7d change">' + pp(o.chg7d) + "</span></div>").join("");
    return '<div class="pmv"><div class="pmh"><span class="pmvn ' + v.venue.toLowerCase() + '">' + esc(v.venue) + '</span><a href="' + esc(v.url) + '" target="_blank" rel="noopener noreferrer">open market ' + EXT + "</a></div>" +
      '<div class="pmhd"><span></span><span></span><span>prob</span><span>24h</span><span>7d</span></div>' + rows +
      '<div class="pmm">7d vol ' + money(v.vol7d || 0, v.venue) + " · " + (v.venue === "Kalshi" ? "OI " + money(v.oi || 0, v.venue) : "OI $" + money(v.oi || 0, "x").slice(1)) + " · closes " + shortClose(v.close) + "</div></div>";
  }

  function bankPage(area, D) {
    const cfg = D.config, C = D.current, comps = D.components || [];
    document.title = cfg.title + " · Research Hub";
    stamp.innerHTML = "Last updated " + fmtTime(D.updated_at);
    const col = x => x == null ? "var(--mut)" : x > 60 ? "var(--up)" : x < 40 ? "var(--dn)" : "var(--warn)";
    const lbl = x => x == null ? "n/a" : x > 60 ? "Supportive" : x < 40 ? "Challenging" : "Neutral";
    const ang = x => Math.PI * (1 - x / 100), pt = (x, r) => [100 + r * Math.cos(ang(x)), 100 - r * Math.sin(ang(x))];
    const arc = (a, b, c) => { const p = pt(a, 80), q = pt(b, 80); return '<path d="M' + p[0] + " " + p[1] + " A80 80 0 0 1 " + q[0] + " " + q[1] + '" stroke="' + c + '" stroke-width="16" fill="none"/>'; };
    const nd = C.score == null ? null : pt(C.score, 66);
    const gauge = '<svg viewBox="0 0 200 112" class="bcg">' + arc(0, 40, "#5a2a2a") + arc(40, 60, "#5a4a1f") + arc(60, 100, "#1f4a2a") +
      (C.score == null ? "" : arc(0, Math.max(C.score, 0.5), col(C.score)) + '<line x1="100" y1="100" x2="' + nd[0] + '" y2="' + nd[1] + '" stroke="#e6edf3" stroke-width="3" stroke-linecap="round"/><circle cx="100" cy="100" r="5" fill="#e6edf3"/>') + "</svg>";
    const chg = (o, t) => { if (!o || o.score == null || C.score == null) return '<span class="flat">' + t + ": n/a</span>"; const d = C.score - o.score;
      return '<span class="' + (Math.abs(d) < 0.05 ? "flat" : d > 0 ? "pos" : "neg") + '">' + (d > 0 ? "+" : "") + d.toFixed(1) + " vs " + t + " (" + o.score.toFixed(1) + ", " + fmtDate(o.date, "Daily").replace(/, \d{4}$/, "") + ")</span>"; };
    let h = "<h1>" + esc(cfg.title) + '</h1><p class="sub">' + esc(cfg.subtitle) + "</p>" +
      '<div class="bctop"><div class="panel bchead">' + gauge + '<div class="bcv" style="color:' + col(C.score) + '">' + (C.score == null ? "n/a" : C.score.toFixed(1)) + '</div><div class="bcl" style="color:' + col(C.score) + '">' + lbl(C.score) + '</div><div class="pnote" style="margin:2px 0 4px">Backtested against KRE relative to small caps (IWM)</div>' +
      '<div class="bcc">' + chg(C.w1, "1 wk ago") + chg(C.m1, "1 mo ago") + (D.deterioration && D.deterioration.current_off_high != null ? '<span class="' + (D.deterioration.current_off_high <= -15 ? "neg" : D.deterioration.current_off_high <= -10 ? "flat" : "pos") + '" title="Ex-equity index vs its trailing 26-week high (in-sample deterioration check)">Ex-equity: ' + D.history[D.history.length - 1].score_ex.toFixed(1) + ', ' + Math.abs(D.deterioration.current_off_high).toFixed(1) + ' pts below 26-wk high (' + D.deterioration.high_26w.toFixed(1) + ')</span>' : '') + (D.flag && D.flag.current.streak != null ? '<span class="' + (D.flag.current.streak >= 6 ? "neg" : D.flag.current.streak >= 4 ? "flat" : "pos") + '" title="Consecutive weeks the ex-equity index has been 15+ pts below its 26-week high. Context only; thresholds fitted in-sample.">' + D.flag.current.streak + ' wk' + (D.flag.current.streak === 1 ? "" : "s") + ' in a row below −15 · ' + [4, 6, 8].map(n => n + "wk " + (D.flag.current.streak >= n ? "ON" : "off")).join(" / ") + ' <i style="color:var(--mut)">(in-sample, fitted)</i></span>' : '') + '</div><div class="pnote">' + C.fav + " favorable · " + C.neu + " neutral · " + C.unf + " unfavorable · " + C.n + " of " + C.total + " scored" + (C.n < C.total ? " (" + (C.total - C.n) + " stale, excluded)" : "") + (C.context_only ? " · " + C.context_only + " context only" : "") + "</div></div>" +
      '<div class="panel"><h4>Category subscores</h4><div class="bccats">' + D.categories.map(c => '<div class="bccat"><div class="bcn">' + esc(c.name) + '<span class="hint">' + c.n + "/" + c.total + (c.context ? " +" + c.context + " ctx" : "") + '</span></div><div class="bcbar"><i style="width:' + (c.score || 0) + "%;background:" + col(c.score) + '"></i></div><div class="bcs" style="color:' + col(c.score) + '">' + (c.score == null ? (c.total === 0 ? "context only, not scored" : "n/a") : c.score.toFixed(0) + " · " + lbl(c.score)) + "</div></div>").join("") + "</div></div></div>";
    h += '<h2>Bank Conditions index (ex-equity) history <span class="hint">series used for signals; excludes the 4 equity relative-performance inputs · headline score (gauge) not plotted · dashed lines 40/60 = Challenging/Neutral/Supportive cutoffs · weekly, point-in-time · ' + (D.coverage_from ? "≥75% of components available from " + fmtDate(D.coverage_from, "Daily") : "") + '</span></h2><div class="toolbar"><span>Lookback</span><div class="seg">' + ["1Y", "5Y", "10Y", "Max"].map(r => '<button data-r="' + r + '" class="' + (r === range ? "on" : "") + '">' + r + "</button>").join("") + '</div></div><div class="panel full"><div class="cv" style="height:340px"><canvas id="bch"></canvas></div><div class="pnote">Line = ex-equity diffusion index. Dashed lines at 40 and 60. Coverage grows as sources begin: SOFR Apr 2018, CRE SLOOS Q4 2013, FDIC CD rates Apr 2021, ICE BofA OAS Oct 2023 (level percentiles score from Oct 2024).</div></div>';
    const v = (x, u) => x == null ? "–" : (u === "%" || u === "pp" ? (x > 0 && u === "pp" ? "+" : "") + x.toFixed(2) + (u === "%" ? "%" : "") : u === "net %" ? x.toFixed(1) : x.toFixed(2));
    const sig = c => c.scored === false ? '<span class="flat b">Context only · not scored</span><span class="dl" style="color:var(--mut)">' + esc(c.context_reason || "") + (c.signal != null ? " (would read " + (c.signal === 1 ? "favorable" : c.signal === -1 ? "unfavorable" : "neutral") + ")" : "") + "</span>" : c.status !== "ok" ? '<span class="stl">STALE · excluded</span>' : c.signal === 1 ? '<span class="pos b">Favorable</span>' : c.signal === -1 ? '<span class="neg b">Unfavorable</span>' : '<span class="flat b">Neutral</span>';
    const dir = c => { if (!c.prior || c.value == null) return "–"; const d = c.value - c.prior.value; if (Math.abs(d) < 1e-6) return '<span class="flat">unch.</span>';
      const good = c.better === "abs" ? Math.abs(c.value) < Math.abs(c.prior.value) : (d > 0) === (c.better === "high"); return '<span class="' + (good ? "pos" : "neg") + '">' + (d > 0 ? "▲ " : "▼ ") + (good ? "improving" : "worsening") + '</span><span class="dl" style="color:var(--mut)">vs ' + v(c.prior.value, c.unit) + " " + fmtDate(c.prior.date, c.freq === "q" ? "Quarterly" : c.freq === "m" ? "Monthly" : "Daily") + "</span>"; };
    const fq = { d: "Daily", w: "Daily", m: "Monthly", q: "Quarterly" };
    const fp = x => x == null ? "–" : (x > 0 ? "+" : "") + x.toFixed(2) + "%";
    if (D.kre && D.kre.length) {
      h += '<h2>Ex-equity index vs its trailing 26-week high <span class="hint">same dates and lookback as the index</span></h2><div class="panel full"><div class="cv" style="height:240px"><canvas id="bcdd"></canvas></div></div><h2>Ex-equity index minus its 26-week high <span class="hint">points · dashed at -10 and -15</span></h2><div class="panel full"><div class="cv" style="height:200px"><canvas id="bcdd2"></canvas></div>' + (() => { const B = (D.deterioration || {}).buckets; if (!B) return ""; const wa = (bs, k) => { let n = 0, t = 0; bs.forEach(b => { if (b[k] != null) { n += b.weeks; t += b[k] * b.weeks; } }); return n ? t / n : null; };
        const band = (c, lab, bs) => '<span style="display:inline-flex;align-items:center;gap:6px;margin-right:18px"><i style="width:12px;height:12px;background:' + c + ';display:inline-block;border-radius:2px"></i>' + lab + ': ' + fp(wa(bs, "rel_iwm_26")) + " KRE vs IWM, " + fp(wa(bs, "mdd_26")) + " max drawdown</span>";
        return '<div class="pnote">Bands, in-sample avg forward 26 wk (2012-2026, overlapping windows, revised data): ' + band("rgba(46,160,67,.5)", "0-10 below", B.slice(0, 2)) + band("rgba(210,153,34,.5)", "10-15 below", [B[2]]) + band("rgba(248,81,73,.5)", "15+ below", [B[3]]) + "</div>"; })() + '</div>' +
'<h2>KRE vs Russell 2000 (IWM) <span class="hint">ratio of adjusted closes, rebased to 100 at Jan 6, 2012 · rising = regionals outperforming small caps</span></h2><div class="panel full"><div class="cv" style="height:240px"><canvas id="bcrel"></canvas></div></div>';
      const DT = D.deterioration;
      if (DT) h += '<h2>Deterioration check: ex-equity index vs its 26-week high <span class="hint">IN-SAMPLE · not a trading signal</span></h2><div class="pnote" style="margin-bottom:6px">Now: ex-equity index ' + (DT.current_off_high == null ? "–" : DT.current_off_high.toFixed(1)) + " pts from its 26-week high of " + DT.high_26w.toFixed(1) + '.</div><div class="tblwrap"><table class="sumtbl atbl"><thead><tr><th>Ex-equity index vs trailing 26-wk high</th><th class="r">Weeks</th><th class="r">KRE vs IWM, fwd 13 wk</th><th class="r">KRE vs IWM, fwd 26 wk</th><th class="r">KRE vs XLF, fwd 26 wk</th><th class="r">KRE max drawdown, fwd 26 wk</th></tr></thead><tbody>' +
        DT.buckets.map(b => "<tr><td>" + esc(b.label) + '</td><td class="r">' + b.weeks + '</td><td class="r b">' + fp(b.rel_iwm_13) + '</td><td class="r b">' + fp(b.rel_iwm_26) + '</td><td class="r b">' + fp(b.rel_xlf_26) + '</td><td class="r b">' + fp(b.mdd_26) + "</td></tr>").join("") +
        '</tbody></table></div><div class="pnote">' + esc((cfg.notes || {}).deterioration || "") + '</div>';

    }
    const FL = D.flag;
    if (FL) {
      const cu = FL.current, onc = cu.on ? "neg" : "pos";
      h += '<h2>Rate shock + credit deterioration flag <span class="hint">context panel · not part of the headline · threshold fixed on 2012-2018 data</span></h2><div class="panel"><div style="display:flex;gap:24px;flex-wrap:wrap;align-items:center"><div class="bcv ' + onc + '" style="font-size:28px">' + (cu.on == null ? "n/a" : cu.on ? "ON" : "OFF") + '</div><div><div class="bcv ' + (cu.confirmed ? "neg" : "pos") + '" style="font-size:20px">Confirmed: ' + (cu.confirmed ? "ON" : "OFF") + '</div><div class="pnote" style="margin:0">flag ON + ' + cu.streak + '/6 wks in a row below −15</div></div><div class="pnote" style="margin:0">ON when the 10Y is up more than +' + FL.rate_bp + "bp over 12 months AND the full Credit subscore (all 11 credit inputs, incl. context-only) is " + Math.abs(FL.threshold).toFixed(1) + " pts or more below its 26-week high (pre-2019 20th percentile).<br>Now: 10Y 12-month change " + (cu.ust12_bp == null ? "–" : (cu.ust12_bp > 0 ? "+" : "") + cu.ust12_bp + "bp") + " (" + (cu.ust12_bp > FL.rate_bp ? "met" : "not met") + ") · Credit " + (cu.credit == null ? "–" : cu.credit.toFixed(1)) + ", " + (cu.credit_off == null ? "–" : Math.abs(cu.credit_off).toFixed(1)) + " pts below its 26-wk high (" + (cu.credit_off != null && cu.credit_off <= FL.threshold ? "met" : "not met") + ')</div></div><div class="cv" style="height:200px;margin-top:8px"><canvas id="bcflag"></canvas></div></div>' +
        (FL.confirmed_events ? '<h4 class="atit" style="margin-top:10px">Confirmed triggers <span class="hint">flag ON and ex-equity index below −15 for 6+ consecutive weeks · IN-SAMPLE, FITTED</span></h4><div class="tblwrap"><table class="sumtbl atbl"><thead><tr><th>Trigger week</th><th class="r">KRE vs IWM, fwd 6 mo</th><th class="r">KRE absolute, fwd 6 mo</th><th class="r">KRE max drawdown, fwd 6 mo</th></tr></thead><tbody>' +
          FL.confirmed_events.map(e => "<tr><td>" + fmtDate(e.date, "Daily") + '</td><td class="r b">' + (e.rel_iwm_26 == null ? "pending" : fp(e.rel_iwm_26)) + '</td><td class="r">' + (e.abs_26 == null ? "pending" : fp(e.abs_26)) + '</td><td class="r b">' + (e.mdd_26 == null ? "pending" : fp(e.mdd_26)) + "</td></tr>").join("") +
          '</tbody></table></div><div class="pnote">Context only. The Confirmed tier rests on two episodes (2018 and 2022); the 6-week streak was picked after looking at the data, and the best streak length differs by index version (4 weeks worked best on the older 41-input index, 6 on the current 30-input one).</div>' : "") +
        '<div class="tblwrap"><table class="sumtbl atbl"><thead><tr><th>Period</th><th>Flag</th><th class="r">Weeks</th><th class="r">KRE vs IWM, fwd 26 wk</th><th class="r">KRE vs XLF, fwd 26 wk</th><th class="r">KRE absolute, fwd 26 wk</th><th class="r">KRE max drawdown, fwd 26 wk</th></tr></thead><tbody>' +
        FL.stats.map(r => "<tr><td>" + esc(r.period) + '</td><td class="b ' + (r.state === "ON" ? "neg" : "") + '">' + r.state + '</td><td class="r">' + r.weeks + '</td><td class="r b">' + fp(r.rel_iwm_26) + '</td><td class="r">' + fp(r.rel_xlf_26) + '</td><td class="r">' + fp(r.abs_26) + '</td><td class="r b">' + fp(r.mdd_26) + "</td></tr>").join("") +
        '</tbody></table></div><div class="pnote">Episodes (first week ON): ' + (FL.episodes.length ? FL.episodes.map(e => fmtDate(e.date, "Daily") + " (" + (e.rel_iwm_26 == null ? "pending" : fp(e.rel_iwm_26) + " vs IWM, " + fp(e.mdd_26) + " max DD") + ")").join(" · ") : "none") + ". " + esc((cfg.notes || {}).flag || "") + "</div>";
    }
    h += '<h2>Components</h2><div class="qbar"><h4 class="atit">' + comps.length + ' inputs <span class="hint">value, as-of date, rule and signal</span></h4><div class="qdl"><button class="btn sm" data-bccsv="c">Components CSV</button>' + (INLINE ? "" : '<a class="btn sm" href="data/bank-conditions-history.csv" download>History CSV</a>') + '<button class="btn sm" data-bccsv="h">History CSV (this view)</button></div></div>' +
      '<div class="tblwrap"><table class="sumtbl atbl bctbl"><thead><tr><th>Component</th><th class="r">Value</th><th>As of</th><th>Rule</th><th>Signal</th><th>Direction</th><th>Source</th></tr></thead><tbody>' +
      D.categories.map(cat => '<tr class="bcgrp"><td colspan="7">' + esc(cat.name) + " · " + (cat.score == null ? "n/a" : cat.score.toFixed(0)) + "</td></tr>" + comps.filter(c => c.cat === cat.name).map(c =>
        "<tr><td>" + esc(c.name) + '</td><td class="r b">' + v(c.value, c.unit) + (c.pct != null ? '<span class="dl" style="color:var(--mut)">' + c.pct + "th pctile</span>" : "") + "</td><td>" + (c.asof ? fmtDate(c.asof, fq[c.freq]) : "–") + '</td><td class="bcrule">' + esc(c.rule) + "</td><td>" + sig(c) + (c.error ? '<span class="dl err">' + esc(c.error) + "</span>" : "") + "</td><td>" + dir(c) + '</td><td class="sid">' + esc(c.sources.join(", ")) + "</td></tr>").join("")).join("") + "</tbody></table></div>";
    h += '<h2>Methodology</h2><div class="panel">' + (cfg.methodology || []).map(p => '<p class="pnote" style="margin:6px 0">' + esc(p) + "</p>").join("") + "</div>";
    app.innerHTML = h;
    const dl = (name, rows) => { const b = new Blob([rows.map(r => r.map(x => x == null ? "" : /[",\n]/.test(String(x)) ? '"' + String(x).replace(/"/g, '""') + '"' : x).join(",")).join("\n")], { type: "text/csv" }); const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = name; a.click(); };
    app.querySelectorAll("button[data-bccsv]").forEach(b => b.onclick = () => b.dataset.bccsv === "c" ?
      dl("bank-conditions-components.csv", [["category", "component", "value", "unit", "as_of", "percentile", "signal", "status", "rule", "sources"]].concat(comps.map(c => [c.cat, c.name, c.value, c.unit, c.asof, c.pct, c.signal, c.status, c.rule, c.sources.join(" ")]))) :
      dl("bank-conditions-history.csv", [["date", "diffusion", "components_scored"].concat(D.categories.map(c => c.name))].concat(D.history.map(r => [r.date, r.score, r.n].concat(D.categories.map(c => r.cats[c.name]))))));
    const draw = () => { charts.forEach(c => c.destroy()); charts = []; const cut = cutoff(), H = D.history.filter(r => !cut || Date.parse(r.date) >= cut);
      const el = document.getElementById("bch"); if (!el) return;
      const ref = y => ({ label: "", data: H.length ? [{ x: Date.parse(H[0].date), y }, { x: Date.parse(H[H.length - 1].date), y }] : [], borderColor: "#5b6b80", borderDash: [4, 4], borderWidth: 1, pointRadius: 0 });
      charts.push(new Chart(el, { type: "line", data: { datasets: [
{ label: "Bank Conditions index (ex-equity), the series used for signals", data: H.filter(r => r.score_ex != null).map(r => ({ x: Date.parse(r.date), y: r.score_ex })), borderColor: "#4ea1ff", backgroundColor: "#4ea1ff", borderWidth: 1.8, pointRadius: 0, tension: 0 },
        ref(40), ref(60)] },
        options: { parsing: false, animation: false, maintainAspectRatio: false, interaction: { mode: "index", intersect: false },
          scales: { x: { type: "time", grid: { color: "#1f2a37" }, ticks: { color: "#8b9bb0", maxTicksLimit: 10 } }, y: { min: 0, max: 100, grid: { color: "#1f2a37" }, ticks: { color: "#8b9bb0" }, afterFit: s => { s.width = 40; } } },
          plugins: { legend: { labels: { color: "#e6edf3", boxWidth: 12, filter: i => i.text } }, tooltip: { filter: i => i.dataset.label, callbacks: { title: t => t.length ? fmtDate(new Date(t[0].parsed.x).toISOString().slice(0, 10), "Daily") : "" } } } } }));
      const K = (D.kre || []).filter(r => !cut || Date.parse(r.date) >= cut), x0 = H.length ? Date.parse(H[0].date) : undefined, x1 = H.length ? Date.parse(H[H.length - 1].date) : undefined;
      const mini = (id, key, label, color, rebase) => { const c = document.getElementById(id); if (!c) return; const base = rebase ? (K.find(r => r[key] != null) || {})[key] : null;
        charts.push(new Chart(c, { type: "line", data: { datasets: [{ label: label + (rebase && cut ? " (rebased to 100 at start of view)" : ""), data: K.filter(r => r[key] != null).map(r => ({ x: Date.parse(r.date), y: base ? 100 * r[key] / base : r[key] })), borderColor: color, borderWidth: 1.6, pointRadius: 0 }] },
          options: { parsing: false, animation: false, maintainAspectRatio: false, interaction: { mode: "index", intersect: false }, layout: { padding: { right: 0 } },
            scales: { x: { type: "time", min: x0, max: x1, grid: { color: "#1f2a37" }, ticks: { color: "#8b9bb0", maxTicksLimit: 10 } }, y: { grid: { color: "#1f2a37" }, ticks: { color: "#8b9bb0" }, afterFit: s => { s.width = 40; } }, y2: { position: "right", display: true, grid: { display: false }, ticks: { display: false }, afterFit: s => { s.width = yw2; } } },
            plugins: { legend: { labels: { color: "#e6edf3", boxWidth: 12 } }, tooltip: { callbacks: { title: t => t.length ? fmtDate(new Date(t[0].parsed.x).toISOString().slice(0, 10), "Daily") : "" } } } } })); };
      const yw2 = (charts[0] && charts[0].scales.y2) ? charts[0].scales.y2.width : 0;
      { const el2 = document.getElementById("bcdd"); if (el2) { const A = D.history, P = [];
        A.forEach((r, i) => { if (r.score_ex == null) return; const w = A.slice(Math.max(0, i - 26), i + 1).map(x => x.score_ex).filter(x => x != null), hi = Math.max(...w); P.push({ x: Date.parse(r.date), v: r.score_ex, hi, off: r.score_ex - hi }); });
        const Q = P.filter(p => !cut || p.x >= cut), rl = y => ({ type: "line", label: "", yAxisID: "y2", data: Q.length ? [{ x: Q[0].x, y }, { x: Q[Q.length - 1].x, y }] : [], borderColor: y === -15 ? "#f85149" : "#d29922", borderDash: [4, 4], borderWidth: 1, pointRadius: 0 });
        const opt = y => ({ parsing: false, animation: false, maintainAspectRatio: false, interaction: { mode: "index", intersect: false }, scales: { x: { type: "time", min: x0, max: x1, offset: false, grid: { color: "#1f2a37" }, ticks: { color: "#8b9bb0", maxTicksLimit: 10 } }, y, y2: { position: "right", display: true, grid: { display: false }, ticks: { display: false }, afterFit: s => { s.width = yw2; } } }, plugins: { legend: { labels: { color: "#e6edf3", boxWidth: 12, filter: i => i.text } }, tooltip: { filter: i => i.dataset.label, callbacks: { title: t => t.length ? fmtDate(new Date(t[0].parsed.x).toISOString().slice(0, 10), "Daily") : "" } } } });
        charts.push(new Chart(el2, { type: "line", data: { datasets: [
          { label: "Ex-equity index", data: Q.map(p => ({ x: p.x, y: p.v })), borderColor: "#f472b6", borderWidth: 1.6, pointRadius: 0 },
          { label: "Trailing 26-wk high", data: Q.map(p => ({ x: p.x, y: p.hi })), borderColor: "#8b9bb0", borderWidth: 1.2, pointRadius: 0, stepped: true }] },
          options: opt({ min: 0, max: 100, grid: { color: "#1f2a37" }, ticks: { color: "#8b9bb0" }, afterFit: s => { s.width = 40; } }) }));
        const el3 = document.getElementById("bcdd2"), rl2 = y => ({ type: "line", label: "", data: Q.length ? [{ x: Q[0].x, y }, { x: Q[Q.length - 1].x, y }] : [], borderColor: y === -15 ? "#f85149" : "#d29922", borderDash: [4, 4], borderWidth: 1, pointRadius: 0 });
        if (el3) charts.push(new Chart(el3, { type: "bar", data: { datasets: [
          { type: "line", label: "6+ wks in a row below −15", data: (() => { const SH = (D.flag && D.flag.streak_hist) || [], m = {}; SH.forEach(r => m[r[0]] = r[1]); return Q.filter(p => m[new Date(p.x).toISOString().slice(0, 10)] >= 6).map(p => ({ x: p.x, y: 2 })); })(), showLine: false, pointStyle: "triangle", pointRadius: 3, borderColor: "#f85149", backgroundColor: "#f85149" },
          { type: "bar", label: "Index minus 26-wk high (pts)", data: Q.map(p => ({ x: p.x, y: p.off })), backgroundColor: Q.map(p => p.off <= -15 ? "rgba(248,81,73,.75)" : p.off <= -10 ? "rgba(210,153,34,.75)" : "rgba(46,160,67,.65)"), barPercentage: 1, categoryPercentage: 1 }, rl2(-10), rl2(-15)] },
          options: opt({ max: 4, suggestedMin: -30, grid: { color: "#1f2a37" }, ticks: { color: "#8b9bb0" }, afterFit: s => { s.width = 40; } }) })); } }
      { const ef = document.getElementById("bcflag"); if (ef && D.flag) { const FH = D.flag.history.filter(r => !cut || Date.parse(r[0]) >= cut);
        charts.push(new Chart(ef, { type: "bar", data: { datasets: [
          { type: "bar", label: "Flag ON", yAxisID: "y", data: FH.map(r => ({ x: Date.parse(r[0]), y: r[1] ? 1 : 0 })), backgroundColor: "rgba(248,81,73,.45)", barPercentage: 1, categoryPercentage: 1 },
          { type: "bar", label: "Confirmed (flag + 6-wk streak)", yAxisID: "y", data: FH.map(r => ({ x: Date.parse(r[0]), y: D.flag.confirmed_hist[D.flag.history.indexOf(r)] ? 1 : 0 })), backgroundColor: "rgba(185,28,28,.95)", barPercentage: 1, categoryPercentage: 1 },
          { type: "line", label: "Credit pts below 26-wk high", yAxisID: "y2", data: FH.filter(r => r[2] != null).map(r => ({ x: Date.parse(r[0]), y: r[2] })), borderColor: "#f472b6", borderWidth: 1.2, pointRadius: 0 },
          { type: "line", label: "10Y 12-month change (bp ÷ 10)", yAxisID: "y2", data: FH.filter(r => r[3] != null).map(r => ({ x: Date.parse(r[0]), y: r[3] / 10 })), borderColor: "#4ea1ff", borderWidth: 1.2, pointRadius: 0 }] },
          options: { parsing: false, animation: false, maintainAspectRatio: false, interaction: { mode: "index", intersect: false },
            scales: { x: { type: "time", min: x0, max: x1, offset: false, grid: { color: "#1f2a37" }, ticks: { color: "#8b9bb0", maxTicksLimit: 10 } }, y: { min: 0, max: 1, display: true, grid: { display: false }, ticks: { display: false }, afterFit: s => { s.width = 40; } }, y2: { position: "right", grid: { color: "#1f2a37" }, ticks: { color: "#8b9bb0" }, afterFit: s => { s.width = yw2; } } },
            plugins: { legend: { labels: { color: "#e6edf3", boxWidth: 12 } }, tooltip: { callbacks: { title: t => t.length ? fmtDate(new Date(t[0].parsed.x).toISOString().slice(0, 10), "Daily") : "" } } } } })); } }
      mini("bcrel", "rel", "KRE / IWM (Jan 2012 = 100)", "#a78bfa", true);
    };
    draw();
    app.querySelectorAll(".toolbar .seg button").forEach(b => b.onclick = () => { range = b.dataset.r; localStorage.setItem("rh-range", range);
      app.querySelectorAll(".toolbar .seg button").forEach(x => x.classList.toggle("on", x === b)); draw(); });
  }

  function predictionsPage(area, D) {
    const cfg = D.config;
    document.title = cfg.title + " · Research Hub";
    stamp.innerHTML = "Odds as of " + fmtTime(D.generated_at || D.updated_at) + (D.stale ? ' · <span class="stl">STALE (a venue failed; last good list shown)</span>' : "");
    const items = D.items || [];
    let h = "<h1>" + esc(cfg.title) + '</h1><p class="sub">' + esc(cfg.subtitle) + "</p>";
    const pins = D.pinned || [];
    for (const g of ["Elections", "Fed & CPI"]) {
      const gi = pins.filter(x => x.group === g); if (!gi.length) continue;
      h += "<h2>" + g + ' <span class="hint">pinned · always shown · not ranked</span></h2><div class="pmgrid">' + gi.map(it =>
        '<div class="pmcard' + (it.venues.length > 1 ? " both" : "") + '"><div class="pmt"><span class="pmr">📌</span>' + esc(it.title) + (it.venues.length > 1 ? ' <span class="pmboth">Kalshi + Polymarket</span>' : ' <span class="hint">' + esc(it.venues[0].venue) + " only</span>") + "</div>" +
        '<div class="pmvs">' + it.venues.map(venueBlock).join("") + "</div></div>").join("") + "</div>";
    }
    for (const g of ["Macro", "Markets", "Geopolitical"]) {
      const gi = items.filter(x => x.group === g); if (!gi.length) continue;
      h += "<h2>" + g + ' <span class="hint">' + gi.length + " of " + items.length + "</span></h2><div class=\"pmgrid\">" + gi.map(it =>
        '<div class="pmcard' + (it.venues.length > 1 ? " both" : "") + '"><div class="pmt"><span class="pmr">#' + it.rank + "</span>" + esc(it.title) + (it.venues.length > 1 ? ' <span class="pmboth">Kalshi + Polymarket</span>' : "") + "</div>" +
        '<div class="pmvs">' + it.venues.map(venueBlock).join("") + "</div></div>").join("") + "</div>";
    }
    const ch = items.filter(x => x.chart);
    if (ch.length) h += '<h2>Probability history <span class="hint">top ' + ch.length + ' by liquidity, daily, up to 90 days</span></h2><div class="panels c2">' + ch.map((it, j) =>
      '<div class="panel"><h4>#' + it.rank + " " + esc(it.title) + " (" + esc(it.venues[0].venue) + ')</h4><div class="cv"><canvas id="pm' + j + '"></canvas></div><div class="src">Source: ' + esc(it.venues[0].venue) + "</div></div>").join("") + "</div>";
    h += '<div class="pnote pmnote">' + esc(cfg.ranking_note || "") + (cfg.pinned_note ? " " + esc(cfg.pinned_note) : "") + "</div><div class=\"pnote pmnote\">" + esc(cfg.disclaimer || "") + "</div>";
    app.innerHTML = h;
    ch.forEach((it, j) => {
      const v = it.venues[0], outs = v.outcomes.filter(o => o.hist && o.hist.length).sort((a, b) => b.p - a.p).slice(0, 4);
      const el = document.getElementById("pm" + j); if (!el || !outs.length) return;
      charts.push(new Chart(el, { type: "line", data: { datasets: outs.map((o, n) => ({ label: o.label, data: o.hist.map(x => ({ x: Date.parse(x[0] + "T00:00:00Z"), y: +(x[1] * 100).toFixed(1) })), borderColor: COLORS[n], backgroundColor: COLORS[n], borderWidth: 1.6, pointRadius: 0, tension: 0 })) },
        options: { parsing: false, animation: false, maintainAspectRatio: false, interaction: { mode: "index", intersect: false },
          scales: { x: { type: "time", time: { minUnit: "day" }, grid: { color: "#1f2a37" }, ticks: { color: "#8b9bb0", maxTicksLimit: 7 } }, y: { min: 0, max: 100, grid: { color: "#1f2a37" }, ticks: { color: "#8b9bb0", callback: x => x + "%" } } },
          plugins: { legend: { labels: { color: "#e6edf3", boxWidth: 12 } }, tooltip: { callbacks: { title: t => t.length ? fmtDate(new Date(t[0].parsed.x).toISOString().slice(0, 10), "Daily") : "", label: t => t.dataset.label + ": " + t.parsed.y.toFixed(1) + "%" } } } } }));
    });
  }

  function kpiCard(s, S) {
    if (!s || !s.latest) return '<div class="kpi failed"><div class="t">' + esc(s ? s.title : "?") + '</div><div class="v">n/a</div><div class="d err">' + esc(s && s.error || "no data") + "</div></div>";
    const L = s.latest, P = s.prior, Y = s.year_ago;
    let c = "";
    const dv = (a, b) => s.chg === "pctc" ? (a / b - 1) * 100 : a - b;
    if (P) { const d = dv(L.value, P.value); c += '<span class="' + cls(d, s) + '">' + fmtChg(d, s.chg) + " vs prior</span>"; }
    if (Y) { const d = dv(L.value, Y.value); c += '<span class="' + cls(d, s) + '">' + fmtChg(d, s.chg) + " y/y</span>"; }
    const YK = s.yoy_key && S && S[s.yoy_key] && S[s.yoy_key].latest;  // y/y from a companion series (e.g. same-weekday TSA y/y)
    if (YK && YK.date === L.date) { const d = YK.value; c += '<span class="' + cls(d, s) + '">' + fmtChg(d, "pctc") + " y/y</span>"; }
    if (L.target) {  // nowcast: show target quarter, as-of date, change vs prior estimate for that quarter
      c = P ? '<span class="' + cls(L.value - P.value, s) + '">' + fmtChg(L.value - P.value, s.chg) + " vs " + fmtDate(P.date, "Daily").replace(/, \d{4}$/, "") + " est.</span>" : '<span class="flat">first estimate for ' + esc(L.target) + "</span>";
    }
    if (s.stats && s.stats.short != null) return statsCard(s);
    if (s.stats && s.stats.vs_ly !== undefined) return chokeCard(s, S);
    const tag = s.link ? "a" : "div", href = s.link ? ' href="' + esc(s.link) + '" target="_blank" rel="noopener noreferrer"' : "";
    const tip = (s.src_label || "FRED " + s.fred) + (L.release ? " · latest update after: " + L.release : "") + (s.error ? " · " + esc(s.error) : "");
    const dline = L.asof ? esc(L.target) + " · as of " + fmtDate(L.asof, "Daily").replace(/, \d{4}$/, "") + (L.mm != null ? " · m/m " + L.mm.toFixed(2) + "%" : "")
                : L.target ? esc(L.target) + " · as of " + fmtDate(L.date, "Daily") + (P ? " · prior " + fmtVal(P.value, s.fmt) : "")
                           : fmtDate(L.date, s.freq) + (P ? " · prior " + fmtVal(P.value, s.fmt) : "");
    return "<" + tag + href + ' class="kpi ' + (s.link ? "linked " : "") + (s.status !== "ok" ? s.status : "") + '" title="' + esc(tip) + '"><div class="t">' + esc(s.title) + (s.link ? " " + EXT : "") + '</div><div class="v">' + fmtVal(L.value, s.fmt) +
      '</div><div class="d">' + dline + (s.status === "stale" ? " · STALE" : "") + '</div><div class="c">' + c + "</div></" + tag + ">";
  }

  function cardShell(s, c, dline) {
    const tag = s.link ? "a" : "div", href = s.link ? ' href="' + esc(s.link) + '" target="_blank" rel="noopener noreferrer"' : "";
    return "<" + tag + href + ' class="kpi ' + (s.link ? "linked " : "") + (s.status !== "ok" ? s.status : "") + '" title="' + esc((s.src_label || "") + (s.error ? " · " + s.error : "")) + '"><div class="t">' + esc(s.title) + (s.link ? " " + EXT : "") +
      '</div><div class="v">' + fmtVal(s.stats.latest, s.fmt) + '</div><div class="d">' + dline + (s.status === "stale" ? " · STALE" : "") + '</div><div class="c">' + c + "</div></" + tag + ">";
  }
  // risk / uncertainty index: short average vs trailing-1Y average, and percentile of the short average vs history
  function statsCard(s) {
    const t = s.stats, daily = s.freq === "Daily", d = t.short - t.avg1y;
    const pc = t.pctile >= 90 ? "neg" : t.pctile <= 25 ? "pos" : "flat";
    const c = '<span class="' + (d > 0 ? "neg" : "pos") + '">' + (daily ? "30d" : "3m") + " avg " + fmtVal(t.short, s.fmt) + " vs 1Y " + fmtVal(t.avg1y, s.fmt) + '</span><span class="' + pc + '">' + Math.round(t.pctile) + ordSfx(Math.round(t.pctile)) + " pctile since " + esc(t.since) + "</span>";
    return cardShell(s, c, fmtDate(t.date, s.freq));
  }
  function ordSfx(n) { const m = n % 100; return (m >= 11 && m <= 13) ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th"); }
  // chokepoint transits (7-day avg): vs same dates last year and vs the 2019-2022 baseline; tanker/container split
  function chokeCard(s, S) {
    const t = s.stats, sg = v => (v > 0 ? "+" : "") + v.toFixed(0) + "%";
    const c = (t.vs_ly != null ? '<span class="' + (t.vs_ly < 0 ? "neg" : "pos") + '">' + sg(t.vs_ly) + " y/y</span>" : "") + (t.vs_base != null ? '<span class="' + (t.vs_base < 0 ? "neg" : "pos") + '">' + sg(t.vs_base) + " vs 2019-22</span>" : "");
    const comp = (s.companions || []).map(k => S[k] && S[k].latest ? (k.endsWith("_tank") ? "tankers " : "containers ") + S[k].latest.value.toFixed(1) : "").filter(Boolean).join(" · ");
    return cardShell(s, c, "7d avg to " + fmtDate(t.date, "Daily").replace(/, \d{4}$/, "") + (comp ? " · " + comp : ""));
  }
  // FDIC deposit pricing: cumulative betas per cycle leg + last-8-quarter-end rates
  // ---- SLOOS: latest survey table (net %, change vs prior survey) + CSV of full history ----
  const svy = t => t ? ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][+t.slice(5, 7) - 1] + " " + t.slice(0, 4) : "–";
  function sloosTable(C, S) {
    const v = x => x == null ? "–" : (x > 0 ? "+" : "") + x.toFixed(1);
    const cell = (k, pol) => { const r = S[k]; if (!r || !r.latest) return '<td class="r">–</td><td class="r">–</td><td class="r">–</td>';
      const L = r.latest.value, P = r.prior ? r.prior.value : null, d = P == null ? null : L - P;
      return '<td class="r b">' + v(L) + '</td><td class="r">' + v(P) + '</td><td class="r ' + (d == null || Math.abs(d) < 0.05 ? "" : (d * pol > 0 ? "pos" : "neg")) + '">' + (d == null ? "–" : (d > 0 ? "+" : "") + d.toFixed(1) + " pp") + "</td>"; };
    const any = S[C.rows[0].std] || {}, lt = any.latest && any.latest.date, pr = any.prior && any.prior.date;
    return '<div class="qbar"><h4 class="atit">Latest survey: ' + svy(lt) + ' <span class="hint">vs ' + svy(pr) + ' · net % of banks</span></h4><div class="qdl"><button class="btn sm" data-scsv="1">Download CSV</button></div></div>' +
      '<div class="tblwrap"><table class="sumtbl atbl"><thead><tr><th>Loan category</th><th class="r">Standards<span class="dl" style="color:var(--mut)">net % tightening</span></th><th class="r">Prior</th><th class="r">Δ</th><th class="r">Demand<span class="dl" style="color:var(--mut)">net % stronger</span></th><th class="r">Prior</th><th class="r">Δ</th></tr></thead><tbody>' +
      C.rows.map(r => "<tr><td>" + esc(r.label) + "</td>" + cell(r.std, -1) + cell(r.dem, 1) + "</tr>").join("") +
      (C.extra || []).map(r => "<tr><td>" + esc(r.label) + "</td>" + cell(r.key, 1) + '<td class="r">–</td><td class="r">–</td><td class="r">–</td></tr>').join("") +
      '</tbody></table></div><p class="pnote">Green = easier standards / stronger demand vs the prior survey; red = tighter / weaker. CSV contains the full history of every series.</p>';
  }
  function sloosCsv(C, S) {
    const cols = C.rows.flatMap(r => [[r.std, r.label + " - standards (net % tightening)"], [r.dem, r.label + " - demand (net % stronger)"]]).concat((C.extra || []).map(r => [r.key, r.label]));
    const maps = cols.map(([k]) => new Map((S[k] && S[k].obs || []).map(o => [o[0], o[1]])));
    const dates = [...new Set(maps.flatMap(m => [...m.keys()]))].sort();
    const q = x => /[",\r\n]/.test(String(x)) ? '"' + String(x).replace(/"/g, '""') + '"' : String(x);
    const rows = [["Survey date"].concat(cols.map(c => c[1])), ["FRED id"].concat(cols.map(c => (S[c[0]] || {}).fred || ""))].concat(dates.map(d => [d].concat(maps.map(m => m.has(d) ? m.get(d) : ""))));
    const blob = new Blob([rows.map(r => r.map(q).join(",")).join("\r\n")], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "sloos.csv"; document.body.appendChild(a); a.click(); a.remove();
  }

  function depositTables(P) {
    if (!P || P.error) return '<p class="err">Deposit pricing unavailable' + (P && P.error ? ": " + esc(P.error) : "") + "</p>";
    const mon = t => fmtDate(t, "Monthly"), prods = P.table.rows.filter(r => r.key !== "ff_m");
    let h = '<div class="dpgrid"><div><h4 class="atit">Cumulative deposit betas <span class="hint">Δ product rate ÷ Δ fed funds, %</span></h4><div class="tblwrap"><table class="sumtbl atbl"><thead><tr><th>Product</th>' +
      P.legs.map(L => '<th class="r">' + esc(L.kind) + '<span class="dl" style="color:var(--mut)">' + mon(L.start) + " → " + mon(L.end) + (L.end_is_latest ? "*" : "") + "<br>FF " + L.ff_start.toFixed(2) + " → " + L.ff_end.toFixed(2) + "%</span></th>").join("") + "</tr></thead><tbody>" +
      prods.map(r => "<tr><td>" + esc(r.label) + "</td>" + P.legs.map(L => { const b = L.betas[r.key];
        return '<td class="r b" title="' + (b ? b.r0.toFixed(2) + "% → " + b.r1.toFixed(2) + "% (" + (b.d_rate >= 0 ? "+" : "") + Math.round(b.d_rate * 100) + " bp)" : "") + '">' + (b ? b.beta.toFixed(0) + "%" : "–") + "</td>"; }).join("") + "</tr>").join("") +
      '</tbody></table></div><p class="pnote">' + esc(P.note || "") + " * still in progress (ends at the latest month). Hover a beta for the start/end rates.</p></div>";
    const T = P.table;
    h += '<div><h4 class="atit">Rates at quarter-end months <span class="hint">%, FDIC national rates; fed funds monthly avg</span></h4><div class="tblwrap"><table class="sumtbl atbl"><thead><tr><th>Product</th>' +
      T.quarters.map(q => '<th class="r">' + q.slice(0, 4) + " Q" + ((+q.slice(5, 7)) / 3) + "</th>").join("") + "</tr></thead><tbody>" +
      T.rows.map(r => "<tr" + (r.key === "ff_m" ? ' class="ffrow"' : "") + "><td>" + esc(r.label) + "</td>" + r.vals.map(v => '<td class="r">' + (v == null ? "–" : v.toFixed(2)) + "</td>").join("") + "</tr>").join("") + "</tbody></table></div></div></div>";
    return h;
  }

  // Treasury coupon auctions: upcoming + recent results vs the prior-6 same-tenor average
  function auctionsTable(A) {
    if (!A) return '<p class="err">No auction data.</p>';
    const f = (v, n) => v == null ? "–" : v.toFixed(n), dl = (v, n, inv) => v == null ? "" : '<span class="dl ' + ((inv ? -v : v) > 0 ? "pos" : (inv ? -v : v) < 0 ? "neg" : "flat") + '">' + (v > 0 ? "+" : "") + v.toFixed(n) + "</span>";
    const sd = x => fmtDate(x, "Daily");
    let h = "";
    if (A.upcoming && A.upcoming.length) h += '<h4 class="atit">Upcoming coupon auctions <span class="hint">TreasuryDirect; sizes appear once announced</span></h4><div class="tblwrap"><table class="sumtbl atbl"><thead><tr><th>Auction</th><th>Security</th><th class="r">Size</th><th>Announced</th><th>Issue</th></tr></thead><tbody>' +
      A.upcoming.map(u => "<tr><td>" + sd(u.date) + "</td><td><b>" + esc(u.tenor) + "</b>" + (u.reopening ? ' <span class="sid">reopening (' + esc(u.term) + ")</span>" : "") + '</td><td class="r">' + (u.size_bn ? "$" + u.size_bn + "bn" : "tbd") + "</td><td>" + (u.announced ? sd(u.announced) : "–") + "</td><td>" + (u.issue ? sd(u.issue) : "–") + "</td></tr>").join("") + "</tbody></table></div>";
    h += '<h4 class="atit">Recent results <span class="hint">small figures = change vs prior-6 same-tenor average' + (A.stale ? " · STALE" : "") + '</span></h4><div class="tblwrap"><table class="sumtbl atbl"><thead><tr><th>Date</th><th>Security</th><th class="r">Size</th><th class="r">High yield</th><th class="r">Bid-to-cover</th><th class="r">Indirect %</th><th class="r">Direct %</th><th class="r">Dealer %</th><th>vs last 6</th></tr></thead><tbody>' +
      A.recent.map(x => '<tr class="v-' + (x.verdict || "na").replace(" ", "") + '"><td>' + sd(x.date) + "</td><td><b>" + esc(x.tenor) + "</b>" + (x.reopening ? ' <span class="sid">reopen</span>' : "") + '</td><td class="r">$' + x.size_bn + 'bn</td><td class="r">' + (x.yield_kind === "disc. margin" ? f(x.yield, 3) + '% <span class="sid">DM</span>' : f(x.yield, 3) + "%") + '</td><td class="r b">' + f(x.btc, 2) + dl(x.d_btc, 2) +
        '</td><td class="r">' + f(x.indirect, 1) + dl(x.d_indirect, 1) + '</td><td class="r">' + f(x.direct, 1) + '</td><td class="r">' + f(x.dealer, 1) + dl(x.d_dealer, 1, true) + '</td><td><span class="vb">' + esc(x.verdict || "n/a") + "</span></td></tr>").join("") + "</tbody></table></div>" +
      (A.note ? '<p class="pnote">' + esc(A.note) + "</p>" : "");
    return h;
  }

  // Cleveland Fed-style nowcast table: rows = target periods still being nowcast, cols = measures
  function nowcastTable(t, S) {
    const rows = {};  // target label -> {kind, start, cells}
    const add = (kind, n, s) => { if (!s || !s.obs_meta) return;
      for (const [d, m] of Object.entries(s.obs_meta)) { if (!m.pending) continue;
        const r = rows[m.target] || (rows[m.target] = { kind, start: d, asof: m.asof, cells: {} });
        r.cells[n] = { v: (s.obs.find(o => o[0] === d) || [])[1], mm: m.mm }; if (m.asof > r.asof) r.asof = m.asof; } };
    t.measures.forEach((m, n) => { add("m", n, S[m.yy]); add("q", n, S[m.q]); });
    const order = Object.entries(rows).sort((a, b) => (a[1].kind === b[1].kind ? a[1].start.localeCompare(b[1].start) : a[1].kind === "m" ? -1 : 1));
    if (!order.length) return '<p class="err">No pending nowcasts found in the Cleveland Fed data.</p>';
    let h = '<div class="tblwrap ncw"><table class="sumtbl nctbl"><thead><tr><th>Target</th>' + t.measures.map(m => '<th class="r">' + esc(m.label) + "</th>").join("") + "<th>As of</th></tr></thead><tbody>";
    for (const [lab, r] of order) {
      h += "<tr><td>" + esc(lab) + ' <span class="sid">' + (r.kind === "m" ? "y/y · m/m" : "q/q SAAR") + "</span></td>" + t.measures.map((m, n) => { const c = r.cells[n];
        return '<td class="r b">' + (c && c.v != null ? c.v.toFixed(2) + "%" + (c.mm != null ? '<span class="mm">' + c.mm.toFixed(2) + "% m/m</span>" : "") : '<span class="sid">released</span>') + "</td>"; }).join("") +
        "<td>" + fmtDate(r.asof, "Daily") + "</td></tr>";
    }
    return h + "</tbody></table></div>" + (t.note ? '<div class="pnote">' + esc(t.note) + "</div>" : "");
  }

  // ---- config-driven extras (used by the H.8 / H.6 dashboard; Macro unaffected) ----
  function fmtLatest(code, v) {
    if (v == null) return "–";
    const n2 = x => x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (code === "pct") return n2(v) + "%";
    if (code === "pp") return (v > 0 ? "+" : "") + n2(v) + " pp";
    if (code === "T") return "$" + n2(v) + "T";
    return n2(v);
  }
  function panelLatest(p, S) {
    return '<div class="plat">' + p.series.map((k, n) => {
      const s = S[k], lab = esc((p.labels && p.labels[n]) || (s && s.title) || k), sw = '<i style="background:' + COLORS[n % COLORS.length] + '"></i>';
      if (!s || !s.obs || !s.obs.length) return "<span>" + sw + lab + ": <b>unavailable</b></span>";
      const L = s.obs[s.obs.length - 1], v = L[1] * (p.scale || 1);
      return "<span>" + sw + lab + ": <b>" + (p.fmt ? fmtLatest(p.fmt[n], v) : v.toFixed(2)) + "</b> (" + fmtDate(L[0], s.freq) + ")" + (s.status !== "ok" ? ' <span class="stl">' + esc(s.status.toUpperCase()) + "</span>" : "") + "</span>";
    }).join("") + "</div>";
  }
  const sgn = v => (v > 0 ? "+" : v < 0 ? "−" : "±");
  function chgTxt(unit, c) {
    if (!c || c.value == null) return "–";
    const a = Math.abs(c.value);
    if (unit === "bp") return sgn(c.value) + Math.round(a).toLocaleString() + " bp";
    if (unit === "pct") return sgn(c.value) + a.toFixed(a < 10 ? 2 : 1) + "%";
    return sgn(c.value) + a.toFixed(2);
  }
  function chgCls(pol, c) {
    if (!c || c.value == null || Math.abs(c.value) < 1e-9) return "flat";
    if (!pol) return "neu";
    return (c.value > 0) === (pol > 0) ? "pos" : "neg";
  }
  function tileVal(fmt, v) {
    if (fmt === "tn") return "$" + (v / 1000).toFixed(2) + "T";
    if (fmt === "pct2") return v.toFixed(2) + "%";
    return fmtVal(v, fmt);
  }
  // trend: latest weekly vs prior-4-wk avg, and QTD avg vs prior-quarter avg (from real H.8 obs only)
  function h8Trend(t, SS) {
    const S = SS && SS[t.key]; if (!S || !S.obs || t.freq !== "Weekly" || t.latest == null) return "";
    const o = S.obs.filter(x => x[1] != null), n = o.length; if (n < 6) return "";
    const pct = t.unit === "pct", ms = d => Date.parse(d), avg = a => a.reduce((s, x) => s + x[1], 0) / a.length, mdt = a => a.reduce((s, x) => s + ms(x[0]), 0) / a.length;
    const ann = (a, b, wks) => pct ? (Math.pow(a / b, 52 / wks) - 1) * 100 : null;
    const row = (lbl, a, b, wks, tip) => { const d = pct ? (a / b - 1) * 100 : (a - b) * 100, an = ann(a, b, wks), c = (Math.abs(d) < 1e-9 || !t.polarity) ? "flat" : ((d > 0) === (t.polarity > 0) ? "pos" : "neg");
      return '<div class="tr ' + c + '" title="' + esc(tip) + '"><span>' + lbl + '</span><b>' + (d > 0 ? "▲ " : d < 0 ? "▼ " : "") + (d > 0 ? "+" : "") + d.toFixed(2) + (pct ? "%" : " bp") + (an != null ? ' <i>' + (an > 0 ? "+" : "") + an.toFixed(1) + "% ann.</i>" : "") + "</b></div>"; };
    let h = "";
    const L = o[n - 1], P4 = o.slice(n - 5, n - 1);
    h += row("Latest vs 4-wk avg", L[1], avg(P4), (ms(L[0]) - mdt(P4)) / 6048e5, "Latest " + L[0] + " vs avg of " + P4[0][0] + " to " + P4[3][0] + (pct ? "; annualized over the gap to the 4-wk avg midpoint" : ""));
    const q = d => { const y = +d.slice(0, 4), m = +d.slice(5, 7); return y * 4 + Math.floor((m - 1) / 3); };
    const qc = q(L[0]), Q = o.filter(x => q(x[0]) === qc), PQ = o.filter(x => q(x[0]) === qc - 1);
    if (Q.length && PQ.length) { const ql = k => "Q" + (k % 4 + 1);
      h += row(ql(qc) + " QTD vs " + ql(qc - 1) + " · " + Q.length + " wk" + (Q.length > 1 ? "s" : ""), avg(Q), avg(PQ), (mdt(Q) - mdt(PQ)) / 6048e5, ql(qc) + " QTD avg (" + Q.length + " wks through " + L[0] + ") vs " + ql(qc - 1) + " avg (" + PQ.length + " wks)" + (pct ? "; annualized over the gap between period midpoints" : "")); }
    return '<div class="trend">' + h + "</div>";
  }
  function chipTile(t, SS) {
    if (t.latest == null) return '<div class="kpi failed"><div class="t">' + esc(t.label) + '</div><div class="v">n/a</div><div class="d err">series unavailable</div></div>';
    const chips = ["1w", "1m", "1y"].map(h => { const c = t.chg && t.chg[h];
      const tip = c ? "vs " + fmtDate(c.vs_date, t.freq) + ": " + tileVal(t.fmt, c.vs_value) : "not meaningful at this frequency";
      return '<div title="' + esc(tip) + '"><span>' + h.toUpperCase() + '</span><b class="' + chgCls(t.polarity, c) + '">' + chgTxt(t.unit, c) + "</b></div>"; }).join("");
    return '<div class="kpi chip ' + (t.status !== "ok" ? t.status : "") + '" title="' + esc((t.src_label || "FRED") + " · " + t.key) + '"><div class="t">' + esc(t.label) + '</div><div class="v">' + tileVal(t.fmt, t.latest) +
      '</div><div class="d">as of ' + fmtDate(t.asof, t.freq) + " · " + esc(t.freq || "") + (t.status === "stale" ? " · STALE" : "") + '</div><div class="chips">' + chips + "</div>" + h8Trend(t, SS) + "</div>";
  }
  function summaryTable(D, cfg) {
    const H = ["1w", "1m", "3m", "1y"]; let sec = null;
    let h = "<h2>" + esc(cfg.summary_title || "Summary") + (cfg.summary_note ? ' <span class="hint">' + esc(cfg.summary_note) + "</span>" : "") + '</h2><div class="tblwrap"><table class="sumtbl"><thead><tr><th>Series</th><th class="r">Latest</th><th>As of</th><th>Chg in</th>' + H.map(x => '<th class="r">' + x.toUpperCase() + "</th>").join("") + "</tr></thead><tbody>";
    for (const r of D.summary) {
      if (r.section !== sec) { sec = r.section; h += '<tr class="grp"><td colspan="8">' + esc(sec) + "</td></tr>"; }
      if (r.missing) { h += "<tr><td>" + esc(r.name) + ' <span class="sid">' + esc(r.id) + '</span></td><td colspan="7" class="err">series unavailable</td></tr>'; continue; }
      h += "<tr><td>" + esc(r.name) + ' <span class="sid">' + esc(r.id) + "</span>" + (r.status !== "ok" ? ' <span class="stl">' + esc(r.status.toUpperCase()) + "</span>" : "") + '</td><td class="r b">' + esc(r.latest_fmt) + "</td><td>" + fmtDate(r.asof, r.freq) + '</td><td class="cu">' + esc(r.change_unit) + "</td>" +
        H.map(x => { const c = r.chg[x]; return '<td class="r ' + chgCls(r.polarity, c) + '" title="' + esc(c ? "vs " + fmtDate(c.vs_date, r.freq) + " (" + c.vs_value.toFixed(2) + ")" : "not meaningful at this frequency") + '">' + esc(r.chg_fmt[x]) + "</td>"; }).join("") + "</tr>";
    }
    return h + "</tbody></table></div>";
  }

  function drawAll(cfg, S) {
    destroy();
    const cut = cutoff();
    const refLine = (y, label) => ({ id: "ref" + y, afterDraw(ch) {
      const sc = ch.scales.y; if (y < sc.min || y > sc.max) return;
      const ctx = ch.ctx, py = sc.getPixelForValue(y); ctx.save(); ctx.strokeStyle = "#8b9bb0"; ctx.setLineDash([4, 4]); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(ch.chartArea.left, py); ctx.lineTo(ch.chartArea.right, py); ctx.stroke();
      if (label) { ctx.fillStyle = "#8b9bb0"; ctx.font = "11px sans-serif"; ctx.fillText(label, ch.chartArea.left + 4, py - 4); } ctx.restore(); } });
    cfg.sections.forEach((sec, i) => sec.panels.forEach((p, j) => {
      const el = document.getElementById("c" + i + "_" + j); if (!el) return;
      const datasets = p.series.map((k, n) => {
        const s = S[k], sc = p.scale || 1; let pts = (s.obs || []).map(o => ({ x: Date.parse(o[0] + "T00:00:00Z"), y: +(o[1] * sc).toFixed(4) }));
        // quarterly series: pad the window one quarter so 1Y shows >= 4 quarters
        if (p.since) pts = pts.filter(o => o.x >= Date.parse(p.since + "T00:00:00Z"));
        else if (cut) { const c = s.freq === "Quarterly" ? cut - 100 * 864e5 : cut; pts = pts.filter(o => o.x >= c); }
        const col = COLORS[n % COLORS.length], t = (p.types && p.types[n]) || (p.type === "bar" ? "bar" : "line");
        const ds = { type: t, label: (p.labels && p.labels[n]) || s.title, data: pts, borderColor: t === "bar" ? col : (p.types ? "#f0883e" : col), backgroundColor: t === "bar" ? pts.map(o => o.y < 0 ? "#f85149" : col) : (p.fill ? col + "22" : col), borderWidth: t === "bar" ? 0 : (p.types ? 2 : 1.6), pointRadius: t === "line" && p.types ? 1.5 : 0, tension: 0, fill: p.fill ? "origin" : false, order: t === "line" ? 0 : 1 };
        if (p.stacked) {  // component bars / areas keep their own colour; a line overlays as the total
          Object.assign(ds, { borderColor: col, backgroundColor: t === "bar" ? col + "c0" : (p.fill ? col + "99" : col), stack: t === "line" && !p.fill ? "total" : "parts",
            borderWidth: p.fill ? 1 : (t === "bar" ? 0 : 2), pointRadius: 0, fill: p.fill ? (n === 0 ? "origin" : "-1") : false, barPercentage: 1, categoryPercentage: 1 });
        }
        if (p.y2 && p.y2.includes(k)) ds.yAxisID = "y2";
        if (p.dashed && p.dashed.includes(k)) Object.assign(ds, { borderDash: [5, 4], borderColor: "#8b9bb0", backgroundColor: "#8b9bb0", borderWidth: 1.3 });
        return ds;
      });
      const plugins = [];
      if (p.zero) plugins.push(refLine(0)); if (p.ref != null) plugins.push(refLine(p.ref, p.refLabel));
      const S0 = S[p.series[0]];
      const yax = { grid: { color: "#1f2a37" }, ticks: { color: "#8b9bb0" } };
      if (p.stacked) { yax.stacked = true; if (p.fill) { yax.min = 0; yax.max = 100; } }
      const scalesX = { type: "time", stacked: !!p.stacked, time: { minUnit: "month", unit: (S0.freq === "Quarterly" && range === "1Y") ? "quarter" : undefined }, grid: { color: "#1f2a37" }, ticks: { color: "#8b9bb0", maxTicksLimit: 7 } };
      const scales = { x: scalesX, y: yax };
      if (p.y2) scales.y2 = { position: "right", grid: { display: false }, ticks: { color: "#8b9bb0" } };
      charts.push(new Chart(el, {
        type: p.type === "bar" ? "bar" : "line", data: { datasets }, plugins,
        options: {
          parsing: false, normalized: true, animation: false, maintainAspectRatio: false, interaction: { mode: "index", intersect: false },
          scales,
          plugins: {
            decimation: { enabled: p.type !== "bar" && !p.types && !p.stacked, algorithm: "lttb", samples: 600 },
            legend: { display: p.series.length > 1 && !cfg.panel_latest, labels: { color: "#e6edf3", boxWidth: 12 } },
            tooltip: { callbacks: { title: it => it.length ? fmtDate(new Date(it[0].parsed.x).toISOString().slice(0, 10), S0.freq) : "", label: it => it.dataset.label + ": " + (p.fmt ? fmtLatest(p.fmt[it.datasetIndex], it.parsed.y) : fmtVal(it.parsed.y, S[p.series[it.datasetIndex]].fmt)) } }
          }
        }
      }));
    }));
  }

  // ---- companies: config-driven per-ticker pages (data/companies.json, built by companies/build_companies.py) ----
  function cfmt(v, f) {
    if (v == null) return "n/a";
    if (f === "m1") return "$" + v.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + "M";
    if (f === "m2") return "$" + v.toFixed(2) + "M";
    if (f === "bn1") return "$" + v.toFixed(1) + "bn";
    if (f === "bn2") return "$" + v.toFixed(2) + "bn";
    if (f === "bnf") return (v < 0 ? "−$" : "$") + Math.abs(v).toFixed(2) + "bn";
    if (f === "n0") return Math.round(v).toLocaleString();
    if (f === "x2") return v.toFixed(2);
    if (f === "usd2") return "$" + v.toFixed(2);
    if (f === "pct1") return v.toFixed(1) + "%";
    if (f === "bps") return v.toFixed(1) + " bps";
    return String(v);
  }
  function cchg(cur, prev, f) {  // % change for levels, pp / bps / $ deltas for ratios, flows and EPS-like values
    if (cur == null || prev == null) return null;
    if (f === "pct1") return { d: cur - prev, t: (cur - prev >= 0 ? "+" : "−") + Math.abs(cur - prev).toFixed(1) + " pp" };
    if (f === "bps") return { d: cur - prev, t: (cur - prev >= 0 ? "+" : "−") + Math.abs(cur - prev).toFixed(1) + " bps" };
    if (f === "bnf") return { d: cur - prev, t: (cur - prev >= 0 ? "+$" : "−$") + Math.abs(cur - prev).toFixed(2) + "bn" };
    if (!prev) return null;
    const p = (cur / prev - 1) * 100; return { d: p, t: (p >= 0 ? "+" : "−") + Math.abs(p).toFixed(1) + "%" };
  }
  async function companiesHome() {
    const C = (await load("companies")).companies;
    document.title = "Companies · Research Hub"; stamp.textContent = "";
    app.innerHTML = '<h1>Companies</h1><p class="sub">Quarterly KPIs from SEC 8-K earnings releases. Select a company.</p><div class="tiles">' + C.map(c => {
      const R = c.rows, L = R[R.length - 1], Y = R[R.length - 5], F = {}; c.fields.forEach(f => F[f.key] = f);
      const kp = (c.tiles || c.kpis.slice(0, 3)).map(k => { const f = F[k], y = cchg(L[k], Y[k], f.fmt), cl = !y || Math.abs(y.d) < 1e-9 ? "flat" : (y.d > 0) !== !!f.invert ? "pos" : "neg";
        return '<div class="ctk"><span>' + esc(f.label.replace("*", "")) + "</span><b>" + cfmt(L[k], f.fmt) + '</b><i class="' + cl + '">' + (y ? y.t + " YoY" : "") + "</i></div>"; }).join("");
      return '<a class="tile" href="#/companies/' + esc(c.ticker) + '"><span class="badge live">' + esc(L.q) + '</span><div class="ic">' + ICONS.building + "</div><h3>" + esc(c.name) + ' <span class="hint">' + esc(c.ticker) + '</span></h3><div class="ctks">' + kp + "</div>" + (c.ticker === "WT" ? '<div class="ctks" id="wtmft"></div>' : c.ticker === "LAZ" ? '<div class="ctks" id="lazmt"></div>' : "") + "</a>"; }).join("") + "</div>";
    load("laz_monthly_aum").then(D => { const el = document.getElementById("lazmt"); if (!el || !D) return; const L = D.months[D.months.length - 1], S = D.stats;
      const mo = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][+L.month.slice(5) - 1] + " " + L.month.slice(2, 4), b = v => (v < 0 ? "−$" : "$") + Math.abs(v / 1000).toFixed(1) + "bn";
      el.innerHTML = '<div class="ctk"><span>' + mo + ' net flows</span><b>' + b(L.net) + '</b><i class="flat">' + (L.rounded ? "rounded · " : "") + 'monthly</i></div><div class="ctk"><span>T12M net flows*</span><b>' + b(S.t12.net) + '</b><i class="' + (S.t12.net >= 0 ? "pos" : "neg") + '">' + (S.t12.net_pct_beg >= 0 ? "+" : "−") + Math.abs(S.t12.net_pct_beg).toFixed(1) + "% of AUM</i></div>"; }).catch(() => {});
    load("wt_monthly_flows").then(D => { const el = document.getElementById("wtmft"); if (!el || !D) return; const M = D.months.filter(r => !r.missing), L = M[M.length - 1];
      const mo = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][+L.month.slice(5) - 1] + " " + L.month.slice(2, 4), sg = v => (v < 0 ? "−" : "+") + Math.abs(v).toFixed(1) + "%";
      el.innerHTML = '<div class="ctk"><span>' + mo + ' net flows</span><b>' + (L.net < 0 ? "−$" : "$") + Math.abs(L.net / 1000).toFixed(2) + 'bn</b><i class="flat">monthly</i></div><div class="ctk"><span>' + mo + ' organic growth*</span><b>' + sg(L.og_ann_pct) + '</b><i class="' + (L.t6_og_pct == null ? "flat" : L.og_ann_pct >= L.t6_og_pct ? "pos" : "neg") + '">6M avg ' + (L.t6_og_pct == null ? "n/a" : sg(L.t6_og_pct)) + "</i></div>"; }).catch(() => {});
  }
  async function companiesPage(t) {
    const C = (await load("companies")).companies;
    const c = C.find(x => x.ticker === (t || "").toUpperCase());
    if (!c) return companiesHome();
    document.title = c.ticker + " · Companies · Research Hub";
    crumbs.innerHTML = '<a href="#/">Hub</a> / <a href="#/companies">Companies</a> / ' + esc(c.ticker);
    stamp.textContent = "";
    const F = {}; c.fields.forEach(f => F[f.key] = f);
    const R = c.rows, n = R.length, L = R[n - 1], P = R[n - 2], Y = R[n - 5];
    const sw = '<a class="btn sm" href="#/companies">← Back to Companies</a>';
    const kp = c.kpis.map(k => { const f = F[k], q = cchg(L[k], P[k], f.fmt), y = cchg(L[k], Y[k], f.fmt);
      const cl = o => !o || Math.abs(o.d) < 1e-9 ? "flat" : (o.d > 0) !== !!f.invert ? "pos" : "neg";
      return '<div class="kpi"><div class="t">' + esc(f.label) + '</div><div class="v">' + cfmt(L[k], f.fmt) + '</div><div class="d"><span class="' + cl(q) + '">' + (q ? q.t : "n/a") + '</span> <span class="flat">QoQ</span> &nbsp; <span class="' + cl(y) + '">' + (y ? y.t : "n/a") + '</span> <span class="flat">YoY</span></div></div>'; }).join("");
    const grs = []; c.fields.forEach(f => { if (!f.grp) return; const l = grs[grs.length - 1]; if (l && l.g === f.grp) l.n++; else grs.push({ g: f.grp, n: 1 }); });
    const th = (grs.length ? '<tr><th class="sl"></th><th></th>' + grs.map(g => '<th colspan="' + g.n + '" style="text-align:left;color:var(--acc);border-left:1px solid var(--line)">' + esc(g.g) + "</th>").join("") + "<th></th></tr>" : "") +
      "<tr><th class=\"sl\">Quarter</th><th>Period end</th>" + c.fields.map(f => '<th class="r">' + esc(f.label) + "</th>").join("") + "<th>Source</th></tr>";
    const lk = (u, t) => '<a class="hint" style="color:var(--acc);margin-right:8px" href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' + esc(t) + " " + EXT + "</a>";
    const tb = R.slice().reverse().map(r => '<tr><td class="sl b">' + esc(r.q) + (r.flags && r.flags.length ? '<sup title="' + esc(r.flags.join("; ")) + '">calc ⚠</sup>' : "") + "</td><td>" + esc(r.end) + "</td>" + c.fields.map(f => '<td class="r' + (r[f.key] == null ? " na" : "") + '">' + cfmt(r[f.key], f.fmt) + "</td>").join("") +
      "<td>" + lk(r.src, "8-K") + (r.src2 ? lk(r.src2, r.src2_label || "10-Q") : "") + (r.src3 ? lk(r.src3, r.src3_label || "src") : "") + "</td></tr>").join("");
    app.innerHTML = '<div class="qbar"><div><h1>' + esc(c.name) + " (" + esc(c.ticker) + ')</h1><p class="sub" style="margin:0">Latest quarter: ' + esc(L.q) + " (ended " + esc(L.end) + "). " + esc(c.fiscal) + "</p></div>" + sw + "</div>" +
      '<h2>Latest quarter <span class="hint">vs prior quarter (QoQ) and year-ago quarter (YoY)</span></h2><div class="kpis sec">' + kp + "</div>" + (c.ticker === "CNS" ? '<div id="ncw"></div>' : c.ticker === "WT" ? '<div id="wtmf"></div><div id="wtw"></div>' : c.ticker === "LAZ" ? '<div id="lazm"></div>' : "") +
      '<h2>Trends <span class="hint">last ' + n + ' quarters</span></h2><div class="panels">' + c.charts.map((ch, i) => '<div class="panel"><h4>' + esc(ch.title) + '</h4><div class="cv"><canvas id="cc' + i + '"></canvas></div></div>').join("") + "</div>" +
      '<div class="qbar" style="margin-top:30px"><h2 style="margin:0">Quarterly data</h2><div class="qdl"><button class="btn" id="cocsv">CSV</button><a class="btn" href="data/company-' + esc(c.ticker) + '.xlsx" download>Excel</a></div></div>' +
      '<div class="qwrap"><table class="sumtbl qtbl' + (grs.length ? " mftbl" : "") + '"><thead>' + th + "</thead><tbody>" + tb + "</tbody></table></div>" +
      c.notes.map(x => '<div class="pnote">' + esc(x) + "</div>").join("") + (c.ticker === "CNS" ? '<div id="cnsmf"></div>' : "");
    document.getElementById("cocsv").onclick = () => {
      const q = v => { v = v == null ? "n/a" : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
      const rows = [["Quarter", "Period end"].concat(c.fields.map(f => f.label), ["Source"], R.some(r => r.src2) ? ["Source 2", "Source 3", "Flags"] : [])].concat(R.map(r => [r.q, r.end].concat(c.fields.map(f => r[f.key]), [r.src], R.some(x => x.src2) ? [r.src2, r.src3, (r.flags || []).join("; ")] : [])));
      const blob = new Blob([rows.map(r => r.map(q).join(",")).concat(["", ...c.notes.map(q)]).join("\r\n")], { type: "text/csv" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "company-" + c.ticker + ".csv"; document.body.appendChild(a); a.click(); a.remove();
    };
    const labels = R.map(r => r.q);
    c.charts.forEach((ch, i) => {
      const datasets = ch.series.map((k, j) => { const col = COLORS[j % COLORS.length], ty = (ch.types && ch.types[j]) || ch.type;
        return { type: ty, label: F[k].label.replace("*", ""), data: R.map(r => r[k]), borderColor: col, backgroundColor: ty === "bar" ? (ch.stacked ? col + "c0" : R.map(r => r[k] < 0 ? "#f85149" : col)) : col,
          borderWidth: ty === "bar" ? 0 : 2, pointRadius: ty === "line" ? 2 : 0, yAxisID: ch.y2 && ch.y2.includes(k) ? "y2" : "y", order: ty === "line" ? 0 : 1, spanGaps: false }; });
      const g = { color: "#1f2a37" }, tk = { color: "#8b9bb0" };
      const scales = { x: { stacked: !!ch.stacked, grid: g, ticks: Object.assign({ maxTicksLimit: 7, maxRotation: 0 }, tk) }, y: { stacked: !!ch.stacked, grid: g, ticks: tk } };
      if (ch.y2) scales.y2 = { position: "right", grid: { display: false }, ticks: tk };
      charts.push(new Chart(document.getElementById("cc" + i), { type: ch.type, data: { labels, datasets },
        options: { animation: false, maintainAspectRatio: false, interaction: { mode: "index", intersect: false }, scales,
          plugins: { legend: { display: ch.series.length > 1, labels: { color: "#e6edf3", boxWidth: 12 } },
            tooltip: { callbacks: { label: it => it.dataset.label + ": " + cfmt(it.parsed.y, F[ch.series[it.datasetIndex]].fmt) } } } } }));
    });
    if (c.ticker === "CNS") cnsNowcast(R).catch(e => { const el = document.getElementById("ncw"); if (el) el.innerHTML = '<div class="pnote">Nowcast unavailable: ' + esc(e.message) + "</div>"; });
    if (c.ticker === "CNS") cnsMonthlyFlows().catch(e => { const el = document.getElementById("cnsmf"); if (el) el.innerHTML = '<div class="pnote">Monthly flows unavailable: ' + esc(e.message) + "</div>"; });
    if (c.ticker === "LAZ") lazMonthly().catch(e => { const el = document.getElementById("lazm"); if (el) el.innerHTML = '<div class="pnote">Monthly AUM unavailable: ' + esc(e.message) + "</div>"; });
    if (c.ticker === "WT") wtMonthlyFlows().catch(e => { const el = document.getElementById("wtmf"); if (el) el.innerHTML = '<div class="pnote">Monthly flows unavailable: ' + esc(e.message) + "</div>"; });
    if (c.ticker === "WT") wtEarningsPower(R).catch(e => { const el = document.getElementById("wtw"); if (el) el.innerHTML = '<div class="pnote">Earnings power unavailable: ' + esc(e.message) + "</div>"; });
  }

  // ---- CNS nowcast (data/cns_nowcast.json, built by companies/nowcast/nowcast.py) ----
  async function cnsNowcast(R) {
    const N = await load("cns_nowcast"), el = document.getElementById("ncw"); if (!el) return;
    const C = N.current, X = N.next, P = N.consensus.providers, B = N.bt_stats, W = N.wealth, PL = N.pipeline;
    const med = a => { a = a.filter(v => v != null).sort((x, y) => x - y); if (!a.length) return null; const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
    const cr = med(P.map(p => p.q4_rev)), ce = med(P.map(p => p.q4_eps)), lo = k => Math.min(...P.map(p => p[k]).filter(v => v != null)), hi = k => Math.max(...P.map(p => p[k]).filter(v => v != null));
    const sg = v => (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(1) + "%", cls = v => v > 0 ? "pos" : v < 0 ? "neg" : "flat";
    const L = R[R.length - 1];
    const uR = localStorage.getItem("cns-cons-rev"), uE = localStorage.getItem("cns-cons-eps");
    const card = (t, v, d) => '<div class="kpi"><div class="t">' + t + '</div><div class="v">' + v + '</div><div class="d">' + d + "</div></div>";
    const vsC = (v, c, f) => c == null ? '<span class="flat">consensus n/a</span>' : '<span class="' + cls(v - c) + '">' + sg((v / c - 1) * 100) + '</span> <span class="flat">vs cons. median ' + f(c) + "</span>";
    const m = v => "$" + v.toFixed(1) + "M", e2 = v => "$" + v.toFixed(2), bn = v => "$" + v.toFixed(2) + "bn";
    const s3 = (k, f) => ["M1", "M2", "QE"].map(nm => { const s = B[nm][k]; return "<td class=\"r\">" + (s ? f(s) : "n/a") + "</td>"; }).join("");
    const pct = s => s.mape.toFixed(2) + "% <span class=\"hint\">(bias " + (s.bias >= 0 ? "+" : "") + s.bias.toFixed(2) + ", max " + s.max.toFixed(1) + ")</span>";
    const eps = s => "$" + s.mae.toFixed(3) + " <span class=\"hint\">(bias " + (s.bias >= 0 ? "+" : "") + s.bias.toFixed(3) + ", n=" + s.n + ")</span>";
    const btRows = N.backtest.slice().reverse().map(b => "<tr><td class=\"sl b\">" + esc(b.q) + "</td><td class=\"r\">" + bn(b.act_avg) + "</td>" + ["M1", "M2", "QE"].map(k => '<td class="r">' + (b[k] ? bn(b[k].avg) + ' <span class="hint">' + sg((b[k].avg / b.act_avg - 1) * 100) + "</span>" : "n/a") + "</td>").join("") +
      '<td class="r">' + m(b.act_rev) + '</td><td class="r">' + (b.QE ? m(b.QE.rev) : "n/a") + '</td><td class="r">' + e2(b.act_eps) + '</td><td class="r' + (b.QE && b.QE.eps != null ? "" : " na") + '">' + (b.QE && b.QE.eps != null ? e2(b.QE.eps) : "n/a") + "</td></tr>").join("");
    const wk = W.weeks.length ? W.weeks.slice().reverse().map(w => '<tr><td class="sl">' + esc(w.from) + " → " + esc(w.to) + '</td><td class="r ' + cls(w.flow_m) + '">' + (w.flow_m >= 0 ? "+$" : "−$") + Math.abs(w.flow_m).toFixed(0) + 'M</td><td class="r">' + w.funds + '</td><td class="r">' + w.stale + "</td></tr>").join("")
      : '<tr><td colspan="4" class="sl hint">Accumulating: first snapshot ' + esc(W.first || "n/a") + ". The first weekly implied-flow reading appears after next week's snapshot.</td></tr>";
    el.innerHTML = '<h2>Nowcast <span class="hint">' + esc(C.q) + " · index prices through " + esc(N.asof_prices) + " · anchor " + esc(C.anchor) + " AUM " + bn(C.anchor_aum) + "</span></h2>" +
      '<div class="kpis sec">' +
      card("Avg AUM " + esc(C.q) + " (nowcast)", bn(C.avg_aum), '<span class="flat">vs ' + esc(L.q) + " " + bn(L.aum_avg) + '</span> <span class="' + cls(C.avg_aum - L.aum_avg) + '">' + sg((C.avg_aum / L.aum_avg - 1) * 100) + "</span>") +
      card("Revenue " + esc(C.q) + " (GAAP)", m(C.rev), vsC(C.rev, uR ? +uR : cr, m)) +
      card("Adj. EPS " + esc(C.q), e2(C.eps), vsC(C.eps, uE ? +uE : ce, e2)) +
      card("Next: " + esc(X.q) + " avg AUM / rev / EPS", bn(X.avg_aum), '<span class="flat">' + m(X.rev) + " · " + e2(X.eps) + " (flat prices)</span>") +
      card("Implied next-Q institutional flow", (PL.implied_next_q >= 0 ? "+$" : "−$") + Math.abs(PL.implied_next_q).toFixed(2) + "bn", '<span class="flat">from pipeline ' + bn(PL.pipe_now) + " · R² " + PL.next1.r2.toFixed(2) + " (weak)</span>") +
      "</div>" +
      '<div class="panels c2"><div class="panel"><h4>Daily AUM path, ' + esc(C.q) + ' ($bn): proxy-rolled (solid) and projected at flat prices + flow run-rate (dashed)</h4><div class="cv"><canvas id="ncp"></canvas></div></div>' +
      '<div class="panel"><h4>Pipeline (t) vs institutional net flows (t+1), $bn</h4><div class="cv"><canvas id="ncs"></canvas></div></div></div>' +
      '<div class="qwrap"><table class="sumtbl qtbl"><thead><tr><th class="sl">Strategy proxy</th><th class="r">Weight at anchor</th><th class="r">Price return QTD</th></tr></thead><tbody>' +
      Object.keys(C.weights).map(k => '<tr><td class="sl">' + esc(k) + '</td><td class="r">' + C.weights[k].toFixed(1) + '%</td><td class="r ' + cls(C.qtd_proxy[k]) + '">' + sg(C.qtd_proxy[k]) + "</td></tr>").join("") +
      '<tr><td class="sl">Net flow run-rate (avg of last 3 monthly releases)</td><td class="r" colspan="2">' + (C.run_rate_month >= 0 ? "+$" : "−$") + Math.abs(C.run_rate_month).toFixed(0) + "M / month</td></tr>" +
      '<tr><td class="sl">Fee rate used (prior-quarter GAAP revenue / avg AUM)</td><td class="r" colspan="2">' + C.fee_bps.toFixed(1) + " bps</td></tr></tbody></table></div>" +
      '<h3 style="margin-top:22px">Consensus ' + esc(C.q) + ' <span class="hint">as of ' + esc(N.consensus.asof) + ", low confidence: " + esc(N.consensus.note) + "</span></h3>" +
      '<div class="qwrap"><table class="sumtbl qtbl"><thead><tr><th class="sl">Source</th><th class="r">Revenue</th><th class="r">Adj. EPS</th><th class="r">Analysts</th><th class="r">Nowcast vs rev.</th><th class="r">Nowcast vs EPS</th></tr></thead><tbody>' +
      P.map(p => '<tr><td class="sl"><a style="color:var(--acc)" href="' + esc(p.url) + '" target="_blank" rel="noopener">' + esc(p.name) + '</a></td><td class="r">' + (p.q4_rev != null ? m(p.q4_rev) : "n/a") + '</td><td class="r">' + (p.q4_eps != null ? e2(p.q4_eps) : "n/a") + '</td><td class="r">' + esc(p.analysts) + '</td><td class="r ' + cls(C.rev - p.q4_rev) + '">' + sg((C.rev / p.q4_rev - 1) * 100) + '</td><td class="r ' + cls(C.eps - p.q4_eps) + '">' + sg((C.eps / p.q4_eps - 1) * 100) + "</td></tr>").join("") +
      '<tr><td class="sl b">Median (range)</td><td class="r">' + m(cr) + ' <span class="hint">(' + m(lo("q4_rev")) + "–" + m(hi("q4_rev")) + ')</span></td><td class="r">' + e2(ce) + ' <span class="hint">(' + e2(lo("q4_eps")) + "–" + e2(hi("q4_eps")) + ')</span></td><td></td><td class="r ' + cls(C.rev - cr) + '">' + sg((C.rev / cr - 1) * 100) + '</td><td class="r ' + cls(C.eps - ce) + '">' + sg((C.eps / ce - 1) * 100) + "</td></tr>" +
      '<tr><td class="sl">Your consensus (saved in this browser)</td><td class="r"><input id="ucr" type="number" step="0.1" placeholder="rev $M" value="' + esc(uR || "") + '" style="width:90px"></td><td class="r"><input id="uce" type="number" step="0.01" placeholder="EPS" value="' + esc(uE || "") + '" style="width:70px"></td><td colspan="3" class="hint">Overrides the median in the cards above. Clear to revert.</td></tr></tbody></table></div>' +
      '<h3 style="margin-top:22px">Backtest <span class="hint">out-of-sample, ' + N.backtest.length + " quarters; info sets: M1 = end of month 1 (no in-quarter AUM release yet), M2 = end of month 2 (month-1 release known), QE = quarter end (month-1 and month-2 releases known)</span></h3>" +
      '<div class="qwrap"><table class="sumtbl qtbl"><thead><tr><th class="sl">Error</th><th class="r">M1</th><th class="r">M2</th><th class="r">QE</th></tr></thead><tbody>' +
      '<tr><td class="sl">Avg AUM, MAPE</td>' + s3("avg", pct) + '</tr><tr><td class="sl">Revenue, MAPE</td>' + s3("rev", pct) + '</tr><tr><td class="sl">Adj. EPS, mean abs. error</td>' + s3("eps", eps) + "</tr></tbody></table></div>" +
      '<details style="margin-top:8px"><summary class="hint" style="cursor:pointer">Per-quarter backtest detail</summary><div class="qwrap"><table class="sumtbl qtbl"><thead><tr><th class="sl">Quarter</th><th class="r">Actual avg AUM</th><th class="r">M1</th><th class="r">M2</th><th class="r">QE</th><th class="r">Actual rev.</th><th class="r">QE rev.</th><th class="r">Actual EPS</th><th class="r">QE EPS</th></tr></thead><tbody>' + btRows + "</tbody></table></div></details>" +
      '<h3 style="margin-top:22px">Wealth flow tracker <span class="hint">weekly implied flows = Δ fund net assets − prior net assets × total return; low confidence until validated against the ' + esc(C.q) + " reported Wealth flows</span></h3>" +
      '<div class="pnote">Coverage: ' + W.funds.length + " U.S. funds/ETFs, net assets " + bn(W.cov_mf_bn) + " mutual funds (" + (W.cov_mf_bn / W.rep_mf_bn * 100).toFixed(0) + "% of reported Mutual Funds " + bn(W.rep_mf_bn) + ") and " + bn(W.cov_etf_bn) + " ETFs (" + (W.cov_etf_bn / W.rep_etf_bn * 100).toFixed(0) + "% of reported " + bn(W.rep_etf_bn) + ") vs " + esc(W.rep_asof) + ". Snapshots: " + W.snapshots + " (" + esc(W.first || "n/a") + " → " + esc(W.last || "n/a") + "). Tracking accuracy vs reported quarterly Wealth flows: n/a until the first full quarter of snapshots (" + esc(C.q) + " results). Not covered: SICAVs, SMAs/models, other wealth vehicles.</div>" +
      '<div class="qwrap"><table class="sumtbl qtbl"><thead><tr><th class="sl">Week</th><th class="r">Implied net flow</th><th class="r">Funds</th><th class="r">Unchanged net assets (stale)</th></tr></thead><tbody>' + wk + "</tbody></table></div>" +
      '<h3 style="margin-top:22px">Pipeline conversion <span class="hint">OLS of institutional net flows on prior-quarter won-but-unfunded pipeline</span></h3>' +
      '<div class="qwrap"><table class="sumtbl qtbl"><thead><tr><th class="sl">Model</th><th class="r">Intercept</th><th class="r">Slope</th><th class="r">t-stat</th><th class="r">R²</th><th class="r">n</th><th class="r">Resid. s.d.</th><th class="r">Implied at ' + bn(PL.pipe_now) + "</th></tr></thead><tbody>" +
      [["Next quarter", PL.next1, PL.implied_next_q], ["Next 2 quarters (sum)", PL.next2, PL.implied_next_2q]].map(([t, r, v]) => '<tr><td class="sl">' + t + '</td><td class="r">' + r.a.toFixed(2) + '</td><td class="r">' + r.b.toFixed(2) + '</td><td class="r">' + r.t.toFixed(2) + '</td><td class="r">' + r.r2.toFixed(2) + '</td><td class="r">' + r.n + '</td><td class="r">$' + r.resid_sd.toFixed(2) + 'bn</td><td class="r">' + (v >= 0 ? "+$" : "−$") + Math.abs(v).toFixed(2) + "bn</td></tr>").join("") + "</tbody></table></div>" +
      '<div class="pnote">Method and assumptions. Anchor: prior quarter-end AUM by strategy from the 8-K earnings release (Q3 2026 reports Real Estate combined; split U.S./global using the Jun 30, 2026 mix). Daily roll: each strategy bucket × its proxy ETF price (not total) return, so distributions are netted out approximately; CNS portfolios are active, so tracking error vs proxies is real. Known month-end totals from CNS monthly preliminary AUM releases re-anchor the path (residual spread linearly as flows). After the last data point: prices flat, net flows at the average of the last 3 monthly releases. Avg AUM = mean of daily values over weekdays. Revenue = prior-quarter GAAP revenue per $ of avg AUM per day × nowcast avg AUM × days (blended fee rate; revenue by vehicle is not disclosed, so mix shifts are not captured; performance fees not modelled). Adj. EPS = linear fit of adj. EPS on GAAP revenue over the prior 8 quarters (captures operating leverage; no share-count or non-operating modelling). Next quarter assumes flat prices from the last close.</div>' +
      '<div class="pnote">Low-confidence pieces: consensus (1–2 analysts, providers disagree); Wealth tracker (Yahoo Finance fund net assets, refresh timing per fund not guaranteed; paid-out distributions show as outflows); pipeline regression (R² ' + PL.next1.r2.toFixed(2) + ", not statistically significant: the pipeline has not predicted next-quarter institutional flows). Sources: " + Object.keys(N.sources.monthly).length + " monthly AUM releases (PR Newswire), " + Object.keys(N.sources.strategy).length + " 8-K earnings releases (SEC EDGAR), Yahoo Finance daily closes (" + Object.values(N.sources.proxies).join(", ") + "). Built " + esc(N.generated) + " UTC." + (N.warnings.length ? " Warnings: " + esc(N.warnings.join("; ")) : "") + "</div>";
    const sv = (id, k) => { const i = document.getElementById(id); i.onchange = () => { i.value ? localStorage.setItem(k, i.value) : localStorage.removeItem(k); route(); }; };
    sv("ucr", "cns-cons-rev"); sv("uce", "cns-cons-eps");
    const g = { color: "#1f2a37" }, tk = { color: "#8b9bb0" };
    const pa = C.path, hist = pa.map(p => p.proj ? null : p.aum), pr = pa.map((p, i) => p.proj || (pa[i + 1] && pa[i + 1].proj) ? p.aum : null);
    charts.push(new Chart(document.getElementById("ncp"), { type: "line", data: { labels: pa.map(p => p.d.slice(5)), datasets: [
      { label: "Proxy-rolled", data: hist, borderColor: COLORS[0], borderWidth: 2, pointRadius: 0 },
      { label: "Projected", data: pr, borderColor: COLORS[0], borderDash: [5, 4], borderWidth: 2, pointRadius: 0 },
      { label: L.q + " avg", data: pa.map(() => L.aum_avg), borderColor: "#8b9bb0", borderWidth: 1, pointRadius: 0 },
      { label: C.q + " nowcast avg", data: pa.map(() => C.avg_aum), borderColor: COLORS[1], borderWidth: 1, borderDash: [2, 3], pointRadius: 0 }] },
      options: { animation: false, maintainAspectRatio: false, interaction: { mode: "index", intersect: false }, scales: { x: { grid: g, ticks: Object.assign({ maxTicksLimit: 7, maxRotation: 0 }, tk) }, y: { grid: g, ticks: tk } },
        plugins: { legend: { labels: { color: "#e6edf3", boxWidth: 12 } } } } }));
    charts.push(new Chart(document.getElementById("ncs"), { type: "scatter", data: { datasets: [
      { label: "Quarters", data: PL.points.map(p => ({ x: p.pipe, y: p.next_inst, q: p.q })), backgroundColor: COLORS[0] },
      { label: "Fit", type: "line", data: [0, 2.2].map(x => ({ x, y: PL.next1.a + PL.next1.b * x })), borderColor: COLORS[1], pointRadius: 0, borderWidth: 1.5 }] },
      options: { animation: false, maintainAspectRatio: false, scales: { x: { type: "linear", title: { display: true, text: "Pipeline at t ($bn)", color: "#8b9bb0" }, grid: g, ticks: tk }, y: { title: { display: true, text: "Inst. net flows t+1 ($bn)", color: "#8b9bb0" }, grid: g, ticks: tk } },
        plugins: { legend: { labels: { color: "#e6edf3", boxWidth: 12 } }, tooltip: { callbacks: { label: it => (it.raw.q ? it.raw.q + ": " : "") + "pipeline $" + it.raw.x.toFixed(2) + "bn → $" + it.raw.y.toFixed(2) + "bn" } } } } }));
  }


  // ---- CNS monthly flows (data/cns_monthly_flows.json, built by companies/nowcast/cns_monthly_flows.py) ----
  async function cnsMonthlyFlows() {
    const D = await load("cns_monthly_flows"), el = document.getElementById("cnsmf"); if (!el) return;
    const M = D.months, n = M.length, L = M[n - 1], V = D.vehicles, VL = {}; V.forEach(v => VL[v.key] = v.label);
    const view = localStorage.getItem("cns-mf-view") || "sum", veh = localStorage.getItem("cns-mf-veh") || "total";
    const f0 = v => v == null ? "n/a" : (v < 0 ? "−" : "") + Math.abs(v).toLocaleString("en-US", { maximumFractionDigits: 0 });
    const fs = v => v == null ? "n/a" : (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toLocaleString("en-US", { maximumFractionDigits: 0 });
    const fp = v => v == null ? "n/a" : (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(1) + "%";
    const cl = v => v == null ? "na" : v > 0 ? "pos" : v < 0 ? "neg" : "flat";
    const bn = v => "$" + (v / 1000).toFixed(1) + "bn";
    const ml = m => { const [y, mo] = m.split("-"); return ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][+mo - 1] + " " + y; };
    const CN = { beg: "Beginning AUM", net: "Net flows", mkt: "Market app/(dep)", dist: "Distributions", xfer: "Transfers", end: "Ending AUM", og: "Organic growth, ann.*" };
    const cell = (r, k, c) => { const x = r.rows[k]; if (!x) return '<td class="r na">–</td>';
      if (c === "og") return '<td class="r ' + cl(x.og_ann_pct) + '">' + fp(x.og_ann_pct) + "</td>";
      if (c === "xfer" && x.xfer == null) return '<td class="r na">–</td>';
      return '<td class="r' + (c === "net" ? " " + cl(x.net) : "") + (c === "end" ? " b" : "") + '">' + (c === "net" || c === "xfer" ? fs(x[c]) : f0(x[c])) + "</td>"; };
    const flag = r => r.checks && r.checks.length ? '<sup title="' + esc(r.checks.join("; ")) + '">⚠</sup>' : "";
    const src = r => '<td><a class="hint" style="color:var(--acc)" href="' + esc(r.url) + '" target="_blank" rel="noopener noreferrer">' + (r.source.indexOf("PDF") >= 0 ? "PDF" : r.source.indexOf("Newswire") >= 0 ? "PRN" : "CNS") + " " + EXT + "</a></td>";
    const mcell = r => '<td class="sl b">' + ml(r.month) + flag(r) + '<span class="sid">' + esc(r.release_date || "") + "</span></td>";
    const rows = M.slice().reverse();
    let thead = "", tbody = "";
    if (view === "sum") {
      const g = '<tr><th class="sl"></th><th class="r" colspan="7" style="text-align:center">Total AUM</th><th class="r" colspan="3" style="text-align:center">Net flows by vehicle</th><th class="r" colspan="3" style="text-align:center">Organic growth, ann.*</th><th></th></tr>';
      thead = g + '<tr><th class="sl">Month <span class="hint">release date</span></th>' + ["beg", "net", "mkt", "dist", "xfer", "end", "og"].map(c => '<th class="r">' + CN[c] + "</th>").join("") +
        ["Wealth", "Institutional", "Closed-end"].map(x => '<th class="r">' + x + "</th>").join("") + ["Wealth", "Institutional", "Closed-end"].map(x => '<th class="r">' + x + "</th>").join("") + "<th>Source</th></tr>";
      tbody = rows.map(r => "<tr>" + mcell(r) + ["beg", "net", "mkt", "dist", "xfer", "end", "og"].map(c => cell(r, "total", c)).join("") +
        ["wealth", "institutional", "cef"].map(k => cell(r, k, "net")).join("") + ["wealth", "institutional", "cef"].map(k => cell(r, k, "og")).join("") + src(r) + "</tr>").join("");
    } else if (view === "veh") {
      const cols = ["beg", "net", "mkt", "dist", "xfer", "end", "og"];
      thead = '<tr><th class="sl">Month <span class="hint">release date</span></th>' + cols.map(c => '<th class="r">' + CN[c] + "</th>").join("") + "<th>Source</th></tr>";
      const rr = rows.filter(r => r.rows[veh]);
      tbody = rr.length ? rr.map(r => "<tr>" + mcell(r) + cols.map(c => cell(r, veh, c)).join("") + src(r) + "</tr>").join("") : '<tr><td class="sl hint" colspan="9">Not reported in any month.</td></tr>';
    } else {
      const cols = ["beg", "net", "mkt", "dist", "xfer", "end", "og"];
      thead = '<tr><th class="sl"></th>' + V.map(v => '<th colspan="7" style="text-align:center;border-left:1px solid var(--line)">' + esc(v.label) + "</th>").join("") + "<th></th></tr>" +
        '<tr><th class="sl">Month</th>' + V.map(() => cols.map(c => '<th class="r">' + CN[c] + "</th>").join("")).join("") + "<th>Source</th></tr>";
      tbody = rows.map(r => "<tr>" + mcell(r) + V.map(v => cols.map(c => cell(r, v.key, c)).join("")).join("") + src(r) + "</tr>").join("");
    }
    const T = L.rows.total, card = (t, v, d) => '<div class="kpi"><div class="t">' + t + '</div><div class="v">' + v + '</div><div class="d">' + d + "</div></div>";
    const nf = k => { const x = L.rows[k]; return x ? card(esc(VL[k].replace(" (Open-end Funds)", "").replace(" (total)", "")) + " net flows", '<span class="' + cl(x.net) + '">' + fs(x.net) + "M</span>", '<span class="flat">' + fp(x.og_ann_pct) + " ann.* · end " + bn(x.end) + "</span>") : ""; };
    const segb = '<div class="seg">' + [["sum", "Summary"], ["veh", "By vehicle"], ["full", "Full breakdown"]].map(([k, l]) => '<button data-mfv="' + k + '" class="' + (k === view ? "on" : "") + '">' + l + "</button>").join("") + "</div>" +
      (view === "veh" ? ' <select id="mfveh" style="margin-left:8px">' + V.map(v => '<option value="' + v.key + '"' + (v.key === veh ? " selected" : "") + ">" + esc(v.label) + "</option>").join("") + "</select>" : "");
    const disc = Object.entries(D.discrepancies || {});
    el.innerHTML = '<h2 style="margin-top:30px">Monthly flows <span class="hint">CNS preliminary monthly AUM releases · ' + ml(D.coverage.from) + " → " + ml(D.coverage.to) + " · " + D.coverage.n + " months · $ millions</span></h2>" +
      '<h3 style="margin:6px 0 10px">' + ml(L.month) + ' <span class="hint">released ' + esc(L.release_date || "n/a") + "</span></h3>" +
      '<div class="kpis sec">' + card("Total net flows", '<span class="' + cl(T.net) + '">' + fs(T.net) + "M</span>", '<span class="flat">' + fp(T.og_ann_pct) + " ann.* · mkt " + fs(T.mkt) + "M · dist. " + fs(T.dist) + "M</span>") +
      nf("wealth") + nf("institutional") + nf("cef") +
      card("Ending AUM", bn(T.end), '<span class="' + cl(T.end - T.beg) + '">' + fs(T.end - T.beg) + "M</span> <span class=\"flat\">vs " + bn(T.beg) + "</span>") + "</div>" +
      '<div class="panel full"><h4>Monthly net flows by vehicle ($M, stacked) and total</h4><div class="cv" style="height:280px"><canvas id="mfc"></canvas></div></div>' +
      '<div class="qbar" style="margin-top:18px"><div class="gtg">' + segb + '</div><div class="qdl"><button class="btn" id="mfcsv">CSV</button>' + (INLINE ? "" : '<a class="btn" href="data/company-CNS-monthly-flows.xlsx" download>Excel</a>') + "</div></div>" +
      '<div class="qwrap"><table class="sumtbl qtbl mftbl"><thead>' + thead + "</thead><tbody>" + tbody + "</tbody></table></div>" +
      D.notes.map(x => '<div class="pnote">' + esc(x) + "</div>").join("") +
      '<div class="pnote">* Organic growth (annualized) = net flows ÷ beginning AUM × 12 — <b>derived</b>, not reported by CNS. – = not reported for that vehicle/month (Transfers: column shown only in months with transfers).' +
      (disc.length ? " ⚠ Arithmetic check in the source release: " + disc.map(([m, c]) => ml(m) + " — " + c.join("; ")).join(" | ") + ". Values are shown exactly as reported." : "") +
      (D.coverage.missing.length ? " Missing months: " + D.coverage.missing.join(", ") + "." : " No missing months.") + " Built " + esc(D.generated) + " UTC.</div>";
    el.querySelectorAll("[data-mfv]").forEach(b => b.onclick = () => { localStorage.setItem("cns-mf-view", b.dataset.mfv); cnsMonthlyFlows(); });
    const sel = document.getElementById("mfveh"); if (sel) sel.onchange = () => { localStorage.setItem("cns-mf-veh", sel.value); cnsMonthlyFlows(); };
    document.getElementById("mfcsv").onclick = () => {
      const q = v => { v = v == null ? "" : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
      const cols = ["beg", "net", "mkt", "dist", "xfer", "end", "og"];
      const hdr = ["Month", "Period end", "Release date"].concat(...V.map(v => cols.map(c => v.label + " - " + (c === "og" ? "Organic growth % ann. (derived)" : CN[c]))), ["Source", "Source checks"]);
      const body = rows.map(r => [r.month, r.period_end, r.release_date].concat(...V.map(v => cols.map(c => { const x = r.rows[v.key]; return !x ? "" : c === "og" ? x.og_ann_pct : x[c]; })), [r.url, (r.checks || []).join("; ")]));
      const blob = new Blob([[hdr].concat(body).map(r => r.map(q).join(",")).concat(["", "$ millions", ...D.notes.map(q)]).join("\r\n")], { type: "text/csv" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "CNS-monthly-flows.csv"; document.body.appendChild(a); a.click(); a.remove();
    };
    const old = charts.find(c => c.canvas && c.canvas.id === "mfc"); if (old) { old.destroy(); charts = charts.filter(c => c !== old); }
    const g = { color: "#1f2a37" }, tk = { color: "#8b9bb0" }, lab = M.map(r => ml(r.month));
    const ds = [["wealth", "Wealth"], ["institutional", "Institutional"], ["cef", "Closed-end"]].map(([k, l], j) => ({ type: "bar", label: l, data: M.map(r => r.rows[k] ? r.rows[k].net : null), backgroundColor: COLORS[j] + "c0", borderWidth: 0, stack: "s", order: 1 }));
    ds.push({ type: "line", label: "Total", data: M.map(r => r.rows.total.net), borderColor: "#e6edf3", borderWidth: 1.5, pointRadius: 1.5, order: 0 });
    charts.push(new Chart(document.getElementById("mfc"), { type: "bar", data: { labels: lab, datasets: ds },
      options: { animation: false, maintainAspectRatio: false, interaction: { mode: "index", intersect: false },
        scales: { x: { stacked: true, grid: g, ticks: Object.assign({ maxTicksLimit: 10, maxRotation: 0 }, tk) }, y: { stacked: true, grid: g, ticks: tk } },
        plugins: { legend: { labels: { color: "#e6edf3", boxWidth: 12 } }, tooltip: { callbacks: { label: it => it.dataset.label + ": " + fs(it.parsed.y) + "M" } } } } }));
  }

  // ---- Bank Underperformance Episodes: KRE vs Russell 2000 (data/kre-iwm.json, built by kre_iwm.py from Yahoo Finance adjusted closes) ----
  async function kreIwm(area) {
    const D = await load("kre-iwm");
    document.title = area.title + " · Research Hub";
    stamp.textContent = "Data last updated " + fmtTime(D.generated.replace(" ", "T") + ":00Z") + " · prices through " + fmtDate(D.asof) + (D.latest_is_intraday ? " (intraday)" : " close");
    const fdt = s => new Date(s + "T00:00:00Z").toLocaleString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });
    const pc = (v, d) => v == null ? "–" : (v < 0 ? "−" : v > 0 ? "+" : "") + Math.abs(v).toFixed(d == null ? 1 : d) + "%";
    const sc = v => v == null ? "" : v < 0 ? " neg" : v > 0 ? " pos" : "";
    const ord = n => { n = Math.round(n); const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
    const EP = D.episodes, A = D.averages, X = D.context, cur = EP.find(e => e.current), hist = EP.filter(e => !e.current);
    const COL = { "Global Financial Crisis": "#9e1b1b", "2023 SVB / regional bank crisis": "#d9534f", "COVID": "#f0883e", "European sovereign debt": "#e3b341",
      "Oct 2025 credit/fraud scare": "#4ea1ff", "2016 energy / Deutsche Bank": "#a371f7", "2024 NYCB": "#3fb950", "Current (in progress)": "#ffffff" };
    const col = e => COL[e.name] || "#8b9bb0";
    const dashed = e => e.type === "Credit scare";
    const src = 'Yahoo Finance adjusted closes (dividend- and split-adjusted): <a href="https://finance.yahoo.com/quote/KRE/history/" target="_blank" rel="noopener noreferrer">KRE</a> and <a href="https://finance.yahoo.com/quote/IWM/history/" target="_blank" rel="noopener noreferrer">IWM</a>';
    const ranked = EP.slice().sort((a, b) => a.rel_dd - b.rel_dd);
    const card = (t, v, d, c) => '<div class="kpi"><div class="t" title="' + esc(t) + '">' + t + '</div><div class="v' + (c || "") + '">' + v + '</div><div class="d">' + d + "</div></div>";
    const rr = X.relative_returns;
    let h = "<h1>Bank Underperformance Episodes: KRE vs Russell 2000</h1>" +
      '<p class="sub">Regional banks (KRE) relative to small caps (IWM): the KRE/IWM ratio, each peak-to-trough episode of relative underperformance since 2006, and where the current one stands. Source: ' + src + ". Episode windows, rebasing, averages and percentiles are calculations (calc).</p>" +
      '<div class="kpis sec">' +
      card("Current episode, relative drawdown (calc)", pc(cur.rel_dd), "since " + fdt(cur.peak) + " relative peak · " + cur.days + " days (T+" + cur.trading_days + ")", " neg") +
      card("KRE/IWM ratio (calc)", X.now.toFixed(3), "10-yr high " + X.high.toFixed(3) + " · low " + X.low.toFixed(3) + " · as of " + fdt(D.asof) + (D.latest_is_intraday ? " (intraday)" : "")) +
      card("Percentile of 10-yr range (calc)", ord(X.pctile_rank), "share of daily ratios in the last 10 years at or below today · " + Math.round(X.range_position) + "% of the way from low to high") +
      card("Current vs episode averages (calc)", pc(cur.rel_dd), "credit scares " + pc(A.credit.rel_dd) + " · all " + pc(A.all.rel_dd) + " · systemic " + pc(A.systemic.rel_dd)) + "</div>";
    h += '<h2>Episode overlay <span class="hint">each episode\'s KRE/IWM ratio rebased to 0% at its relative peak (T+0) · trading days from the peak · dots = trough · hover for every episode at T+n (calc)</span></h2>' +
      '<div class="panel full"><div class="cv" id="kieov" style="height:500px"><canvas id="kie1"></canvas></div><div class="kleg" id="kieleg"></div>' +
      '<div class="pnote">Dotted lines: average relative drawdown at the trough (calc) for the 3 credit scares, all 7 completed episodes and the 4 systemic episodes. Lines run up to 400 trading days from each peak; an episode whose trough is later (GFC, T+' + EP.find(e => e.name === "Global Financial Crisis").trading_days + ") is truncated. The current line (white) extends with each daily close.</div>" +
      '<div class="src">Source: ' + src + ". Rebasing and averages are calculations (calc).</div></div>";
    h += '<h2>KRE/IWM ratio, full history <span class="hint">shaded = relative peak to trough (calc) · ratio of adjusted closes, Jun 2006 to ' + fdt(D.asof) + "</span></h2>" +
      '<div class="panel full"><div class="cv" style="height:340px"><canvas id="kie2"></canvas></div><div class="src">Source: ' + src + ". Episode windows are calculations (calc): peak and trough are the highest and lowest ratio in each window.</div></div>";
    // episode table
    const tr = (e, i) => '<tr class="' + (e.current ? "kcur" : "") + '"><td class="r">' + (i + 1) + '</td><td class="b">' + esc(e.name) + (e.current ? ' <span class="kcb">NOW</span>' : "") + '</td><td>' + esc(e.type) + "</td><td>" + fdt(e.peak) + "</td><td>" +
      (e.current ? fdt(e.end) + ' <span class="hint">as of' + (D.latest_is_intraday ? ", intraday" : "") + "</span>" : fdt(e.end)) + '</td><td class="r">' + e.days.toLocaleString() + '</td><td class="r">' + e.trading_days.toLocaleString() + '</td><td class="r b' + sc(e.rel_dd) + '">' + pc(e.rel_dd) +
      '</td><td class="r' + sc(e.kre_tr) + '">' + pc(e.kre_tr) + '</td><td class="r' + sc(e.iwm_tr) + '">' + pc(e.iwm_tr) + "</td></tr>";
    const ar = (lab, g) => '<tr class="bms"><td></td><td class="b" colspan="2">' + lab + " <span class=\"hint\">n=" + g.n + '</span></td><td></td><td></td><td class="r b">' + g.days.toLocaleString() + '</td><td class="r b">' + g.trading_days.toLocaleString() + '</td><td class="r b' + sc(g.rel_dd) + '">' + pc(g.rel_dd) + '</td><td class="r' + sc(g.kre_tr) + '">' + pc(g.kre_tr) + '</td><td class="r' + sc(g.iwm_tr) + '">' + pc(g.iwm_tr) + "</td></tr>";
    h += '<h2>Episodes ranked by depth <span class="hint">relative drawdown = KRE/IWM ratio at trough ÷ ratio at relative peak − 1 (calc) · current episode highlighted</span></h2><div class="qbar"><div class="gtg"></div><div class="qdl"><button class="btn sm" id="kiecsv">Download CSV</button></div></div>' +
      '<div class="qwrap"><table class="sumtbl kie"><thead><tr><th class="r">Rank</th><th>Episode</th><th>Type</th><th>Relative peak</th><th>Trough</th><th class="r" title="Calendar days, peak to trough (current: peak to latest close)">Days (calc)</th><th class="r" title="Trading sessions, peak to trough">Trading days (calc)</th><th class="r">Relative drawdown (calc)</th><th class="r" title="KRE total return over the same peak-to-trough dates">KRE return (calc)</th><th class="r" title="IWM total return over the same peak-to-trough dates">IWM return (calc)</th></tr></thead><tbody>' +
      ranked.map(tr).join("") + "</tbody><tfoot>" + ar("Average, all completed episodes (calc)", A.all) + ar("Average, systemic: GFC, SVB, COVID, Euro debt (calc)", A.systemic) + ar("Average, credit scares: 2016, 2024 NYCB, Oct 2025 (calc)", A.credit) + "</tfoot></table></div>" +
      '<div class="pnote">Current episode: relative peak ' + fdt(cur.peak) + ", " + pc(cur.rel_dd) + " at the latest " + (D.latest_is_intraday ? "intraday price" : "close") + " (" + fdt(D.asof) + ")" + (cur.deepest_dd != null && cur.deepest !== D.asof ? "; deepest so far " + pc(cur.deepest_dd) + " on " + fdt(cur.deepest) : "") + ". Its peak moves only if the ratio makes a new high. <b>The KRE and IWM return columns cover the relative peak-to-trough dates of each episode, not each ETF's own drawdown.</b> Averages are simple means of the completed episodes (calc). Source: " + src + ".</div>";
    // context panel
    const pos = Math.max(0, Math.min(100, X.range_position));
    h += '<h2>Context <span class="hint">where the ratio and its recent relative returns sit vs the last 10 years · all percentiles are calculations (calc)</span></h2><div class="panels c2">' +
      '<div class="panel"><h4>KRE/IWM ratio vs its 10-year range (calc)</h4><table class="sumtbl"><tbody>' +
      '<tr><td>Now (' + fdt(D.asof) + (D.latest_is_intraday ? ", intraday" : "") + ')</td><td class="r b">' + X.now.toFixed(3) + "</td></tr>" +
      '<tr><td>10-year high (' + fdt(X.high_date) + ')</td><td class="r b">' + X.high.toFixed(3) + "</td></tr>" +
      '<tr><td>10-year low (' + fdt(X.low_date) + ')</td><td class="r b">' + X.low.toFixed(3) + "</td></tr>" +
      '<tr><td>Percentile rank of daily ratios, ' + fdt(X.window_from) + " to now</td><td class=\"r b\">" + ord(X.pctile_rank) + "</td></tr>" +
      '<tr><td>Position in high-low range</td><td class="r b">' + X.range_position.toFixed(0) + "%</td></tr></tbody></table>" +
      '<div class="kbar"><i style="left:' + pos + '%"></i></div><div class="kbarl"><span>10-yr low ' + X.low.toFixed(3) + "</span><span>10-yr high " + X.high.toFixed(3) + "</span></div>" +
      '<div class="src">Source: ' + src + " (calc).</div></div>" +
      '<div class="panel"><h4>KRE relative to IWM, trailing windows (calc)</h4><table class="sumtbl"><thead><tr><th>Window</th><th>From</th><th class="r">Relative return</th><th class="r">Percentile since ' + fdt(X.window_from).replace(/^[A-Za-z]+ \d+, /, "") + "</th></tr></thead><tbody>" +
      rr.map(r => "<tr><td>" + r.window.replace("m", " mo") + " (" + r.sessions + ' sessions)</td><td>' + fdt(r.from) + '</td><td class="r b' + sc(r.rel_return) + '">' + pc(r.rel_return) + '</td><td class="r b">' + ord(r.pctile) + "</td></tr>").join("") + "</tbody></table>" +
      '<div class="pnote">Relative return = change in the KRE/IWM ratio over the window, i.e. (1 + KRE return) ÷ (1 + IWM return) − 1. Percentile = share of overlapping daily windows in the last 10 years with a return at or below today\'s (low = weak). Low percentile means KRE is lagging IWM more than usual.</div>' +
      '<div class="src">Source: ' + src + " (calc).</div></div></div>" +
      '<p class="pnote" style="font-style:normal;margin-top:14px">All prices are Yahoo Finance adjusted closes' + (D.latest_is_intraday ? "; the latest point is an intraday price and will change until the close" : "") + ". Historical episodes use fixed relative peak and trough dates; only the current episode updates daily (weekday data refresh). Nothing is estimated or hand-entered.</p>";
    app.innerHTML = h;

    // overlay chart
    const grid = { color: "#1f2a37" }, tk = { color: "#8b9bb0" }, MAX = D.overlay_max;
    const order = EP.slice().sort((a, b) => (a.current ? 1 : 0) - (b.current ? 1 : 0));
    const ds = order.map(e => ({ label: e.name, data: e.series.map((v, i) => ({ x: i, y: v })), borderColor: col(e), backgroundColor: col(e), borderWidth: e.current ? 4 : 1.8, borderDash: dashed(e) ? [6, 3] : [],
      pointRadius: e.series.map((v, i) => !e.current && i === e.trading_days ? 5 : 0), pointHoverRadius: 4, pointBackgroundColor: col(e), tension: 0, order: e.current ? 0 : 1, _e: e }));
    const lines = [[A.credit.rel_dd, "Credit-scare avg " + pc(A.credit.rel_dd) + " (calc)"], [A.all.rel_dd, "All-episode avg " + pc(A.all.rel_dd) + " (calc)"], [A.systemic.rel_dd, "Systemic avg " + pc(A.systemic.rel_dd) + " (calc)"]];
    const avgPlug = { id: "kieavg",
      beforeDatasetsDraw(c) { const x = c.ctx, a = c.chartArea; x.save(); x.setLineDash([2, 3]); x.strokeStyle = "rgba(139,155,176,.85)"; lines.forEach(l => { const y = c.scales.y.getPixelForValue(l[0]); x.beginPath(); x.moveTo(a.left, y); x.lineTo(a.right, y); x.stroke(); }); x.restore(); },
      afterDatasetsDraw(c) { const x = c.ctx, a = c.chartArea; x.save(); x.font = "11.5px system-ui,sans-serif"; x.textAlign = "right";
        lines.forEach(l => { const y = c.scales.y.getPixelForValue(l[0]), tw = x.measureText(l[1]).width; x.fillStyle = "rgba(22,29,38,.9)"; x.fillRect(a.right - tw - 12, y - 19, tw + 8, 16); x.fillStyle = "#c9d4e2"; x.fillText(l[1], a.right - 8, y - 6); }); x.restore(); } };
    const cross = { id: "kiecross", afterDatasetsDraw(c) { const t = c.tooltip; if (!t || !t.getActiveElements().length) return; const x = t.getActiveElements()[0].element.x, a = c.chartArea, g = c.ctx; g.save(); g.strokeStyle = "rgba(230,237,243,.35)"; g.beginPath(); g.moveTo(x, a.top); g.lineTo(x, a.bottom); g.stroke(); g.restore(); } };
    charts.push(new Chart(document.getElementById("kie1"), { type: "line", data: { datasets: ds }, plugins: [avgPlug, cross],
      options: { animation: false, maintainAspectRatio: false, parsing: false, normalized: true, interaction: { mode: "index", axis: "x", intersect: false },
        plugins: { legend: { display: false },
          tooltip: { itemSort: (a, b) => b.parsed.y - a.parsed.y, callbacks: { title: it => "T+" + it[0].parsed.x + " trading days from relative peak", label: c => { const e = c.dataset._e, atT = c.parsed.x === e.trading_days; return " " + e.short + ": " + pc(c.parsed.y, 1) + (atT ? (e.current ? "  (latest)" : "  (trough)") : ""); } } } },
        scales: { x: { type: "linear", min: 0, max: MAX, grid, title: { display: true, text: "Trading days from relative peak (T+0)", color: "#8b9bb0" }, ticks: Object.assign({ stepSize: 50 }, tk) },
          y: { grid: { color: c => c.tick.value === 0 ? "#8b9bb0" : "#1f2a37" }, title: { display: true, text: "KRE vs IWM relative performance since peak (%)", color: "#8b9bb0" }, ticks: Object.assign({ callback: v => v + "%" }, tk) } } } }));

    const ovc = charts[charts.length - 1];
    document.getElementById("kieleg").innerHTML = ranked.map(e => { const i = ds.findIndex(d => d._e === e); return '<button class="kl" data-i="' + i + '" title="Click to show / hide"><svg width="26" height="8"><line x1="1" y1="4" x2="25" y2="4" stroke="' + col(e) + '" stroke-width="' + (e.current ? 4 : 2.4) + '"' + (dashed(e) ? ' stroke-dasharray="6 3"' : "") + "/></svg><span>" + (e.current ? "<b>Current (peak " + fdt(e.peak) + ")</b>: " + pc(e.rel_dd) + " at T+" + e.trading_days : "<b>" + esc(e.name) + "</b> (" + e.peak.slice(0, 7) + "): trough " + pc(e.rel_dd) + " at T+" + e.trading_days) + "</span></button>"; }).join("");
    document.querySelectorAll("#kieleg .kl").forEach(b => b.onclick = () => { const i = +b.dataset.i; ovc.setDatasetVisibility(i, !ovc.isDatasetVisible(i)); b.classList.toggle("off", !ovc.isDatasetVisible(i)); ovc.update(); });

    // full-history ratio chart with shaded episodes
    const rd = D.ratio.d, rv = D.ratio.v, pts = rd.map((d, i) => ({ x: Date.parse(d + "T00:00:00Z"), y: rv[i] }));
    const shade = { id: "kieshade", beforeDatasetsDraw(c) { const x = c.ctx, a = c.chartArea, sx = c.scales.x; x.save(); x.beginPath(); x.rect(a.left, a.top, a.right - a.left, a.bottom - a.top); x.clip();
      EP.forEach(e => { const l = sx.getPixelForValue(new Date(e.peak + "T00:00:00Z").getTime()), r = Math.max(sx.getPixelForValue(new Date(e.end + "T00:00:00Z").getTime()), l + 2.5);
        x.fillStyle = e.current ? "rgba(255,255,255,.16)" : e.type === "Systemic" ? "rgba(248,81,73,.22)" : "rgba(227,179,65,.24)"; x.fillRect(l, a.top, r - l, a.bottom - a.top); });
      x.restore(); },
      afterDatasetsDraw(c) { const x = c.ctx, a = c.chartArea, sx = c.scales.x; x.save(); x.font = "11.5px system-ui,sans-serif"; x.textAlign = "center"; x.textBaseline = "top";
        EP.slice().sort((p, q) => p.peak < q.peak ? -1 : 1).forEach((e, i) => { const l = sx.getPixelForValue(new Date(e.peak + "T00:00:00Z").getTime()), r = sx.getPixelForValue(new Date(e.end + "T00:00:00Z").getTime()), cx = Math.min((l + r) / 2, a.right - 22);
          x.fillStyle = e.current ? "#ffffff" : "#e6edf3"; x.fillText(e.short, cx, a.top + 4 + (i % 2) * 15); x.fillStyle = "#8b9bb0"; x.fillText(pc(e.rel_dd, 0), cx, a.top + 19 + (i % 2) * 15); }); x.restore(); } };
    charts.push(new Chart(document.getElementById("kie2"), { type: "line", data: { datasets: [{ label: "KRE/IWM ratio", data: pts, borderColor: "#4ea1ff", borderWidth: 1.4, pointRadius: 0, tension: 0 }] }, plugins: [shade],
      options: { animation: false, maintainAspectRatio: false, parsing: false, normalized: true, interaction: { mode: "nearest", axis: "x", intersect: false },
        plugins: { legend: { display: false }, tooltip: { callbacks: { title: it => fdt(rd[it[0].dataIndex]), label: c => " KRE/IWM: " + c.parsed.y.toFixed(3) } } },
        scales: { x: { type: "time", time: { unit: "year" }, grid, ticks: Object.assign({ maxRotation: 0, autoSkip: true }, tk) }, y: { suggestedMax: 0.6, grid, title: { display: true, text: "KRE / IWM (adjusted closes)", color: "#8b9bb0" }, ticks: tk } } } }));

    document.getElementById("kiecsv").onclick = () => {
      const rows = [["rank", "episode", "type", "relative_peak", "trough_or_latest", "calendar_days", "trading_days", "relative_drawdown_pct", "kre_return_pct", "iwm_return_pct"]].concat(ranked.map((e, i) => [i + 1, e.name, e.type, e.peak, e.end, e.days, e.trading_days, e.rel_dd, e.kre_tr, e.iwm_tr]));
      rows.push([], ["Average, all completed (calc)", "", "", "", "", A.all.days, A.all.trading_days, A.all.rel_dd, A.all.kre_tr, A.all.iwm_tr], ["Average, systemic (calc)", "", "", "", "", A.systemic.days, A.systemic.trading_days, A.systemic.rel_dd, A.systemic.kre_tr, A.systemic.iwm_tr], ["Average, credit scares (calc)", "", "", "", "", A.credit.days, A.credit.trading_days, A.credit.rel_dd, A.credit.kre_tr, A.credit.iwm_tr], [], ["Source: Yahoo Finance adjusted closes; KRE and IWM columns cover each episode's relative peak-to-trough dates, not each ETF's own drawdown; prices through " + D.asof + (D.latest_is_intraday ? " (intraday)" : "")]);
      const blob = new Blob([rows.map(r => r.map(v => '"' + String(v).replace(/"/g, '""') + '"').join(",")).join("\n")], { type: "text/csv" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "kre-iwm-episodes.csv"; document.body.appendChild(a); a.click(); a.remove();
    };
  }

  // ---- Bank M&A (data/bank-ma.json, built by companies/nowcast/bank_ma.py from curated companies/bank_ma/deals_2024.json) ----
  async function bankMA(area) {
    const D = await load("bank-ma");
    document.title = area.title + " · Research Hub";
    stamp.textContent = (D.generated ? "Data last updated " + fmtTime(D.generated.replace(" ", "T") + ":00Z") : "") + (D.last_scanned ? " · EDGAR deal scan " + fmtTime(D.last_scanned.replace(" ", "T") + ":00Z") : "");
    const C = D.columns, ALL = D.deals;
    const st = localStorage.getItem("bma-st") || "all", yr = localStorage.getItem("bma-yr") || "all";
    let sk = localStorage.getItem("bma-sk") || "announced", sd = +(localStorage.getItem("bma-sd") || 1);
    const years = [...new Set(ALL.map(d => d.announced.slice(0, 4)))].sort();
    const rows = ALL.filter(d => (st === "all" || d.status === st) && (yr === "all" || (yr === "2025+" ? d.announced >= "2025" : d.announced.slice(0, 4) === yr)));
    const fv = (d, k) => { const x = d.f[k]; return x ? x.v : null; };
    const val = (d, k) => k === "announced" ? d.announced : k === "status" ? d.status : k === "close" ? (d.close_date || "~" + (fv(d, "expected_close") || "")) :
      k === "acquirer" ? d.acquirer : k === "target" ? d.target : k === "tgt_state" ? fv(d, "tgt_state") : fv(d, k);
    rows.sort((a, b) => { const x = val(a, sk), y = val(b, sk); if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1;
      return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y))) * sd; });
    const F = (v, f) => { if (v == null || v === "") return "–"; if (typeof v !== "number") return esc(v);
      if (f === "m") return "$" + v.toLocaleString("en-US", { maximumFractionDigits: 1 }); if (f === "usd") return "$" + v.toFixed(2);
      if (f === "pct1") return v.toFixed(1) + "%"; if (f === "pct2") return v.toFixed(2) + "%"; if (f === "pct0") return v.toFixed(0) + "%";
      if (f === "x2") return v.toFixed(2) + "x"; if (f === "x1") return v.toFixed(1) + "x"; if (f === "b") return "$" + v.toFixed(v < 10 ? 2 : 1) + "B";
      if (f === "n1") return v.toFixed(1); return String(v); };
    const med = xs => { if (!xs.length) return null; const s = xs.slice().sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
    const avg = xs => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
    const nums = k => rows.map(d => fv(d, k)).filter(v => typeof v === "number");
    const fdt = s => s ? new Date(s + "T00:00:00Z").toLocaleString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" }) : "";
    const tip = (d, k) => { const x = d.f[k]; return x ? (x.note ? x.note + " — " : "") + "Source: " + (x.q || "") : ""; };
    const cnt = s => ALL.filter(d => d.status === s).length;
    const segS = '<div class="seg">' + [["all", "All " + ALL.length], ["pending", "Pending " + cnt("pending")], ["closed", "Closed " + cnt("closed")], ["terminated", "Terminated " + cnt("terminated")]].map(([k, l]) => '<button data-bst="' + k + '" class="' + (st === k ? "on" : "") + '">' + l + "</button>").join("") + "</div>";
    const segY = '<div class="seg">' + [["all", "All years"]].concat(years.map(y => [y, y]), years.filter(y => y >= "2025").length > 1 ? [["2025+", "2025–" + years[years.length - 1].slice(2)]] : []).map(([k, l]) => '<button data-byr="' + k + '" class="' + (yr === k ? "on" : "") + '">' + l + "</button>").join("") + "</div>";
    const th = (k, l, cl) => '<th class="' + (cl || "") + ' srt" data-sk="' + k + '" title="Sort">' + esc(l) + (sk === k ? (sd > 0 ? " ▲" : " ▼") : "") + "</th>";
    const head = "<tr>" + th("announced", "Announced", "sl") + th("status", "Status") + th("close", "Closed / expected") + th("acquirer", "Acquirer") + th("target", "Target") + th("tgt_state", "St.") +
      C.map(c => th(c.key, c.label, c.fmt === "txt" ? "" : "r")).join("") + "<th>Sources</th></tr>";
    const stb = s => '<span class="bst ' + s + '">' + s.toUpperCase() + "</span>";
    const body = rows.map(d => {
      const src = Object.entries(d.sources).map(([l, u]) => '<a href="' + esc(u) + '" target="_blank" rel="noopener noreferrer" title="' + esc(l) + '">' + (/press/i.test(l) ? "PR" : /transcript/i.test(l) ? "Call" : "Deck") + " " + EXT + "</a>").join(" ") +
        (d.close_src ? ' <a href="' + esc(d.close_src) + '" target="_blank" rel="noopener noreferrer" title="Completion 8-K">Close ' + EXT + "</a>" : "");
      return '<tr class="bmr" data-id="' + esc(d.id) + '"><td class="sl b"><span class="tw">▸</span> ' + fdt(d.announced) + (d.deal_type !== "Acquisition" ? '<span class="tag">' + esc(d.deal_type.toUpperCase()) + "</span>" : "") + (d.auto ? '<span class="tag auto" title="' + esc("Auto-added by the weekly EDGAR scan on " + (d.auto_added || "") + ": fields regex-parsed from the announcement with verbatim snippets; pending manual review") + '">AUTO</span>' : "") + "</td><td>" + stb(d.status) + "</td>" +
        "<td" + (d.close_date ? ' title="' + esc(d.close_q || "") + '">' + fdt(d.close_date) :  ' class="na" title="' + esc(d.exp_update ? "Latest filing (" + d.exp_update.filed + "): " + d.exp_update.q : "Expected at announcement") + '">exp. ' + esc(fv(d, "expected_close") || "–") + (d.exp_update ? "<sup>†</sup>" : "")) + "</td>" +
        '<td class="b">' + esc(d.acquirer) + ' <span class="sid">' + esc(d.acq_ticker) + "</span></td><td class=\"b\">" + esc(d.target) + ' <span class="sid">' + esc(d.tgt_ticker) + '</span></td><td title="' + esc(tip(d, "tgt_state")) + '">' + esc(fv(d, "tgt_state") || "–") + "</td>" +
        C.map(c => { const v = fv(d, c.key); return '<td class="' + (c.fmt === "txt" ? "" : "r") + (v == null ? " na" : "") + '"' + (v == null ? ' title="Not disclosed in announcement documents"' : ' title="' + esc(tip(d, c.key)) + '"') + ">" + F(v, c.fmt) + (d.f[c.key] && d.f[c.key].note ? "<sup>*</sup>" : "") + "</td>"; }).join("") +
        '<td class="srcs">' + src + "</td></tr>" +
        '<tr class="bmd" data-for="' + esc(d.id) + '" hidden><td colspan="' + (7 + C.length) + '"><div class="bmdet">' + detail(d) + "</div></td></tr>";
    }).join("");
    function detail(d) {
      const lab = Object.fromEntries(C.map(c => [c.key, c.label])); Object.assign(lab, { tgt_state: "Target state", expected_close: "Expected close (at announcement)", eps_note: "EPS impact" });
      const fm = Object.fromEntries(C.map(c => [c.key, c.fmt]));
      return '<table class="sumtbl"><thead><tr><th>Field</th><th class="r">Value</th><th>Note</th><th>Verbatim source text</th><th>Doc</th></tr></thead><tbody>' +
        Object.entries(d.f).map(([k, x]) => "<tr><td>" + esc(lab[k] || k) + '</td><td class="r b">' + F(x.v, fm[k]) + "</td><td>" + esc(x.note || "") + '</td><td class="qq">' + esc(x.q || "") + '</td><td><a href="' + esc(x.src) + '" target="_blank" rel="noopener noreferrer">' + (Object.entries(d.sources).find(([l, u]) => u === x.src) || ["source"])[0].replace(/ \(.*/, "") + " " + EXT + "</a></td></tr>").join("") +
        (d.close_src ? "<tr><td>Status / close date</td><td class=\"r b\">" + esc(d.status) + " " + fdt(d.close_date) + '</td><td>Auto-checked from 8-K filed ' + esc(d.close_filed || "") + '</td><td class="qq">' + esc(d.close_q || "") + '</td><td><a href="' + esc(d.close_src) + '" target="_blank" rel="noopener noreferrer">8-K ' + EXT + "</a></td></tr>" : "") +
        (d.exp_update ? "<tr><td>Expected close (latest filing)</td><td></td><td>Auto-checked from 8-K filed " + esc(d.exp_update.filed) + '</td><td class="qq">' + esc(d.exp_update.q) + '</td><td><a href="' + esc(d.exp_update.src) + '" target="_blank" rel="noopener noreferrer">8-K ' + EXT + "</a></td></tr>" : "") +
        "</tbody></table>";
    }
    // ---- Acquirer total return minus KRE total return after announcement (data: deal.rel, D.rel_meta; built by companies/nowcast/bank_ma_rel.py) ----
    const WK = [["t1", "t+1", "Announcement day (t+1)"], ["t10", "t+10", "Two weeks (t+10 trading days)"], ["t63", "t+63", "90 days (t+63 trading days, ≈ 90 calendar days)"]];
    const rW = (d, k) => (d.rel && d.rel.windows && d.rel.windows[k]) || {};
    const rv = (d, k) => { const w = rW(d, k); return typeof w.rel === "number" ? w.rel : null; };
    // acquirer-minus-KRE measured from the t+1 close (what is left after the first reaction), derived from the stored returns
    const rpost = (d, k) => { const a = rW(d, "t1"), b = rW(d, k); return typeof a.rel === "number" && typeof b.rel === "number" ? 100 * ((1 + b.acq / 100) / (1 + a.acq / 100) - (1 + b.kre / 100) / (1 + a.kre / 100)) : null; };
    const pp = (v, dp) => v == null ? "–" : (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(dp == null ? 2 : dp) + " pp";
    const rst = xs => { const n = xs.length; return n ? { n, mean: avg(xs), median: med(xs), under: xs.filter(x => x < 0).length, pct: 100 * xs.filter(x => x < 0).length / n } : { n: 0 }; };
    const RS = {}; WK.forEach(([k]) => { RS[k] = rst(rows.map(d => rv(d, k)).filter(v => v != null)); });
    const RP = { t10: rst(rows.map(d => rpost(d, "t10")).filter(v => v != null)), t63: rst(rows.map(d => rpost(d, "t63")).filter(v => v != null)) };
    function relNote() {
      const a = RS.t1, b = RS.t10, c = RS.t63, p = RP.t10, q = RP.t63;
      if (!a.n) return "";
      const f = (s, lab) => s.n ? lab + " " + Math.round(s.pct) + "% of deals (median " + pp(s.median, 1) + ", average " + pp(s.mean, 1) + ", n=" + s.n + ")" : "";
      const lean = s => !s.n ? "" : s.pct >= 65 ? "lagged in most deals" : s.pct <= 35 ? "beat KRE in most deals" : "was split roughly evenly (lagged in some, led in others)";
      return "<b>Sell on announcement?</b> Using only the figures above: measured from the pre-announcement close, the acquirer lagged KRE in " + Math.round(a.pct) + "% of deals on announcement day (median " + pp(a.median, 1) + ", n=" + a.n + ")" +
        (b.n ? ", " + Math.round(b.pct) + "% at t+10 (median " + pp(b.median, 1) + ", n=" + b.n + ")" : "") + (c.n ? " and " + Math.round(c.pct) + "% at t+63 (median " + pp(c.median, 1) + ", n=" + c.n + ")" : "") + ". " +
        (p.n ? "What selling after the announcement would actually avoid is what happens after the t+1 close: relative to KRE the acquirer " + lean(p) + " over the next 9 sessions (lagged in " + Math.round(p.pct) + "%, median " + pp(p.median, 1) + ", n=" + p.n + ")" +
          (q.n ? " and " + lean(q) + " through t+63 (lagged in " + Math.round(q.pct) + "%, median " + pp(q.median, 1) + ", n=" + q.n + ")" : "") + ". " : "") +
        (a.pct >= 65 && p.n ? (p.pct >= 65 || (q.n && q.pct >= 65) ? "The lag kept building after the first reaction in most deals, so on these deals selling at the announcement-day close would have avoided more underperformance. " : "The consistent underperformance sits in the announcement-day move itself, which a sale after the announcement does not capture; after the t+1 close the pattern is weaker. ") : "No one-sided pattern: ") +
        "Caveats: small sample of deals that cluster in time, relative to KRE only (not beta-adjusted), medians and averages differ because of a few large moves, and this describes past deals, not a trading rule.";
    }
    function relCell(d, k) {
      const w = rW(d, k);
      if (typeof w.rel !== "number") return '<td class="r na" title="' + esc(w.why || (d.rel && d.rel.why) || "no data") + '">–</td>';
      return '<td class="r b ' + (w.rel < 0 ? "neg" : "pos") + '" title="' + esc("Acquirer " + pp(w.acq) .replace(" pp", "%") + " − KRE " + pp(w.kre).replace(" pp", "%") + " (total return, calc) · " + fdt(d.rel.base_date) + " close → " + fdt(w.end) + " close") + '">' + pp(w.rel) + "</td>";
    }
    function relDetail(d) {
      const x = d.rel || {}, tm = x.timing || {};
      const lnk = (u, t) => u ? '<a href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' + t + " " + EXT + "</a>" : "";
      const ws = WK.map(([k, s, lab]) => { const w = rW(d, k); return "<tr><td>" + esc(lab) + "</td><td>" + (w.end ? fdt(w.end) : "–") + '</td><td class="r">' + (typeof w.acq === "number" ? pp(w.acq).replace(" pp", "%") : "–") + '</td><td class="r">' + (typeof w.kre === "number" ? pp(w.kre).replace(" pp", "%") : "–") + '</td><td class="r b ' + (typeof w.rel === "number" ? (w.rel < 0 ? "neg" : "pos") : "na") + '">' + pp(w.rel) + "</td><td>" + esc(w.why || "") + "</td></tr>"; }).join("");
      return '<table class="sumtbl"><thead><tr><th>Window (from ' + (x.base_date ? fdt(x.base_date) : "base") + ' close)</th><th>Window end</th><th class="r">Acquirer TR (calc)</th><th class="r">KRE TR (calc)</th><th class="r">Acquirer − KRE (calc)</th><th>Blank reason</th></tr></thead><tbody>' + ws + "</tbody></table>" +
        '<div class="pnote" style="font-style:normal">Release time: ' + esc(tm.release_et || "not determined") + " ET · " + esc(tm.basis || "") + " → " + esc(x.rule || "") + " · reaction session " + (x.reaction_date ? fdt(x.reaction_date) : "–") + " · " + (x.ticker ? "price ticker " + esc(x.ticker) : "") + (x.note ? " · " + esc(x.note) : "") + " · " +
        lnk(tm.src, "Announcement filing") + " " + lnk(x.ticker_src, "Acquirer prices (Yahoo)") + " " + lnk(x.kre_src, "KRE prices (Yahoo)") + "</div>";
    }
    function relSection() {
      if (!D.rel_meta) return "";
      const sty = v => v == null ? "" : v < 0 ? " neg" : " pos";
      const card = (t, s) => '<div class="kpi"><div class="t">' + t + '</div><div class="v' + sty(s.median) + '">' + (s.n ? pp(s.median, 1) : "–") + '</div><div class="d">median · avg ' + (s.n ? pp(s.mean, 1) : "–") + " · " + (s.n ? Math.round(s.pct) + "% lagged KRE" : "") + " · n=" + s.n + "</div></div>";
      const cards = '<div class="kpis sec">' + WK.map(([k, s]) => card("Acquirer − KRE, " + s + " (calc)", RS[k])).join("") + card("After the t+1 close → t+10 (calc)", RP.t10) + card("After the t+1 close → t+63 (calc)", RP.t63) + "</div>";
      const th = '<tr><th class="sl">Announced</th><th>Acquirer</th><th>Target</th><th>Released (ET) → reaction session</th><th>Base close (t0)</th>' + WK.map(([k, s]) => '<th class="r" title="Acquirer total return minus KRE total return, percentage points, from the base close">' + s + ' vs KRE (calc)</th>').join("") + "<th>Prices</th></tr>";
      const rb = rows.map(d => { const x = d.rel || {}, tm = x.timing || {};
        return '<tr class="rlr" data-id="' + esc(d.id) + '"><td class="sl b"><span class="tw">▸</span> ' + fdt(d.announced) + '</td><td class="b wr">' + esc(d.acquirer) + ' <span class="sid">' + esc(d.acq_ticker) + '</span></td><td class="wr">' + esc(d.target) + "</td>" +
          "<td" + (tm.release_et ? ' title="' + esc((tm.basis || "") + " · " + (x.rule || "")) + '">' + esc(tm.release_et.slice(5)) + " → " + (x.reaction_date ? fdt(x.reaction_date) : "–") : ' class="na">–') + "</td><td" + (x.base_date ? ">" + fdt(x.base_date) : ' class="na">–') + "</td>" +
          WK.map(([k]) => relCell(d, k)).join("") + '<td class="srcs">' + (x.ticker_src ? '<a href="' + esc(x.ticker_src) + '" target="_blank" rel="noopener noreferrer">' + esc(x.ticker) + " " + EXT + "</a>" : "") + "</td></tr>" +
          '<tr class="rld" data-for="' + esc(d.id) + '" hidden><td colspan="9"><div class="bmdet">' + relDetail(d) + "</div></td></tr>"; }).join("");
      const sr = (lab, fn, fmt) => '<tr class="bms"><td class="sl b">' + lab + '</td><td></td><td></td><td></td><td></td>' + WK.map(([k]) => { const s = RS[k], v = s.n ? fn(s) : null; return '<td class="r b' + (v == null ? " na" : "") + '">' + (v == null ? "–" : fmt(v)) + "</td>"; }).join("") + "<td></td></tr>";
      const foot = rows.length ? sr("Average", s => s.mean, v => pp(v)) + sr("Median", s => s.median, v => pp(v)) + sr("% underperformed KRE", s => s.pct, v => v.toFixed(0) + "%") + sr("n (windows elapsed, data available)", s => s.n, v => String(v)) : "";
      return '<h2 id="bma-rel">Acquirer vs KRE after announcement <span class="hint">acquirer total return minus KRE total return, percentage points · all computed figures (calc)</span></h2>' +
        '<p class="sub">Does the acquirer lag regional banks (KRE) once a deal is announced? Each window is measured from the last close before the market could react (pre-open release → prior day\'s close; after-close release → that day\'s close). t+1 = reaction-day close; t+10 and t+63 = the 10th and 63rd trading session after the base (63 trading days ≈ 90 calendar days). Blank = window not yet elapsed or price data missing. Filters above apply.</p>' +
        cards +
        '<div class="panels c2"><div class="panel"><h4>Average and median, acquirer minus KRE (pp)</h4><div class="cv"><canvas id="relb"></canvas></div></div><div class="panel"><h4>Each deal (pp vs KRE); diamonds = median</h4><div class="cv"><canvas id="rels"></canvas></div></div></div>' +
        '<div class="pnote" style="font-style:normal;font-size:12.5px;color:var(--txt);line-height:1.5;margin:10px 0 14px">' + relNote() + "</div>" +
        '<div class="qbar"><div class="gtg"></div><div class="qdl"><button class="btn sm" id="relcsv">Download CSV</button></div></div>' +
        '<div class="qwrap"><table class="sumtbl qtbl bmtbl bmrel"><thead>' + th + "</thead><tbody>" + (rb || '<tr><td class="sl na" colspan="9">No deals match these filters.</td></tr>') + "</tbody><tfoot>" + foot + "</tfoot></table></div>" +
        '<div class="pnote">Click a row for the window ends, each leg\'s total return, the announcement timestamp and its filing. Hover a value for the acquirer and KRE returns. Prices: <a href="' + esc("https://finance.yahoo.com/quote/KRE/history/") + '" target="_blank" rel="noopener noreferrer">Yahoo Finance</a> daily closes adjusted for dividends and splits (acquirer ticker vs KRE); announcement times from EDGAR. ' + D.rel_meta.rules.map(esc).join(" ") + "</div>";
    }
    function relCharts() {
      destroy(); if (!D.rel_meta || !document.getElementById("relb") || !window.Chart) return;
      const lab = WK.map(w => w[1]), grid = { color: "#1f2a37" }, tk = { color: "#8b9bb0" };
      charts.push(new Chart(document.getElementById("relb"), { type: "bar", data: { labels: lab, datasets: [
        { label: "Average", data: WK.map(([k]) => RS[k].n ? +RS[k].mean.toFixed(2) : null), backgroundColor: "rgba(78,161,255,.8)" },
        { label: "Median", data: WK.map(([k]) => RS[k].n ? +RS[k].median.toFixed(2) : null), backgroundColor: "rgba(163,113,247,.8)" }] },
        options: { animation: false, maintainAspectRatio: false, plugins: { legend: { labels: { color: "#e6edf3", boxWidth: 12 } }, tooltip: { callbacks: { label: c => c.dataset.label + ": " + pp(c.parsed.y) + " (n=" + RS[WK[c.dataIndex][0]].n + ")" } } },
          scales: { x: { grid, ticks: tk }, y: { grid: { color: c => c.tick.value === 0 ? "#8b9bb0" : "#1f2a37" }, ticks: Object.assign({ callback: v => v + " pp" }, tk) } } } }));
      const jit = id => { let h = 0; for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) % 997; return (h / 997 - 0.5) * 0.5; };
      const pts = []; rows.forEach(d => WK.forEach(([k], i) => { const v = rv(d, k); if (v != null) pts.push({ x: i + 1 + jit(d.id + k), y: +v.toFixed(2), n: d.acq_ticker + " / " + d.tgt_ticker, ann: d.announced }); }));
      charts.push(new Chart(document.getElementById("rels"), { type: "scatter", data: { datasets: [
        { label: "Deal", data: pts, pointRadius: 3.5, backgroundColor: pts.map(p => p.y < 0 ? "rgba(248,81,73,.8)" : "rgba(63,185,80,.8)") },
        { label: "Median", data: WK.map(([k], i) => RS[k].n ? { x: i + 1, y: +RS[k].median.toFixed(2) } : null).filter(Boolean), pointStyle: "rectRot", pointRadius: 8, backgroundColor: "#e6edf3", borderColor: "#0f1419", borderWidth: 1.5 }] },
        options: { animation: false, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => c.raw.n ? c.raw.n + " (" + c.raw.ann + "): " + pp(c.raw.y) : "Median: " + pp(c.raw.y) } } },
          scales: { x: { min: 0.5, max: 3.5, grid: { display: false }, ticks: Object.assign({ stepSize: 1, callback: v => lab[v - 1] || "" }, tk) }, y: { grid: { color: c => c.tick.value === 0 ? "#8b9bb0" : "#1f2a37" }, ticks: Object.assign({ callback: v => v + " pp" }, tk) } } } }));
    }
    function allDeals() {
      const R = D.all_deals || []; if (!R.length) return "";
      const az = localStorage.getItem("bma-az") || "all";
      const vv = r => r.f.deal_value_m ? r.f.deal_value_m.v : null;
      const RS = R.filter(r => az === "all" || (az === "small" ? (vv(r) == null || vv(r) < 500) : vv(r) != null && vv(r) >= 500));
      const t2 = (r, k) => { const x = r.f[k]; return x ? (x.note ? x.note + " — " : "") + "Source: " + (x.q || "") : "Not stated in the announcement"; };
      const cell = (r, k, f) => { const x = r.f[k]; return '<td class="' + (f === "txt" ? "" : "r") + (x ? "" : " na") + '" title="' + esc(t2(r, k)) + '">' + F(x ? x.v : null, f) + "</td>"; };
      const segA = '<div class="seg">' + [["all", "All " + R.length], ["big", "$500M+ " + R.filter(r => vv(r) != null && vv(r) >= 500).length], ["small", "Under $500M / not stated " + R.filter(r => vv(r) == null || vv(r) < 500).length]].map(([k, l]) => '<button data-baz="' + k + '" class="' + (az === k ? "on" : "") + '">' + l + "</button>").join("") + "</div>";
      const body2 = RS.map(r => "<tr><td class=\"sl b\">" + fdt(r.announced) + (r.auto && !r.in_main ? '<span class="tag scan" title="Found and parsed by the weekly EDGAR scan">SCAN</span>' : "") + (r.in_main && r.auto ? '<span class="tag auto" title="Auto-added to the main table, pending review">AUTO</span>' : "") + "</td><td>" + stb(r.status) + "</td>" +
        "<td" + (r.close_date ? ' title="' + esc(r.close_q || "") + '">' + fdt(r.close_date) : ' class="na">–') + "</td>" +
        '<td class="b" title="' + esc(r.parties_q || "") + '">' + esc(r.acquirer) + (r.acq_ticker ? ' <span class="sid">' + esc(r.acq_ticker) + "</span>" : "") + '</td><td class="b" title="' + esc(r.parties_q || "") + '">' + esc(r.target) + (r.tgt_ticker && r.tgt_ticker !== "private" ? ' <span class="sid">' + esc(r.tgt_ticker) + "</span>" : "") + "</td>" +
        cell(r, "tgt_state", "txt") + cell(r, "deal_value_m", "m") + cell(r, "price_per_share", "usd") + cell(r, "consideration", "txt") + cell(r, "p_tbv", "x2") + cell(r, "tgt_assets_b", "b") + cell(r, "expected_close", "txt") +
        "<td>" + (r.in_main ? "Yes" : "") + '</td><td class="srcs">' + (r.src ? '<a href="' + esc(r.src) + '" target="_blank" rel="noopener noreferrer">Filing ' + EXT + "</a>" : "") + (r.close_src ? ' <a href="' + esc(r.close_src) + '" target="_blank" rel="noopener noreferrer">Close ' + EXT + "</a>" : "") + "</td></tr>").join("");
      return '<h2 id="bma-all">All announced bank deals (any size)</h2><p class="sub">' + esc(D.all_scope || "") + '.</p>' +
        '<div class="qbar"><div class="gtg"><span class="glab">Deal value</span>' + segA + '</div><div class="qdl"><button class="btn sm" id="bmaallcsv">Download CSV</button>' + (INLINE ? "" : '<a class="btn sm" href="data/bank-ma.xlsx" download>Download Excel</a>') + "</div></div>" +
        '<div class="qwrap"><table class="sumtbl qtbl bmtbl bmall"><thead><tr><th class="sl">Announced</th><th>Status</th><th>Closed</th><th>Acquirer</th><th>Target</th><th>St.</th><th class="r">Deal value ($M)</th><th class="r">Price / share</th><th>Consideration</th><th class="r">P/TBV</th><th class="r">Target assets</th><th>Exp. close</th><th>In $500M+ table</th><th>Source</th></tr></thead><tbody>' +
        (body2 || '<tr><td class="sl na" colspan="14">No deals match.</td></tr>') + "</tbody></table></div>" +
        '<div class="pnote">Values are as stated in the announcement filing (hover for the verbatim source text); blank = not stated. SCAN = row found and parsed by the weekly EDGAR scan (regex-parsed, not hand-checked); rows without a badge were hand-checked (curated table or the 2026 YTD backfill). Deals where neither party files with the SEC are not captured.</div>';
    }
    const srow = (lab, fn) => '<tr class="bms"><td class="sl b">' + lab + '</td><td></td><td></td><td></td><td></td><td></td>' + C.map(c => { if (!c.stat) return "<td></td>"; const xs = nums(c.key), v = fn(xs);
      return '<td class="r b' + (v == null ? " na" : "") + '" title="n = ' + xs.length + ' disclosed">' + F(v, c.fmt) + "</td>"; }).join("") + "<td></td></tr>";
    const nrow = '<tr class="bms"><td class="sl hint">n disclosed</td><td></td><td></td><td></td><td></td><td></td>' + C.map(c => '<td class="r hint">' + (c.stat ? nums(c.key).length : "") + "</td>").join("") + "<td></td></tr>";
    const foot = rows.length ? srow("Median", med) + srow("Average", avg) + nrow : "";
    const card = (t, k, f) => { const xs = nums(k); return '<div class="kpi"><div class="t">' + t + '</div><div class="v">' + F(med(xs), f) + '</div><div class="d">median · avg ' + F(avg(xs), f) + " · n=" + xs.length + "</div></div>"; };
    const tot = nums("deal_value_m").reduce((a, b) => a + b, 0);
    app.innerHTML = "<h1>" + esc(area.title) + '</h1><p class="sub">' + esc(D.scope) + ". Metrics as announced; blank = not disclosed.</p>" +
      '<div class="kpis sec"><div class="kpi"><div class="t">Deals in view</div><div class="v">' + rows.length + '</div><div class="d">' + ["pending", "closed", "terminated"].map(s => rows.filter(d => d.status === s).length + " " + s).join(" · ") + "</div></div>" +
      '<div class="kpi"><div class="t">Aggregate deal value</div><div class="v">$' + (tot / 1000).toFixed(1) + 'B</div><div class="d">as announced</div></div>' +
      card("P/TBV", "p_tbv", "x2") + card("P/forward EPS", "p_fwd_eps", "x1") + card("EPS accretion (fully phased)", "eps_accr", "pct1") + card("TBV dilution at close", "tbv_dil", "pct1") + card("TBV earnback (yrs)", "earnback", "n1") + card("Core deposit premium", "cdp", "pct1") + "</div>" +
      '<div class="qbar"><div class="gtg"><span class="glab">Status</span>' + segS + '<span class="glab">Announced</span>' + segY + '</div><div class="qdl"><button class="btn sm" id="bmacsv">Download CSV</button>' + (INLINE ? "" : '<a class="btn sm" href="data/bank-ma.xlsx" download>Download Excel</a>') + "</div></div>" +
      '<div class="qwrap"><table class="sumtbl qtbl bmtbl"><thead>' + head + "</thead><tbody>" + (body || '<tr><td class="sl na" colspan="' + (7 + C.length) + '">No deals match these filters.</td></tr>') + "</tbody><tfoot>" + foot + "</tfoot></table></div>" +
      '<div class="pnote">Click a row for every field with its verbatim source text and document link; hover any value for its source snippet. * = see note in row detail. Median/average rows recompute for the filtered set. <a href="javascript:void 0" id="relgo" class="hint" style="color:var(--acc)">Acquirer performance vs KRE after announcement ↓</a></div>' +
      relSection() +
      allDeals() +
      "<h2>Notes</h2>" + D.notes.map(x => '<div class="pnote">' + esc(x) + "</div>").join("") +
      "<h2>Exclusions &amp; coverage</h2>" + D.exclusions.map(x => '<div class="pnote">' + esc(x) + "</div>").join("") +
      (D.warnings && D.warnings.length ? '<div class="pnote">Last refresh warnings: ' + esc(D.warnings.join("; ")) + "</div>" : "") +
      ((D.candidates || []).length ? "<h2>Review candidates (weekly scan, not published)</h2>" + '<div class="pnote">Bank/thrift 8-K / Form 425 filings with merger-agreement language that the weekly EDGAR scan could not parse into an acquirer, target and terms. They are NOT in either table; add them by hand after review.</div>' +
        D.candidates.map(c => c.error ? '<div class="pnote">' + esc(c.error) + "</div>" : '<div class="pnote">' + esc(c.filed) + " · " + esc(c.filer || c.company || "") + (c.form ? " · " + esc(c.form) : "") + (c.value_m != null ? " · $" + c.value_m.toLocaleString("en-US") + "M" : "") + ' · <a href="' + esc(c.url) + '" target="_blank" rel="noopener noreferrer">Filing ' + EXT + "</a>" + (c.lead || c.q ? ' <span class="hint">' + esc((c.lead || c.q).slice(0, 260)) + "</span>" : "") + "</div>").join("") : "");
    relCharts();
    const rg = document.getElementById("relgo"); if (rg) rg.onclick = () => { const h = document.getElementById("bma-rel"); if (h) h.scrollIntoView(); };
    app.querySelectorAll("table.bmrel tr.rlr").forEach(r => r.onclick = e => { if (e.target.closest("a")) return; const dr = app.querySelector('table.bmrel tr.rld[data-for="' + r.dataset.id + '"]'); dr.hidden = !dr.hidden; r.classList.toggle("open", !dr.hidden); });
    const rc = document.getElementById("relcsv");
    if (rc) rc.onclick = () => {
      const q = v => { v = v == null ? "" : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
      const hdr = ["Announced", "Acquirer", "Price ticker", "Target", "Release time (ET)", "Timing basis", "Reaction session", "Base close date (t0)", "Rule applied"];
      WK.forEach(([k, s]) => hdr.push(s + " end", s + " acquirer TR % (calc)", s + " KRE TR % (calc)", s + " acquirer minus KRE pp (calc)"));
      hdr.push("From t+1 close to t+10, acquirer minus KRE pp (calc)", "From t+1 close to t+63, acquirer minus KRE pp (calc)", "Blank reason / note", "Timing source", "Price source");
      const rd = v => v == null ? "" : +v.toFixed(3);
      const L = rows.map(d => { const x = d.rel || {}, tm = x.timing || {}, r = [d.announced, d.acquirer, x.ticker || d.acq_ticker, d.target, tm.release_et, tm.basis, x.reaction_date, x.base_date, x.rule], why = x.why ? [x.why] : [];
        WK.forEach(([k]) => { const w = rW(d, k); r.push(w.end, w.acq, w.kre, w.rel); if (w.why) why.push(k + ": " + w.why); });
        r.push(rd(rpost(d, "t10")), rd(rpost(d, "t63")), why.concat(x.note ? [x.note] : []).join("; "), tm.src, x.ticker_src); return r; });
      const sm = [["Average"], ["Median"], ["% underperformed KRE"], ["n"]].map((r, i) => { const o = r.concat(Array(8).fill("")); WK.forEach(([k]) => { const s = RS[k]; o.push("", "", "", s.n ? (i === 0 ? +s.mean.toFixed(3) : i === 1 ? +s.median.toFixed(3) : i === 2 ? +s.pct.toFixed(1) : s.n) : ""); }); return o; });
      const blob = new Blob([[hdr].concat(L, sm).map(r => r.map(q).join(",")).concat(["", q("Source: " + D.rel_meta.source)], D.rel_meta.rules.map(q)).join("\r\n")], { type: "text/csv" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "bank-ma-acquirer-vs-kre.csv"; document.body.appendChild(a); a.click(); a.remove();
    };
    app.querySelectorAll("[data-bst]").forEach(b => b.onclick = () => { localStorage.setItem("bma-st", b.dataset.bst); bankMA(area); });
    app.querySelectorAll("[data-baz]").forEach(b => b.onclick = () => { localStorage.setItem("bma-az", b.dataset.baz); bankMA(area).then(() => { const h = document.getElementById("bma-all"); if (h) h.scrollIntoView(); }); });
    const ac = document.getElementById("bmaallcsv");
    if (ac) ac.onclick = () => {
      const q = v => { v = v == null ? "" : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
      const g = (r, k) => r.f[k] ? r.f[k].v : "";
      const hdr = ["Announced", "Status", "Close date", "Acquirer", "Acquirer ticker", "Target", "Target ticker", "Target state", "Deal value ($M, as stated)", "Price / share ($)", "Consideration", "P/TBV (x)", "Target assets ($B)", "Expected close", "In $500M+ table", "Found by weekly scan", "Announcement source", "Close source"];
      const L = (D.all_deals || []).map(r => [r.announced, r.status, r.close_date, r.acquirer, r.acq_ticker, r.target, r.tgt_ticker, g(r, "tgt_state"), g(r, "deal_value_m"), g(r, "price_per_share"), g(r, "consideration"), g(r, "p_tbv"), g(r, "tgt_assets_b"), g(r, "expected_close"), r.in_main ? "Y" : "", r.auto ? "Y" : "", r.src, r.close_src]);
      const blob = new Blob([[hdr].concat(L).map(r => r.map(q).join(",")).concat(["", q(D.all_scope || "")]).join("\r\n")], { type: "text/csv" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "bank-ma-all-announced.csv"; document.body.appendChild(a); a.click(); a.remove();
    };
    app.querySelectorAll("[data-byr]").forEach(b => b.onclick = () => { localStorage.setItem("bma-yr", b.dataset.byr); bankMA(area); });
    app.querySelectorAll("th[data-sk]").forEach(h => h.onclick = () => { const k = h.dataset.sk; localStorage.setItem("bma-sd", k === sk ? -sd : (["announced", "status", "close", "acquirer", "target", "tgt_state", "consideration"].includes(k) ? 1 : -1)); localStorage.setItem("bma-sk", k); bankMA(area); });
    app.querySelectorAll("tr.bmr").forEach(r => r.onclick = e => { if (e.target.closest("a")) return; const dr = app.querySelector('tr.bmd[data-for="' + r.dataset.id + '"]'); dr.hidden = !dr.hidden; r.classList.toggle("open", !dr.hidden); });
    document.getElementById("bmacsv").onclick = () => {
      const q = v => { v = v == null ? "" : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
      const hdr = ["Announced", "Status", "Close date", "Expected close (at announcement)", "Acquirer", "Acquirer ticker", "Target", "Target ticker", "Target state", "Deal type"].concat(C.map(c => c.label), ["EPS accretion basis", "Press release", "Investor presentation", "Close source (8-K)", "Review flag"]);
      const L = rows.map(d => { const s = Object.values(d.sources); return [d.announced, d.status, d.close_date, fv(d, "expected_close"), d.acquirer, d.acq_ticker, d.target, d.tgt_ticker, fv(d, "tgt_state"), d.deal_type].concat(C.map(c => fv(d, c.key)), [(d.f.eps_accr && d.f.eps_accr.note) || fv(d, "eps_note"), s[0], s[1], d.close_src, d.review || ""]); });
      const sm = rows.length ? [["Median (filtered)"], ["Average (filtered)"]].map((r, i) => r.concat(Array(9).fill(""), C.map(c => { if (!c.stat) return ""; const v = (i ? avg : med)(nums(c.key)); return v == null ? "" : +v.toFixed(3); }))) : [];
      const blob = new Blob([[hdr].concat(L, sm).map(r => r.map(q).join(",")).concat(["", ...D.notes.map(q), ...D.exclusions.map(q)]).join("\r\n")], { type: "text/csv" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "bank-ma-" + (yr === "all" ? "all" : yr) + "-" + st + ".csv"; document.body.appendChild(a); a.click(); a.remove();
    };
  }

  // ---- Guidance Tracker: per-company drill-down (#/guidance-tracker/<TICKER>) ----
  function gtDetail(area, D, T, H) {
    const SC = D.scorecards, c = SC.find(x => x.ticker === T), back = '<a class="btn sm" href="#/guidance-tracker">← Back to summary</a>';
    crumbs.innerHTML = '<a href="#/">Hub</a> / <a href="#/guidance-tracker">' + esc(area.title) + "</a> / " + esc(c ? c.ticker : T);
    if (!c) { document.title = area.title + " · Research Hub"; app.innerHTML = '<h1>Unknown name “' + esc(T) + '”</h1><p class="sub">No guidance data for this ticker. Names tracked: ' + SC.map(x => esc(x.ticker)).join(", ") + ".</p>" + back; return; }
    document.title = c.ticker + " guidance · " + area.title + " · Research Hub";
    const { vb, qb, lnk, srcl, card, biasC, pct } = H;
    const LS = k => localStorage.getItem("gtd-" + k), SS = (k, v) => localStorage.setItem("gtd-" + k, v);
    const vd = LS("vd") || "all", ord = +(LS("ord") || -1);
    const mine = D.items.filter(x => x.ticker === c.ticker);
    const nf = f => mine.filter(f).length;
    const rows = mine.filter(x => vd === "all" || (vd === "risk" ? x.at_risk : x.verdict === vd))
      .sort((a, b) => ord * (a.period_key.localeCompare(b.period_key) || a.given_q.localeCompare(b.given_q)) || a.id.localeCompare(b.id));
    const seg = '<div class="seg">' + [["all", "All " + mine.length], ["beat", "Beat " + nf(x => x.verdict === "beat")], ["met", "Met " + nf(x => x.verdict === "met")], ["missed", "Missed " + nf(x => x.verdict === "missed")], ["pending", "Pending " + nf(x => x.verdict === "pending")], ["risk", "At risk " + nf(x => x.at_risk)]]
      .map(([k, l]) => '<button data-dvd="' + k + '" class="' + (vd === k ? "on" : "") + '">' + l + "</button>").join("") + "</div>";
    const i = SC.indexOf(c), prv = SC[(i + SC.length - 1) % SC.length], nxt = SC[(i + 1) % SC.length];
    const nav = '<div class="qdl">' + back + ' <a class="btn sm" href="#/guidance-tracker/' + esc(prv.ticker) + '">← ' + esc(prv.ticker) + '</a> <a class="btn sm" href="#/guidance-tracker/' + esc(nxt.ticker) + '">' + esc(nxt.ticker) + " →</a></div>";
    const bc = c.by_category.length ? '<div class="qwrap gcatw"><table class="sumtbl qtbl gtcat"><thead><tr><th class="sl">Metric category</th><th class="r">Items</th><th class="r">Scored</th><th class="r">Beat</th><th class="r">Met</th><th class="r">Missed</th><th class="r">Pending</th><th class="r">Hit rate</th></tr></thead><tbody>' +
      c.by_category.map(k => '<tr><td class="sl b">' + esc(k.category) + '</td><td class="r">' + k.items + '</td><td class="r">' + k.scored + '</td><td class="r">' + k.beat + '</td><td class="r">' + k.met + '</td><td class="r' + (k.missed ? " neg" : "") + '">' + k.missed + '</td><td class="r">' + k.pending + '</td><td class="r b">' + pct(k.hit_rate) + "</td></tr>").join("") + "</tbody></table></div>" : "";
    const body = rows.map(x => '<tr class="bmr" data-id="' + esc(x.id) + '"><td class="sl b"><span class="tw">▸</span> ' + esc(x.period) + "</td><td>" + esc(x.given) + "</td><td>" + esc(x.category) + '</td><td class="b">' + esc(x.metric) + '</td><td class="gtw">' + esc(x.guidance) + '</td><td class="gtw">' + esc(x.actual || "n/a") + "</td><td>" + vb(x) + '</td><td class="srcs">' + srcl(x) + "</td></tr>" +
      '<tr class="bmd" data-for="' + esc(x.id) + '" hidden><td colspan="8"><div class="bmdet gdet"><div><span class="hint">Quote</span> ' + qb(x) + "<blockquote>" + esc(x.quote || "–") + "</blockquote></div>" +
      (x.note ? '<div><span class="hint">Note</span> ' + esc(x.note) + "</div>" : "") +
      '<div><span class="hint">Guidance source</span> ' + esc(x.source_type) + " · " + lnk(x.source, esc((x.source || "").replace(/^https?:\/\//, "").slice(0, 90))) + "</div>" +
      (x.actual_source ? '<div><span class="hint">Actual source</span> ' + lnk(x.actual_source, esc(String(x.actual_source).replace(/^https?:\/\//, "").slice(0, 90))) + "</div>" : "") + "</div></td></tr>").join("");
    app.innerHTML = '<div class="qbar"><div><h1>' + esc(c.name) + " (" + esc(c.ticker) + ')</h1><p class="sub" style="margin:0">' + esc(c.takeaway || "") + "</p></div>" + nav + "</div>" +
      '<div class="kpis sec">' + card("Hit rate (beat + met)", c.hit_rate == null ? "n/a" : pct(c.hit_rate), c.scored + " scored of " + c.items + " items") +
      card("Beat · Met · Missed", '<span class="pos">' + c.beat + "</span> · " + c.met + " · " + (c.missed ? '<span class="neg">' + c.missed + "</span>" : "0"), "pending items excluded") +
      card("Pending", c.pending, c.at_risk ? '<span class="neg">' + c.at_risk + " flagged at risk</span>" : "none flagged at risk") +
      card("Bias", '<span class="' + biasC(c.bias) + '" style="font-size:18px">' + esc(c.bias) + "</span>", "(beats − misses) / scored") + "</div>" +
      "<h2>How guidance changed</h2>" + '<div class="pnote gnar">' + esc(c.evolution || "n/a") + "</div>" +
      (c.caveats && c.caveats.length ? "<h2>Coverage notes &amp; caveats</h2>" + c.caveats.map(x => '<div class="pnote">' + esc(x) + "</div>").join("") : "") +
      (bc ? "<h2>By metric category</h2>" + bc : "") +
      '<h2>Guidance items</h2><div class="qbar"><div class="gtg"><span class="glab">Verdict</span>' + seg + '<span class="glab">Order</span><button class="btn sm" id="gdord">' + (ord < 0 ? "Newest first ▼" : "Oldest first ▲") + '</button></div><div class="qdl"><button class="btn sm" id="gdexp">Expand all</button></div></div>' +
      '<div class="qwrap"><table class="sumtbl qtbl bmtbl gitems"><thead><tr><th class="sl">Applies to</th><th>Given</th><th>Category</th><th>Metric</th><th>Guidance</th><th>Actual</th><th>Verdict</th><th>Source</th></tr></thead><tbody>' +
      (body || '<tr><td class="sl na" colspan="8">No items match this filter.</td></tr>') + "</tbody></table></div>" +
      '<div class="pnote">' + rows.length + " of " + mine.length + " items for " + esc(c.ticker) + ". Click a row for the quote, its type (primary filing, third-party transcript, or paraphrase of a third-party AI summary), notes and source links. Verdicts are scored against the guide as first given.</div>" + back;
    const re = () => gtDetail(area, D, T, H);
    app.querySelectorAll("[data-dvd]").forEach(b => b.onclick = () => { SS("vd", b.dataset.dvd); re(); });
    document.getElementById("gdord").onclick = () => { SS("ord", -ord); re(); };
    app.querySelectorAll("tr.bmr").forEach(r => r.onclick = e => { if (e.target.closest("a")) return; const d = app.querySelector('tr.bmd[data-for="' + r.dataset.id + '"]'); d.hidden = !d.hidden; r.classList.toggle("open", !d.hidden); });
    document.getElementById("gdexp").onclick = e => { const open = e.target.textContent === "Expand all"; app.querySelectorAll("tr.bmd").forEach(d => d.hidden = !open); app.querySelectorAll("tr.bmr").forEach(r => { r.classList.toggle("open", open); }); e.target.textContent = open ? "Collapse all" : "Expand all"; };
  }

  // ---- Guidance Tracker (data/guidance-tracker.json, built by companies/nowcast/guidance_tracker.py from companies/guidance/items.json) ----
  async function guidanceTracker(area, sub) {
    const D = await load("guidance-tracker");
    document.title = area.title + " · Research Hub";
    stamp.textContent = D.generated ? "Data last updated " + fmtTime(D.generated.replace(" ", "T") + ":00Z") + " · through " + D.through : "";
    const LS = k => localStorage.getItem("gt-" + k), SS = (k, v) => localStorage.setItem("gt-" + k, v);
    const tk = LS("tk") || "all", cat = LS("cat") || "all", vd = LS("vd") || "all", q = (LS("q") || "").toLowerCase(), oh = LS("oh") || "near";
    let sk = LS("sk") || "ticker", sd = +(LS("sd") || 1);
    const ALL = D.items, S = D.summary, SC = D.scorecards;
    const cats = [...new Set(ALL.map(x => x.category))].sort();
    const rows = ALL.filter(x => (tk === "all" || x.ticker === tk) && (cat === "all" || x.category === cat) &&
      (vd === "all" || (vd === "risk" ? x.at_risk : x.verdict === vd)) &&
      (!q || (x.metric + " " + x.guidance + " " + x.quote + " " + x.actual + " " + x.note).toLowerCase().includes(q)));
    const VO = { beat: 0, met: 1, missed: 2, pending: 3 };
    const val = (x, k) => k === "given" ? x.given_q : k === "period" ? x.period_key : k === "verdict" ? VO[x.verdict] + (x.at_risk ? 0.5 : 0) : x[k];
    rows.sort((a, b) => { const x = val(a, sk), y = val(b, sk); const c = (typeof x === "number" && typeof y === "number" ? x - y : String(x || "").localeCompare(String(y || ""))) * sd;
      return c || a.ticker.localeCompare(b.ticker) || a.given_q.localeCompare(b.given_q) || a.period_key.localeCompare(b.period_key); });
    const pct = v => v == null ? "–" : Math.round(v * 100) + "%";
    const vb = x => '<span class="gvd ' + x.verdict + '">' + x.verdict.toUpperCase() + "</span>" + (x.at_risk ? '<span class="gvd risk" title="Pending and flagged at risk">AT RISK</span>' : "");
    const qb = x => '<span class="gqt ' + (x.quote_type.startsWith("paraphrase") ? "para" : x.third_party ? "tp" : "prim") + '">' + esc(x.quote_type) + "</span>";
    const lnk = (u, l) => u ? '<a href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' + l + " " + EXT + "</a>" : "";
    const srcl = x => lnk(x.source, /transcript/i.test(x.source_type) ? "Call" : /presentation|deck/i.test(x.source_type) ? "Deck" : /release/i.test(x.source_type) ? "PR" : "8-K") +
      (x.actual_source && x.actual_source !== x.source ? " " + lnk(x.actual_source, "Actual") : "");
    const card = (t, v, d) => '<div class="kpi"><div class="t">' + t + '</div><div class="v">' + v + '</div><div class="d">' + d + "</div></div>";
    const biasC = b => /^Conservative|Leans/.test(b) ? "pos" : /Aggressive/.test(b) ? "neg" : "flat";
    if (sub) return gtDetail(area, D, String(sub).toUpperCase(), { vb, qb, lnk, srcl, card, biasC, pct });
    // company tiles: one per name; click opens #/guidance-tracker/<TICKER>
    const tiles = '<div class="gtiles">' + SC.map(c => '<a class="gtile ' + (c.hit_rate == null ? "flat" : biasC(c.bias)) + '" href="#/guidance-tracker/' + esc(c.ticker) + '" title="Open ' + esc(c.name) + ' guidance history">' +
      '<div class="gth"><span class="gtk">' + esc(c.ticker) + '</span><span class="gtn">' + esc(c.name) + '</span>' + (c.at_risk ? '<span class="gvd risk" title="Pending items flagged at risk">' + c.at_risk + " AT RISK</span>" : "") + "</div>" +
      '<div class="gtr"><span class="gthr ' + (c.hit_rate == null ? "na" : "") + '">' + (c.hit_rate == null ? "n/a" : pct(c.hit_rate)) + '</span><span class="gtrl">hit rate<br><b class="' + (c.hit_rate == null ? "flat" : biasC(c.bias)) + '">' + esc(c.bias) + "</b></span></div>" +
      '<div class="gtc"><span class="pos"><b>' + c.beat + "</b> beat</span><span><b>" + c.met + "</b> met</span><span" + (c.missed ? ' class="neg"' : "") + "><b>" + c.missed + "</b> missed</span><span><b>" + c.pending + "</b> pending</span></div>" +
      '<div class="gtt">' + esc(c.takeaway || "") + "</div>" +
      '<div class="gtf">' + c.scored + " scored of " + c.items + ' items <span class="gto">Open →</span></div></a>').join("") + "</div>";
    // scorecard
    const scBody = SC.map(c => '<tr class="gsr' + (tk === c.ticker ? " on" : "") + '" data-tk="' + esc(c.ticker) + '"><td class="sl b">' + esc(c.ticker) + ' <span class="sid">' + esc(c.name) + "</span></td>" +
      '<td class="r">' + c.items + '</td><td class="r">' + c.scored + '</td><td class="r pos">' + c.beat + '</td><td class="r">' + c.met + '</td><td class="r' + (c.missed ? " neg" : "") + '">' + c.missed + '</td><td class="r">' + c.pending + "</td>" +
      '<td class="r b">' + pct(c.hit_rate) + '</td><td class="' + biasC(c.bias) + '">' + esc(c.bias) + '</td><td class="r' + (c.at_risk ? " neg" : "") + '">' + (c.at_risk || "") + "</td></tr>").join("");
    const scFoot = '<tr class="bms"><td class="sl b">All names</td><td class="r b">' + S.items + '</td><td class="r b">' + S.scored + '</td><td class="r b">' + S.beat + '</td><td class="r b">' + S.met + '</td><td class="r b">' + S.missed + '</td><td class="r b">' + S.pending + '</td><td class="r b">' + pct(S.hit_rate) + "</td><td>" + esc(S.bias) + '</td><td class="r b">' + S.at_risk + "</td></tr>";
    const catT = '<table class="sumtbl qtbl gtcat"><thead><tr><th class="sl">Category</th><th class="r">Scored</th><th class="r">Beat</th><th class="r">Met</th><th class="r">Missed</th><th class="r">Pending</th><th class="r">Hit rate</th><th class="r">Beat rate</th></tr></thead><tbody>' +
      D.by_category.map(c => '<tr><td class="sl b">' + esc(c.category) + '</td><td class="r">' + c.scored + '</td><td class="r">' + c.beat + '</td><td class="r">' + c.met + '</td><td class="r">' + c.missed + '</td><td class="r">' + c.pending + '</td><td class="r b">' + pct(c.hit_rate) + '</td><td class="r">' + pct(c.beat_rate) + "</td></tr>").join("") + "</tbody></table>";
    // filters
    const seg = (key, cur, opts) => '<div class="seg">' + opts.map(([k, l]) => '<button data-g' + key + '="' + esc(k) + '" class="' + (cur === k ? "on" : "") + '">' + esc(l) + "</button>").join("") + "</div>";
    const nf = n => ALL.filter(x => tk === "all" || x.ticker === tk).filter(n).length;
    const segV = seg("vd", vd, [["all", "All"], ["beat", "Beat " + nf(x => x.verdict === "beat")], ["met", "Met " + nf(x => x.verdict === "met")], ["missed", "Missed " + nf(x => x.verdict === "missed")], ["pending", "Pending " + nf(x => x.verdict === "pending")], ["risk", "At risk " + nf(x => x.at_risk)]]);
    const selN = '<select id="gtk" class="gsel"><option value="all">All names</option>' + SC.map(c => '<option value="' + esc(c.ticker) + '"' + (tk === c.ticker ? " selected" : "") + ">" + esc(c.ticker + " · " + c.name) + "</option>").join("") + "</select>";
    const selC = '<select id="gcat" class="gsel"><option value="all">All metrics</option>' + cats.map(c => '<option' + (cat === c ? " selected" : "") + ">" + esc(c) + "</option>").join("") + "</select>";
    const th = (k, l, cl) => '<th class="' + (cl || "") + ' srt" data-gsk="' + k + '" title="Sort">' + esc(l) + (sk === k ? (sd > 0 ? " ▲" : " ▼") : "") + "</th>";
    const head = "<tr>" + th("ticker", "Name", "sl") + th("given", "Given") + th("category", "Category") + th("metric", "Metric") + th("guidance", "Guidance") + th("period", "Applies to") + th("actual", "Actual") + th("verdict", "Verdict") + "<th>Source</th></tr>";
    const body = rows.map(x => '<tr class="bmr" data-id="' + esc(x.id) + '"><td class="sl b"><span class="tw">▸</span> ' + esc(x.ticker) + "</td><td>" + esc(x.given) + "</td><td>" + esc(x.category) + '</td><td class="b">' + esc(x.metric) + '</td><td class="gtw">' + esc(x.guidance) + "</td><td>" + esc(x.period) + '</td><td class="gtw">' + esc(x.actual) + "</td><td>" + vb(x) + '</td><td class="srcs">' + srcl(x) + "</td></tr>" +
      '<tr class="bmd" data-for="' + esc(x.id) + '" hidden><td colspan="9"><div class="bmdet gdet"><div><span class="hint">Quote</span> ' + qb(x) + '<blockquote>' + esc(x.quote || "–") + "</blockquote></div>" +
      (x.note ? '<div><span class="hint">Note</span> ' + esc(x.note) + "</div>" : "") +
      '<div><span class="hint">Guidance source</span> ' + esc(x.source_type) + " · " + lnk(x.source, esc(x.source.replace(/^https?:\/\//, "").slice(0, 90))) + "</div>" +
      (x.actual_source ? '<div><span class="hint">Actual source</span> ' + lnk(x.actual_source, esc(String(x.actual_source).replace(/^https?:\/\//, "").slice(0, 90))) + "</div>" : "") + "</div></td></tr>").join("");
    // outstanding
    const near = x => ["2026-12", "2026-09"].includes(x.period_key);
    const OUT = D.outstanding_ids.map(id => ALL.find(x => x.id === id)).filter(x => x && (tk === "all" || x.ticker === tk) && (oh === "near" ? near(x) : !near(x)));
    const segO = seg("oh", oh, [["near", "Q4'26 / FY26 " + D.outstanding_ids.map(id => ALL.find(x => x.id === id)).filter(x => x && near(x) && (tk === "all" || x.ticker === tk)).length], ["far", "FY27 and later " + D.outstanding_ids.map(id => ALL.find(x => x.id === id)).filter(x => x && !near(x) && (tk === "all" || x.ticker === tk)).length]]);
    const outT = '<table class="sumtbl qtbl bmtbl goutt"><thead><tr><th class="sl">Name</th><th>Applies to</th><th>Metric</th><th>Guidance</th><th>Tracking so far</th><th>Status</th><th>Note</th><th>Source</th></tr></thead><tbody>' +
      (OUT.map(x => '<tr><td class="sl b">' + esc(x.ticker) + "</td><td>" + esc(x.period) + '</td><td class="b">' + esc(x.metric) + '</td><td class="gtw">' + esc(x.guidance) + '</td><td class="gtw">' + esc(x.actual) + "</td><td>" + vb(x) + '</td><td class="gtw hint">' + esc(x.note || "") + '</td><td class="srcs">' + srcl(x) + "</td></tr>").join("") || '<tr><td class="sl na" colspan="8">Nothing outstanding for this filter.</td></tr>') + "</tbody></table>";
    const sel = SC.find(c => c.ticker === tk);
    app.innerHTML = "<h1>" + esc(area.title) + '</h1><p class="sub">' + esc(D.about) + "</p>" +
      '<div class="kpis sec">' + card("Guidance items", S.items, S.names + " names · " + S.scored + " scored · " + S.pending + " pending") +
      card("Hit rate (beat + met)", pct(S.hit_rate), S.beat + " beat · " + S.met + " met · " + S.missed + " missed") +
      card("Beat rate", pct(S.beat_rate), "share of scored items beaten") +
      card("At-risk pending", S.at_risk, "pending items flagged at risk") +
      card("Most conservative", S.most_conservative.join(", "), "highest (beats − misses) / scored") +
      card("Least reliable", S.least_reliable.join(", "), "lowest hit rate (4+ scored)") + "</div>" +
      '<h2>By company <span class="hint">click a tile for that name\'s full guidance history</span></h2>' + tiles +
      "<h2>Scorecard by name</h2>" +
      '<div class="qwrap"><table class="sumtbl qtbl bmtbl gsc"><thead><tr><th class="sl">Name</th><th class="r">Items</th><th class="r">Scored</th><th class="r">Beat</th><th class="r">Met</th><th class="r">Missed</th><th class="r">Pending</th><th class="r">Hit rate</th><th>Bias</th><th class="r">At risk</th></tr></thead><tbody>' + scBody + "</tbody><tfoot>" + scFoot + "</tfoot></table></div>" +
      '<div class="pnote">Hit rate = (beat + met) / scored; pending items are excluded. Bias uses (beats − misses) / scored: ≥ 40% conservative (sandbags), 10–40% leans conservative, ±10% balanced, below −10% aggressive; fewer than 4 scored = insufficient data. Click a row to filter the lists below to that name, or open its tile above for the full history.</div>' +
      "<h2>By metric category</h2>" + '<div class="qwrap gcatw">' + catT + "</div>" +
      '<h2 id="gt-out">Outstanding guidance' + (sel ? " · " + esc(sel.ticker) : "") + "</h2>" + '<div class="qbar"><div class="gtg"><span class="glab">Period</span>' + segO + "</div></div>" + '<div class="qwrap">' + outT + "</div>" +
      '<h2 id="gt-items">All guidance items</h2>' +
      '<div class="qbar"><div class="gtg"><span class="glab">Name</span>' + selN + '<span class="glab">Metric</span>' + selC + '<input id="gq" class="gsel" type="search" placeholder="Search text…" value="' + esc(LS("q") || "") + '">' +
      '<span class="glab">Verdict</span>' + segV + (tk !== "all" || cat !== "all" || vd !== "all" || q ? '<button class="btn sm" id="gclr">Clear</button>' : "") + '</div><div class="qdl"><button class="btn sm" id="gtcsv">Download CSV</button>' + (INLINE ? "" : '<a class="btn sm" href="data/guidance-tracker.xlsx" download>Download Excel</a>') + "</div></div>" +
      '<div class="qwrap"><table class="sumtbl qtbl bmtbl gitems"><thead>' + head + "</thead><tbody>" + (body || '<tr><td class="sl na" colspan="9">No items match these filters.</td></tr>') + "</tbody></table></div>" +
      '<div class="pnote">' + rows.length + " of " + ALL.length + " items. Click a row for the quote, its type (primary filing, third-party transcript, or paraphrase of a third-party AI summary), notes and source links. Verdicts are scored against the guide as first given; later raises or cuts are shown in the guidance text.</div>" +
      "<h2>Verdict rules</h2>" + Object.entries(D.verdict_rules).map(([k, v]) => '<div class="pnote"><b>' + esc(k) + "</b>: " + esc(v) + "</div>").join("") +
      "<h2>Gaps &amp; caveats</h2>" + D.gaps.map(x => '<div class="pnote">' + esc(x) + "</div>").join("");
    const re = (h) => guidanceTracker(area).then(() => { if (h) { const e = document.getElementById(h); if (e) e.scrollIntoView(); } });
    app.querySelectorAll("tr.gsr").forEach(r => r.onclick = () => { SS("tk", tk === r.dataset.tk ? "all" : r.dataset.tk); re(); });
    app.querySelectorAll("[data-gvd]").forEach(b => b.onclick = () => { SS("vd", b.dataset.gvd); re("gt-items"); });
    app.querySelectorAll("[data-goh]").forEach(b => b.onclick = () => { SS("oh", b.dataset.goh); re("gt-out"); });
    document.getElementById("gtk").onchange = e => { SS("tk", e.target.value); re("gt-items"); };
    document.getElementById("gcat").onchange = e => { SS("cat", e.target.value); re("gt-items"); };
    const gq = document.getElementById("gq"); let tmr; gq.oninput = () => { clearTimeout(tmr); tmr = setTimeout(() => { SS("q", gq.value); re("gt-items").then(() => { const g = document.getElementById("gq"); g.focus(); g.setSelectionRange(g.value.length, g.value.length); }); }, 350); };
    const cl = document.getElementById("gclr"); if (cl) cl.onclick = () => { ["tk", "cat", "vd", "q"].forEach(k => localStorage.removeItem("gt-" + k)); re("gt-items"); };
    app.querySelectorAll("th[data-gsk]").forEach(h => h.onclick = () => { const k = h.dataset.gsk; SS("sd", k === sk ? -sd : 1); SS("sk", k); re("gt-items"); });
    app.querySelectorAll("table.gitems tr.bmr").forEach(r => r.onclick = e => { if (e.target.closest("a")) return; const dr = app.querySelector('tr.bmd[data-for="' + r.dataset.id + '"]'); dr.hidden = !dr.hidden; r.classList.toggle("open", !dr.hidden); });
    document.getElementById("gtcsv").onclick = () => {
      const cq = v => { v = v == null ? "" : String(v); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
      const K = [["ticker", "Ticker"], ["given", "Given"], ["category", "Category"], ["metric", "Metric"], ["guidance", "Guidance (range / value)"], ["quote", "Quote"], ["quote_type", "Quote type"], ["period", "Applies to"], ["actual", "Actual"], ["verdict", "Verdict"], ["at_risk", "At risk"], ["note", "Note"], ["source", "Source"], ["source_type", "Source type"], ["actual_source", "Actual source"]];
      const L = rows.map(x => K.map(([k]) => k === "at_risk" ? (x.at_risk ? "Y" : "") : x[k]));
      const blob = new Blob([[K.map(k => k[1])].concat(L).map(r => r.map(cq).join(",")).concat(["", ...D.gaps.map(cq)]).join("\r\n")], { type: "text/csv" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "guidance-tracker-" + (tk === "all" ? "all" : tk) + (vd !== "all" ? "-" + vd : "") + ".csv"; document.body.appendChild(a); a.click(); a.remove();
    };
  }

  // ---- LAZ monthly AUM rollforward (data/laz_monthly_aum.json, built by companies/nowcast/laz_monthly_aum.py) ----
  async function lazMonthly() {
    const D = await load("laz_monthly_aum"), el = document.getElementById("lazm"); if (!el) return;
    const A = D.months, L = A[A.length - 1], S = D.stats;
    const all = localStorage.getItem("laz-m-all") !== "0";
    const ml = m => ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][+m.slice(5) - 1] + " " + m.slice(0, 4);
    const fs = v => v == null ? "–" : (v > 0 ? "+" : v < 0 ? "−" : "") + "$" + Math.abs(v).toLocaleString("en-US", { maximumFractionDigits: 0 }) + "M";
    const fb = v => v == null ? "–" : (v > 0 ? "+" : v < 0 ? "−" : "") + "$" + Math.abs(v / 1000).toFixed(1) + "bn";
    const f0 = v => v == null ? "–" : "$" + (v / 1000).toFixed(1) + "bn";
    const fp = (v, d) => v == null ? "–" : (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(d == null ? 2 : d) + "%";
    const cl = v => v == null ? "na" : v > 0 ? "pos" : v < 0 ? "neg" : "flat";
    const card = (t, v, d) => '<div class="kpi"><div class="t">' + t + '</div><div class="v">' + v + '</div><div class="d">' + d + "</div></div>";
    const rk = k => S[k].rank_worst + " of " + S[k].of;
    const rows = (all ? A : A.slice(-12)).slice().reverse();
    const tb = rows.map(r => '<tr class="' + (r.month === L.month ? "latest" : "") + '"><td class="sl b">' + ml(r.month) + (r.month === L.month ? '<span class="tag">LATEST</span>' : "") + (r.rounded ? '<sup title="Components stated in the press release rounded to $0.1B; ending AUM exact">ROUNDED $0.1B</sup>' : "") + (r.note ? '<sup title="' + esc(r.note) + '">ⓘ</sup>' : "") + "</td>" +
      '<td class="r">' + f0(r.beg) + '</td><td class="r ' + cl(r.mkt) + '">' + fs(r.mkt) + '</td><td class="r ' + cl(r.fx) + '">' + fs(r.fx) + '</td><td class="r b ' + cl(r.net) + '">' + fs(r.net) + '</td><td class="r' + (r.acq ? " " + cl(r.acq) : " na") + '">' + (r.acq ? fs(r.acq) : "–") + '</td><td class="r b">' + f0(r.end) + "</td>" +
      '<td class="r ' + cl(r.net_pct) + '">' + fp(r.net_pct) + '</td><td class="r ' + cl(r.og_ann_pct) + '">' + fp(r.og_ann_pct, 1) + '</td><td class="r ' + cl(r.mkt_pct) + '">' + fp(r.mkt_pct) + '</td><td class="r ' + cl(r.fx_pct) + '">' + fp(r.fx_pct) + '</td><td class="r ' + cl(r.t12_net) + '">' + fs(r.t12_net) + '</td><td class="r ' + cl(r.t24_net) + '">' + fs(r.t24_net) + "</td>" +
      "<td>" + '<a class="hint" style="color:var(--acc);margin-right:8px" href="' + esc(r.comp_src) + '" target="_blank" rel="noopener noreferrer">' + (r.rounded ? "Release" : "Hist. table") + " " + EXT + "</a>" + (r.rel_src && r.rel_src !== r.comp_src ? '<a class="hint" style="color:var(--acc)" href="' + esc(r.rel_src) + '" target="_blank" rel="noopener noreferrer">Release ' + EXT + "</a>" : "") + "</td></tr>").join("");
    const c12 = S.t12, c24 = S.t24;
    el.innerHTML = '<h2>Asset Management: monthly AUM rollforward <span class="hint">Lazard monthly AUM releases · ' + ml(D.coverage.from) + " → " + ml(D.coverage.to) + " · $M</span></h2>" +
      '<h3 style="margin:6px 0 10px">' + ml(L.month) + ' <span class="hint">' + (L.release_date ? "released " + esc(L.release_date) + " · " : "") + (L.rounded ? "components as stated in the release, rounded to $0.1B; ending AUM exact" : "exact $M") + "</span></h3>" +
      '<div class="kpis sec">' +
      card("Net flows, " + ml(L.month), '<span class="' + cl(L.net) + '">' + fs(L.net) + "</span>", '<span class="flat">' + fp(L.net_pct) + ' of beg. AUM* · ' + rk("net") + " (1 = worst) vs prior " + S.n_prior + "M</span>") +
      card("Market, " + ml(L.month), '<span class="' + cl(L.mkt) + '">' + fs(L.mkt) + "</span>", '<span class="flat">' + fp(L.mkt_pct) + " · rank " + rk("mkt") + " · prior avg " + fs(S.mkt.mean) + "</span>") +
      card("FX, " + ml(L.month), '<span class="' + cl(L.fx) + '">' + fs(L.fx) + "</span>", '<span class="flat">' + fp(L.fx_pct) + " · rank " + rk("fx") + " · prior avg " + fs(S.fx.mean) + "</span>") +
      card("Prior " + S.n_prior + "M net flows: mean / median*", fs(Math.round(S.net.mean)) + " / " + fs(S.net.median), '<span class="flat">' + S.outflow_months_prior + " of " + S.n_prior + " months were outflows · ex Nov 2025: " + fs(S.prior_ex_nov25.mean) + " / " + fs(S.prior_ex_nov25.median) + "</span>") +
      card("Trailing 12M net flows*", '<span class="' + cl(c12.net) + '">' + fb(c12.net) + "</span>", '<span class="flat">' + ml(c12.from) + " → " + ml(L.month) + " · " + fp(c12.net_pct_beg, 1) + " of beg. AUM</span>") +
      card("Trailing 24M net flows*", '<span class="' + cl(c24.net) + '">' + fb(c24.net) + "</span>", '<span class="flat">' + ml(c24.from) + " → " + ml(L.month) + " · " + fp(c24.net_pct_ann, 1) + " ann. of beg. AUM</span>") + "</div>" +
      '<div class="panels c2"><div class="panel"><h4>Monthly AUM change by component ($M) · latest highlighted · line = net change in AUM</h4><div class="cv"><canvas id="lazma"></canvas></div></div>' +
      '<div class="panel"><h4>Net flows as % of beginning AUM (monthly, calculated) · line = trailing 12M net flows ($bn, right axis)</h4><div class="cv"><canvas id="lazmb"></canvas></div></div></div>' +
      '<div class="qbar" style="margin-top:18px"><div class="gtg"><div class="seg"><button data-lazall="0" class="' + (all ? "" : "on") + '">Last 12 months</button><button data-lazall="1" class="' + (all ? "on" : "") + '">All ' + A.length + " months</button></div></div>" +
      '<div class="qdl"><button class="btn" id="lazmcsv">CSV</button>' + (INLINE ? "" : '<a class="btn" href="data/company-LAZ-monthly-aum.xlsx" download>Excel</a>') + "</div></div>" +
      '<div class="qwrap"><table class="sumtbl qtbl mftbl wtmf"><thead><tr><th class="sl">Month</th><th class="r">Beginning AUM</th><th class="r">Market</th><th class="r">FX</th><th class="r">Net flows</th><th class="r">Other (acq./div.)</th><th class="r">Ending AUM</th><th class="r">Net flows % beg.*</th><th class="r">Organic growth ann.*</th><th class="r">Market % beg.*</th><th class="r">FX % beg.*</th><th class="r">T12M net flows*</th><th class="r">T24M net flows*</th><th>Source</th></tr></thead><tbody>' + tb + "</tbody></table></div>" +
      D.notes.map(x => '<div class="pnote">' + esc(x) + "</div>").join("") +
      '<div class="pnote">Refresh: the weekday workflow checks PR Newswire for the next "Lazard Reports {Month} {Year} Assets Under Management" release and appends it (rounded components, exact ending AUM, checked against the AUM change). Built ' + esc(D.generated) + " UTC.</div>";
    el.querySelectorAll("[data-lazall]").forEach(b => b.onclick = () => { localStorage.setItem("laz-m-all", b.dataset.lazall); lazMonthly(); });
    document.getElementById("lazmcsv").onclick = () => {
      const q = v => { v = v == null ? "" : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
      const hdr = ["Month", "Beginning AUM ($M)", "Market ($M)", "FX ($M)", "Net flows ($M)", "Acq./(div.) ($M)", "Ending AUM ($M)", "Net flows % beg. (calc.)", "Organic growth % ann. (calc.)", "Market % beg. (calc.)", "FX % beg. (calc.)", "Trailing 12M net flows $M (calc.)", "Trailing 24M net flows $M (calc.)", "Rounded to $0.1B", "Components source", "Release", "Note"];
      const body = A.map(r => [r.month, r.beg, r.mkt, r.fx, r.net, r.acq, r.end, r.net_pct, r.og_ann_pct, r.mkt_pct, r.fx_pct, r.t12_net, r.t24_net, r.rounded ? "yes" : "no", r.comp_src, r.rel_src, r.note]);
      const blob = new Blob([[hdr].concat(body).map(r => r.map(q).join(",")).concat(["", ...D.notes.map(q)]).join("\r\n")], { type: "text/csv" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "LAZ-monthly-aum.csv"; document.body.appendChild(a); a.click(); a.remove();
    };
    ["lazma", "lazmb"].forEach(id => { const o = charts.find(c => c.canvas && c.canvas.id === id); if (o) { o.destroy(); charts = charts.filter(c => c !== o); } });
    const g = { color: "#1f2a37" }, tk = { color: "#8b9bb0" }, lab = A.map(r => ml(r.month)), isL = r => r.month === L.month;
    const ds = (label, key, col) => ({ type: "bar", label, data: A.map(r => r[key]), backgroundColor: A.map(r => isL(r) ? col : col + "b0"), borderColor: A.map(r => isL(r) ? "#e3b341" : "transparent"), borderWidth: A.map(r => isL(r) ? 2 : 0), stack: "s", order: 1 });
    charts.push(new Chart(document.getElementById("lazma"), { type: "bar", data: { labels: lab, datasets: [
      ds("Market", "mkt", "#1f6feb"), ds("FX", "fx", "#8fb8de"), ds("Net flows", "net", "#f0883e"), ds("Acq./(div.)", "acq", "#8b949e"),
      { type: "line", label: "Net change in AUM", data: A.map(r => r.chg), borderColor: "#e6edf3", backgroundColor: "#e6edf3", borderWidth: 1.5, pointRadius: A.map(r => isL(r) ? 5 : 2), pointBackgroundColor: A.map(r => isL(r) ? "#e3b341" : "#e6edf3"), order: 0 }] },
      options: { animation: false, maintainAspectRatio: false, interaction: { mode: "index", intersect: false },
        scales: { x: { stacked: true, grid: g, ticks: Object.assign({ maxTicksLimit: 13, maxRotation: 0, autoSkip: true }, tk) }, y: { stacked: true, grid: g, ticks: tk } },
        plugins: { legend: { labels: { color: "#e6edf3", boxWidth: 12 } }, tooltip: { callbacks: { label: it => it.dataset.label + ": " + fs(it.parsed.y), footer: its => { const r = A[its[0].dataIndex]; return r.rounded ? "Components rounded to $0.1B (press release)" : ""; } } } } } }));
    charts.push(new Chart(document.getElementById("lazmb"), { type: "bar", data: { labels: lab, datasets: [
      { type: "bar", label: "Net flows % of beg. AUM", data: A.map(r => r.net_pct), backgroundColor: A.map(r => isL(r) ? "#e3b341" : r.net_pct < 0 ? "#f85149c0" : COLORS[0] + "c0"), yAxisID: "y", order: 1 },
      { type: "line", label: "Trailing 12M net flows ($bn)", data: A.map(r => r.t12_net == null ? null : r.t12_net / 1000), borderColor: "#e6edf3", borderWidth: 1.5, pointRadius: 1.5, yAxisID: "y2", order: 0, spanGaps: false }] },
      options: { animation: false, maintainAspectRatio: false, interaction: { mode: "index", intersect: false },
        scales: { x: { grid: g, ticks: Object.assign({ maxTicksLimit: 13, maxRotation: 0, autoSkip: true }, tk) }, y: { grid: g, ticks: Object.assign({ callback: v => v + "%" }, tk) }, y2: { position: "right", grid: { display: false }, ticks: Object.assign({ callback: v => "$" + v + "bn" }, tk) } },
        plugins: { legend: { labels: { color: "#e6edf3", boxWidth: 12 } }, tooltip: { callbacks: { label: it => it.dataset.yAxisID === "y2" ? it.dataset.label + ": " + (it.parsed.y < 0 ? "−$" : "$") + Math.abs(it.parsed.y).toFixed(1) + "bn" : it.dataset.label + ": " + fp(it.parsed.y) } } } } }));
  }

  // ---- WT monthly net flows / organic growth (data/wt_monthly_flows.json, built by companies/nowcast/wt_monthly_flows.py) ----
  async function wtMonthlyFlows() {
    const D = await load("wt_monthly_flows"), el = document.getElementById("wtmf"); if (!el) return;
    const A = D.months, M = A.filter(r => !r.missing), L = M[M.length - 1];
    const all = localStorage.getItem("wt-mf-all") === "1";
    const ml = m => ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][+m.slice(5) - 1] + " " + m.slice(0, 4);
    const fs = v => v == null ? "–" : (v > 0 ? "+" : v < 0 ? "−" : "") + "$" + Math.abs(v).toLocaleString("en-US", { maximumFractionDigits: 0 }) + "M";
    const f0 = v => v == null ? "–" : "$" + (v / 1000).toFixed(2) + "bn";
    const fp = v => v == null ? "–" : (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(1) + "%";
    const cl = v => v == null ? "na" : v > 0 ? "pos" : v < 0 ? "neg" : "flat";
    const card = (t, v, d) => '<div class="kpi"><div class="t">' + t + '</div><div class="v">' + v + '</div><div class="d">' + d + "</div></div>";
    const last12 = A.slice(-12), rows = (all ? A : last12).slice().reverse();
    const dOG = L.t6_og_pct == null ? null : L.og_ann_pct - L.t6_og_pct, dNF = L.t6_net == null ? null : L.net - L.t6_net;
    const cats = Object.keys(L.categories || {});
    const tb = rows.map(r => r.missing ? '<tr><td class="sl b">' + ml(r.month) + '</td><td class="na hint" colspan="10">Blank: ' + esc(r.missing) + "</td></tr>" :
      '<tr class="' + (r.month === L.month ? "latest" : "") + '"><td class="sl b">' + ml(r.month) + (r.month === L.month ? '<span class="tag">LATEST</span>' : "") + (r.checks && r.checks.length ? '<sup title="' + esc(r.checks.join("; ")) + '">⚠</sup>' : "") + '<span class="sid">' + esc(r.release_date || "") + "</span></td>" +
      '<td class="r">' + f0(r.beg) + '</td><td class="r ' + cl(r.net) + '">' + fs(r.net) + '</td><td class="r ' + cl(r.og_ann_pct) + '">' + fp(r.og_ann_pct) + '</td><td class="r ' + cl(r.t6_og_pct) + '">' + fp(r.t6_og_pct) + '</td><td class="r ' + cl(r.t6_net) + '">' + fs(r.t6_net) + '</td><td class="r flat">' + fp(r.ann_rate_rep_pct) +
      '</td><td class="r">' + fs(r.mkt) + '</td><td class="r' + (r.acq == null ? " na" : "") + '">' + fs(r.acq) + '</td><td class="r b">' + f0(r.end) + "</td>" +
      '<td><a class="hint" style="color:var(--acc)" href="' + esc(r.url) + '" target="_blank" rel="noopener noreferrer">IR ' + EXT + "</a></td></tr>").join("");
    const ctb = rows.filter(r => !r.missing).map(r => '<tr class="' + (r.month === L.month ? "latest" : "") + '"><td class="sl b">' + ml(r.month) + "</td>" + cats.map(c => { const x = r.categories[c]; return '<td class="r ' + cl(x && x.net) + '">' + fs(x ? x.net : null) + "</td>"; }).join("") + '<td class="r b ' + cl(r.net) + '">' + fs(r.net) + "</td></tr>").join("");
    const blanks = A.filter(r => r.missing).map(r => ml(r.month));
    el.innerHTML = '<h2>Monthly net flows &amp; organic growth <span class="hint">WisdomTree monthly metrics releases · ' + ml(D.coverage.from) + " → " + ml(D.coverage.to) + " · ETP + tokenized AUM, ex-Ceres private</span></h2>" +
      '<h3 style="margin:6px 0 10px">' + ml(L.month) + ' <span class="hint">released ' + esc(L.release_date || "n/a") + " · latest month</span></h3>" +
      '<div class="kpis sec">' +
      card("Net flows, " + ml(L.month), '<span class="' + cl(L.net) + '">' + fs(L.net) + "</span>", '<span class="flat">6M avg ' + fs(L.t6_net) + '</span> <span class="' + cl(dNF) + '">' + (dNF == null ? "" : fs(dNF) + " vs avg") + "</span>") +
      card("Organic growth, ann.*", '<span class="' + cl(L.og_ann_pct) + '">' + fp(L.og_ann_pct) + "</span>", '<span class="flat">WT-reported rate ' + fp(L.ann_rate_rep_pct) + "</span>") +
      card("Trailing 6M avg organic growth*", '<span class="' + cl(L.t6_og_pct) + '">' + fp(L.t6_og_pct) + "</span>", '<span class="' + cl(dOG) + '">' + (dOG == null ? "n/a" : (dOG >= 0 ? "+" : "−") + Math.abs(dOG).toFixed(1) + " pp") + '</span> <span class="flat">latest vs 6M avg</span>') +
      card("YTD net flows", '<span class="' + cl(L.ytd_net) + '">' + fs(L.ytd_net) + "</span>", '<span class="flat">through ' + ml(L.month) + "</span>") +
      card("Ending AUM (ETP + tokenized)", f0(L.end), '<span class="flat">from ' + f0(L.beg) + " · market " + fs(L.mkt) + "</span>") + "</div>" +
      '<div class="panels c2"><div class="panel"><h4>Monthly net flows ($M), last 12 months · latest highlighted · line = trailing 6M avg</h4><div class="cv"><canvas id="wtmfa"></canvas></div></div>' +
      '<div class="panel"><h4>Organic growth, annualized (%) · line = trailing 6M avg</h4><div class="cv"><canvas id="wtmfb"></canvas></div></div></div>' +
      '<div class="qbar" style="margin-top:18px"><div class="gtg"><div class="seg"><button data-wtall="0" class="' + (all ? "" : "on") + '">Last 12 months</button><button data-wtall="1" class="' + (all ? "on" : "") + '">All ' + A.length + " months</button></div></div>" +
      '<div class="qdl"><button class="btn" id="wtmfcsv">CSV</button>' + (INLINE ? "" : '<a class="btn" href="data/company-WT-monthly-flows.xlsx" download>Excel</a>') + "</div></div>" +
      '<div class="qwrap"><table class="sumtbl qtbl mftbl wtmf"><thead><tr><th class="sl">Month <span class="hint">release date</span></th><th class="r">Beginning AUM</th><th class="r">Net flows</th><th class="r">Organic growth, ann.*</th><th class="r">6M avg organic growth*</th><th class="r">6M avg net flows*</th><th class="r">WT-reported ann. flow rate</th><th class="r">Market move</th><th class="r">Acquired AUM</th><th class="r">Ending AUM</th><th>Source</th></tr></thead><tbody>' + tb + "</tbody></table></div>" +
      '<details style="margin-top:8px"><summary class="hint" style="cursor:pointer">Net flows by asset class (as reported)</summary><div class="qwrap"><table class="sumtbl qtbl mftbl wtmf"><thead><tr><th class="sl">Month</th>' + cats.map(c => '<th class="r">' + esc(c) + "</th>").join("") + '<th class="r">Total</th></tr></thead><tbody>' + ctb + "</tbody></table></div></details>" +
      D.notes.map(x => '<div class="pnote">' + esc(x) + "</div>").join("") +
      '<div class="pnote">* Derived, not reported: organic growth = net flows ÷ beginning-of-month AUM × 12; 6M averages = simple mean of the latest 6 monthly values (blank unless all 6 months are disclosed). – = not shown in the release (e.g. no acquisition that month). ' +
      (blanks.length ? "Blank months (no release found, left blank rather than estimated): " + blanks.join(", ") + ". " : "No blank months in coverage. ") + (D.coverage.pending && D.coverage.pending.length ? "Awaiting release: " + D.coverage.pending.map(ml).join(", ") + ". " : "") +
      "Updates automatically when WisdomTree posts a new monthly release (weekday refresh). Built " + esc(D.generated) + " UTC." + (D.warnings && D.warnings.length ? " Warnings: " + esc(D.warnings.join("; ")) : "") + "</div>";
    el.querySelectorAll("[data-wtall]").forEach(b => b.onclick = () => { localStorage.setItem("wt-mf-all", b.dataset.wtall); wtMonthlyFlows(); });
    document.getElementById("wtmfcsv").onclick = () => {
      const q = v => { v = v == null ? "" : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
      const hdr = ["Month", "Release date", "Beginning AUM ($M)", "Net flows ($M)", "Organic growth % ann. (derived)", "Trailing 6M avg organic growth % (derived)", "Trailing 6M avg net flows $M (derived)", "WT-reported annualized flow rate %", "Market move ($M)", "Acquired AUM ($M)", "Ending AUM ($M)", "Average AUM ($M)"].concat(cats.map(c => c + " net flows ($M)"), ["Source", "Checks / blank reason"]);
      const body = A.slice().reverse().map(r => r.missing ? [r.month].concat(Array(hdr.length - 3).fill(""), ["", r.missing]) : [r.month, r.release_date, r.beg, r.net, r.og_ann_pct, r.t6_og_pct, r.t6_net, r.ann_rate_rep_pct, r.mkt, r.acq, r.end, r.avg].concat(cats.map(c => r.categories[c] ? r.categories[c].net : ""), [r.url, (r.checks || []).join("; ")]));
      const blob = new Blob([[hdr].concat(body).map(r => r.map(q).join(",")).concat(["", ...D.notes.map(q)]).join("\r\n")], { type: "text/csv" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "WT-monthly-flows.csv"; document.body.appendChild(a); a.click(); a.remove();
    };
    ["wtmfa", "wtmfb"].forEach(id => { const o = charts.find(c => c.canvas && c.canvas.id === id); if (o) { o.destroy(); charts = charts.filter(c => c !== o); } });
    const g = { color: "#1f2a37" }, tk = { color: "#8b9bb0" }, W = last12, lab = W.map(r => ml(r.month));
    const bc = (r, v) => r.month === L.month ? "#e3b341" : v < 0 ? "#f85149c0" : COLORS[0] + "c0";
    const mk = (id, key, avg, fmt) => charts.push(new Chart(document.getElementById(id), { type: "bar", data: { labels: lab, datasets: [
      { type: "bar", label: key === "net" ? "Net flows" : "Organic growth, ann.", data: W.map(r => r.missing ? null : r[key]), backgroundColor: W.map(r => bc(r, r[key])), borderColor: W.map(r => r.month === L.month ? "#ffffff" : "transparent"), borderWidth: W.map(r => r.month === L.month ? 1.5 : 0), order: 1 },
      { type: "line", label: "Trailing 6M avg", data: W.map(r => r.missing ? null : r[avg]), borderColor: "#e6edf3", borderWidth: 1.5, pointRadius: 1.5, order: 0, spanGaps: false }] },
      options: { animation: false, maintainAspectRatio: false, interaction: { mode: "index", intersect: false },
        scales: { x: { grid: g, ticks: Object.assign({ maxTicksLimit: 12, maxRotation: 0, autoSkip: true }, tk) }, y: { grid: g, ticks: tk } },
        plugins: { legend: { labels: { color: "#e6edf3", boxWidth: 12 } }, tooltip: { callbacks: { label: it => it.dataset.label + ": " + fmt(it.parsed.y) } } } } }));
    mk("wtmfa", "net", "t6_net", fs); mk("wtmfb", "og_ann_pct", "t6_og_pct", fp);
  }

  // ---- WT earnings power (data/wt_earnings_power.json, built by companies/nowcast/wt_earnings_power.py) ----
  async function wtEarningsPower(R) {
    const N = await load("wt_earnings_power"), el = document.getElementById("wtw"); if (!el) return;
    const A = N.aum, C = N.changes, EP = N.earnings_power, B = N.base, AD = N.assumptions_default, S = N.scenarios, CV = N.convertibles;
    const L = R[R.length - 1];
    const ls = (k, def) => { const v = localStorage.getItem(k); return v == null || v === "" ? def : +v; };
    const yieldBps = ls("wt-yield-bps", AD.rev_yield * 10000);
    const incr = ls("wt-incr", AD.incr_op_margin);
    const tax = ls("wt-tax", AD.tax_rate);
    const shares = ls("wt-shares", AD.diluted_shares_m);
    const nonop = ls("wt-nonop", AD.nonop_annual_m);
    const aumBasis = localStorage.getItem("wt-aum-basis") || AD.aum_basis;
    const aumBn = aumBasis === "etp_onchain_bn" ? A.etp_onchain_bn : A.company_bn;
    const yld = yieldBps / 10000;
    const baseRev = B.rev_q_m * 4, baseOp = B.adj_op_q_m * 4;
    const rev = aumBn * 1000 * yld;
    const op = baseOp + incr * (rev - baseRev);
    const pretax = op + nonop;
    const ni = pretax * (1 - tax);
    const eps = ni / shares;
    const sg = v => (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(2) + "%";
    const cls = v => v > 0 ? "pos" : v < 0 ? "neg" : "flat";
    const m1 = v => "$" + v.toLocaleString(undefined, { maximumFractionDigits: 1, minimumFractionDigits: 1 }) + "M";
    const bn = v => "$" + (+v).toFixed(2) + "bn";
    const e2 = v => "$" + (+v).toFixed(2);
    const card = (t, v, d) => '<div class="kpi"><div class="t">' + t + '</div><div class="v">' + v + '</div><div class="d">' + d + "</div></div>";
    const chgLine = (label, o) => !o || o.pct == null ? "" : '<div class="ctk"><span>' + label + '</span><b class="' + cls(o.pct) + '">' + sg(o.pct) + '</b><i class="flat">from ' + esc(o.from || "") + "</i></div>";
    const stale = N.stale ? '<div class="pnote" style="border-color:#f85149">AUM as-of ' + esc(N.asof) + " is " + N.stale_days + " days old — IR workbook may not have updated yet. Earnings power still uses this latest published print.</div>" : "";
    const catRows = Object.keys(A.categories_bn || {}).map(k => '<tr><td class="sl">' + esc(k) + '</td><td class="r">' + bn(A.categories_bn[k]) + "</td></tr>").join("");
    const scenRows = S.map(s => '<tr><td class="sl">' + esc(s.label) + '</td><td class="r">' + bn(s.aum_bn) + '</td><td class="r">' + s.shares_m.toFixed(1) + 'M</td><td class="r">' + (s.incr_margin * 100).toFixed(0) + '%</td><td class="r">' + m1(s.rev_annual_m) + '</td><td class="r">' + m1(s.op_income_annual_m) + '</td><td class="r">' + e2(s.eps) + "</td></tr>").join("");
    const wk = (N.weekly || []).slice().reverse().slice(0, 12).map(w => '<tr><td class="sl">' + esc(w.date) + '</td><td class="r">' + bn(w.aum_bn) + "</td></tr>").join("");
    el.innerHTML = '<h2>Weekly AUM &amp; earnings power <span class="hint">IR daily AUM through ' + esc(N.asof) + " · private AUM lagged to " + esc(A.private_asof) + "</span></h2>" + stale +
      '<div class="kpis sec">' +
      card("ETP + Onchain AUM (IR)", bn(A.etp_onchain_bn), '<span class="flat">excludes Ceres private</span>') +
      card("Company AUM (incl. private)", bn(A.company_bn), '<span class="flat">+ $' + A.private_lagged_bn.toFixed(2) + "bn private @ " + esc(A.private_asof) + "</span>") +
      card("WoW / 4W change (ETP)", (C.wow && C.wow.pct != null ? '<span class="' + cls(C.wow.pct) + '">' + sg(C.wow.pct) + "</span>" : "n/a"), '<span class="flat">4W ' + (C.w4 && C.w4.pct != null ? sg(C.w4.pct) : "n/a") + "</span>") +
      card("QTD / YTD (ETP)", (C.qtd && C.qtd.pct != null ? '<span class="' + cls(C.qtd.pct) + '">' + sg(C.qtd.pct) + "</span>" : "n/a"), '<span class="flat">YTD ' + (C.ytd && C.ytd.pct != null ? sg(C.ytd.pct) : "n/a") + "</span>") +
      card("Annualized EPS power", e2(eps), '<span class="flat">at ' + bn(aumBn) + " · not quarterly EPS</span>") +
      card("Annualized rev / op. income", m1(rev), '<span class="flat">' + m1(op) + " op. · margin " + (op / rev * 100).toFixed(1) + "%</span>") +
      "</div>" +
      '<div class="ctks" style="margin:8px 0 18px">' + chgLine("1D", C.d1) + chgLine("≈1W (5 sessions)", C.d5_approx_1w) + chgLine("≈4W (20 sessions)", C.d20_approx_4w) + "</div>" +
      '<div class="panels c2"><div class="panel"><h4>Weekly ETP/Onchain AUM ($bn)</h4><div class="cv"><canvas id="wta"></canvas></div></div>' +
      '<div class="panel"><h4>Monthly ETP/Onchain AUM ($bn, long history)</h4><div class="cv"><canvas id="wtm"></canvas></div></div></div>' +
      '<h3 style="margin-top:22px">Earnings-power assumptions <span class="hint">editable; saved in this browser · base = ' + esc(B.label) + "</span></h3>" +
      '<div class="qwrap"><table class="sumtbl qtbl"><thead><tr><th class="sl">Assumption</th><th class="r">Value</th><th class="sl">Notes</th></tr></thead><tbody>' +
      '<tr><td class="sl">AUM basis</td><td class="r"><select id="wtbasis"><option value="company_bn"' + (aumBasis === "company_bn" ? " selected" : "") + '>Company (ETP + lagged private)</option><option value="etp_onchain_bn"' + (aumBasis === "etp_onchain_bn" ? " selected" : "") + '>ETP/Onchain only (IR sheet)</option></select></td><td class="hint">Private AUM is only reported quarterly</td></tr>' +
      '<tr><td class="sl">Revenue yield (bps)</td><td class="r"><input id="wtyield" type="number" step="0.1" value="' + yieldBps.toFixed(1) + '" style="width:90px"></td><td class="hint">Q3\'26 effective = ' + (B.rev_yield * 10000).toFixed(1) + " bps (= adj. rev × 4 / avg AUM)</td></tr>" +
      '<tr><td class="sl">Incremental op. margin</td><td class="r"><input id="wtincr" type="number" step="0.05" min="0" max="1" value="' + incr + '" style="width:90px"></td><td class="hint">Applied only to revenue vs Q3\'26 annualized base (' + m1(baseRev) + ")</td></tr>" +
      '<tr><td class="sl">Non-operating net ($M / yr)</td><td class="r"><input id="wtnonop" type="number" step="0.1" value="' + nonop + '" style="width:90px"></td><td class="hint">Q3\'26 adj. pretax − adj. op. income, ×4 = ' + B.nonop_annual_m.toFixed(1) + "</td></tr>" +
      '<tr><td class="sl">Tax rate</td><td class="r"><input id="wttax" type="number" step="0.001" value="' + tax + '" style="width:90px"></td><td class="hint">Q3\'26 adjusted effective tax rate 24.7%</td></tr>' +
      '<tr><td class="sl">Diluted shares (M)</td><td class="r"><input id="wtsh" type="number" step="0.1" value="' + shares + '" style="width:90px"></td><td class="hint">Q3\'26 weighted avg diluted ' + B.diluted_shares_m + "M; see convert scenarios below</td></tr>" +
      '<tr><td class="sl b">Annualized earnings power</td><td class="r b">' + e2(eps) + '</td><td class="hint">' + m1(rev) + " rev · " + m1(op) + " op. income · " + m1(ni) + " NI</td></tr>" +
      "</tbody></table></div>" +
      '<div class="pnote"><b>Annualized earnings power at current AUM</b> — not quarterly EPS and not formal guidance. Revenue = current AUM × yield. Operating income = Q3\'26 annualized adj. operating income (' + m1(baseOp) + ") + incremental margin × (revenue − Q3\'26 annualized revenue). Non-op and tax held flat at the Q3\'26 adjusted run-rate unless you change them. Source: <a style=\"color:var(--acc)\" href=\"" + esc(B.src) + "\" target=\"_blank\" rel=\"noopener\">8-K Ex. 99.1</a>.</div>" +
      '<h3 style="margin-top:22px">Scenario table <span class="hint">same yield/tax/non-op as Q3\'26 defaults; not live-linked to the inputs above</span></h3>' +
      '<div class="qwrap"><table class="sumtbl qtbl"><thead><tr><th class="sl">Scenario</th><th class="r">AUM</th><th class="r">Shares</th><th class="r">Incr. margin</th><th class="r">Rev (ann.)</th><th class="r">Op. income</th><th class="r">EPS power</th></tr></thead><tbody>' + scenRows + "</tbody></table></div>" +
      '<div class="pnote">Convertible dilution: ' + esc(CV.note) + " Approx adds: +" + CV.normal_convert_add_m + "M shares at normal conversion rates, +" + CV.max_makewhole_add_m + "M at make-whole maximum rates.</div>" +
      '<div class="panels c2" style="margin-top:18px"><div class="panel"><h4>AUM by category @ ' + esc(N.asof) + ' ($bn)</h4><div class="qwrap"><table class="sumtbl qtbl"><thead><tr><th class="sl">Category</th><th class="r">AUM</th></tr></thead><tbody>' + catRows +
      '<tr><td class="sl">WT-US / Europe / Onchain</td><td class="r">' + bn(A.divisions.us) + " / " + bn(A.divisions.europe) + " / " + bn(A.divisions.onchain) + "</td></tr></tbody></table></div></div>" +
      '<div class="panel"><h4>Recent week-ending AUM</h4><div class="qwrap"><table class="sumtbl qtbl"><thead><tr><th class="sl">Week-ending</th><th class="r">ETP/Onchain</th></tr></thead><tbody>' + wk + "</tbody></table></div></div></div>" +
      '<div class="pnote">Coverage: daily IR sheet ' + esc(N.coverage.daily_from) + " → " + esc(N.coverage.daily_to) + " (" + N.coverage.daily_n + " sessions); weekly = last print each ISO week (" + N.coverage.weekly_n + "). Monthly history " + N.coverage.monthly_n + " months. Workbook: <a style=\"color:var(--acc)\" href=\"" + esc(N.source_aum) + "\" target=\"_blank\" rel=\"noopener\">Historical ETF AUM</a>. Built " + esc(N.generated) + "." + (N.warnings && N.warnings.length ? " Warnings: " + esc(N.warnings.join("; ")) : "") + "</div>";
    const bind = (id, key, reload) => { const i = document.getElementById(id); if (!i) return;
      i.onchange = () => { if (i.tagName === "SELECT") localStorage.setItem(key, i.value); else i.value === "" ? localStorage.removeItem(key) : localStorage.setItem(key, i.value); if (reload !== false) route(); }; };
    bind("wtbasis", "wt-aum-basis"); bind("wtyield", "wt-yield-bps"); bind("wtincr", "wt-incr"); bind("wtnonop", "wt-nonop"); bind("wttax", "wt-tax"); bind("wtsh", "wt-shares");
    const g = { color: "#1f2a37" }, tk = { color: "#8b9bb0" };
    const W = N.weekly || [], M = N.monthly || [];
    charts.push(new Chart(document.getElementById("wta"), { type: "line", data: { labels: W.map(w => w.date.slice(5)), datasets: [
      { label: "Week-ending AUM", data: W.map(w => w.aum_bn), borderColor: COLORS[0], borderWidth: 2, pointRadius: 2 },
      { label: L.q + " end (co.)", data: W.map(() => L.aum_end), borderColor: "#8b9bb0", borderWidth: 1, pointRadius: 0 }] },
      options: { animation: false, maintainAspectRatio: false, interaction: { mode: "index", intersect: false }, scales: { x: { grid: g, ticks: Object.assign({ maxTicksLimit: 8, maxRotation: 0 }, tk) }, y: { grid: g, ticks: tk } },
        plugins: { legend: { labels: { color: "#e6edf3", boxWidth: 12 } } } } }));
    charts.push(new Chart(document.getElementById("wtm"), { type: "line", data: { labels: M.map(w => w.month), datasets: [
      { label: "Month-end AUM", data: M.map(w => w.aum_bn), borderColor: COLORS[1], borderWidth: 2, pointRadius: 0 }] },
      options: { animation: false, maintainAspectRatio: false, interaction: { mode: "index", intersect: false }, scales: { x: { grid: g, ticks: Object.assign({ maxTicksLimit: 8, maxRotation: 0 }, tk) }, y: { grid: g, ticks: tk } },
        plugins: { legend: { display: false } } } }));
  }


  // ---- Lenders vs. Pipes: 3-Month Rolling Spread & Turn Signal (data/lenders-pipes.json, built by lenders_pipes.py) ----
  async function lendersPipes(area) {
    const D = await load("lenders-pipes");
    document.title = area.title + " · Research Hub";
    stamp.textContent = "Data last updated " + fmtTime(D.generated.replace(" ", "T") + ":00Z") + " · prices through " + fmtDate(D.asof) + (D.latest_is_intraday ? " (intraday)" : " close");

    const fdt = s => new Date(s + "T00:00:00Z").toLocaleString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });
    const pc = (v, d) => v == null ? "–" : (v < 0 ? "−" : v > 0 ? "+" : "") + Math.abs(v).toFixed(d == null ? 1 : d) + "%";
    const pp = (v, d) => v == null ? "–" : (v < 0 ? "−" : v > 0 ? "+" : "") + Math.abs(v).toFixed(d == null ? 1 : d) + " pp";
    const sc = v => v == null ? "" : v < 0 ? " neg" : v > 0 ? " pos" : "";
    const ord = n => { n = Math.round(n); const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };

    const dates = D.dates, n = dates.length, win = D.rolling_days || 63;
    const dispStart = D.display_start || "2000-01-01";
    const dispIdx = Math.max(0, dates.findIndex(d => d >= dispStart));
    const curYear = parseInt(D.asof.slice(0, 4), 10);

    const allMeta = { lenders: D.baskets.lenders, pipes: D.baskets.pipes };
    const dailyRet = {};
    for (const sym of Object.keys(D.prices)) {
      const obj = D.prices[sym], s = obj.s, p = obj.p;
      const r = new Float64Array(n);
      r.fill(NaN);
      for (let k = 1; k < p.length; k++) {
        const p0 = p[k - 1], p1 = p[k];
        if (p0 != null && p1 != null && p0 > 0) r[s + k] = p1 / p0 - 1;
      }
      dailyRet[sym] = r;
    }

    const defaultL = allMeta.lenders.map(x => x.ticker);
    const defaultP = allMeta.pipes.map(x => x.ticker);
    const bidL = ["JPM", "BAC", "WFC", "KEY", "FHN", "ZION", "AXP", "COF", "SYF"].filter(t => dailyRet[t]);
    const bidP = ["CME", "ICE", "NDAQ", "V", "MA", "SPGI", "MCO", "FICO"].filter(t => dailyRet[t]);

    let activeL = new Set(defaultL);
    let activeP = new Set(defaultP);
    let lpRange = "Max";
    let sigFilter = "all";
    let sigCut = "all";
    let lastCalc = null;

    function buildIndex(syms) {
      const idx = new Float64Array(n);
      const cnt = new Int16Array(n);
      idx.fill(NaN);
      const arrs = syms.map(s => dailyRet[s]).filter(Boolean);
      if (!arrs.length) return { idx, cnt };
      let level = 100.0;
      idx[0] = level;
      for (let t = 1; t < n; t++) {
        let sum = 0, c = 0;
        for (let k = 0; k < arrs.length; k++) {
          const v = arrs[k][t];
          if (v === v) { sum += v; c++; }
        }
        if (c > 0) { level *= (1 + sum / c); cnt[t] = c; }
        idx[t] = level;
      }
      return { idx, cnt };
    }

    function tagEpisode(d) {
      if (d >= "2026-09-01") return "2026 Lender Sell-Off";
      if (d >= "2023-03-01" && d <= "2023-07-31") return "2023 SVB / Regional Bank Crisis";
      if (d >= "2020-02-15" && d <= "2020-08-31") return "2020 COVID Shock";
      if (d >= "2018-10-01" && d <= "2019-02-28") return "2018 Q4 Sell-Off";
      if (d >= "2016-01-01" && d <= "2016-07-31") return "2016 Energy / Rate Scare";
      if (d >= "2011-06-01" && d <= "2012-01-31") return "2011 Euro Sovereign Debt";
      if (d >= "2008-09-01" && d <= "2009-06-30") return "2008–09 Global Financial Crisis";
      if (d >= "2008-01-01" && d < "2008-09-01") return "2008 Bear Stearns / Pre-Lehman";
      if (d >= "2007-06-01" && d < "2008-01-01") return "2007 Subprime Onset";
      if (d >= "2000-01-01" && d <= "2000-06-30") return "2000 Early-Cycle (thin Pipes n)";
      return "Historical sell-off";
    }

    function computeTurnSignal(L, P, sp3m) {
      const sp1m = new Array(n).fill(null);
      for (let t = 21; t < n; t++) {
        if (L.idx[t] > 0 && L.idx[t - 21] > 0 && P.idx[t] > 0 && P.idx[t - 21] > 0 && L.cnt[t] > 0 && P.cnt[t] > 0) {
          sp1m[t] = (L.idx[t] / L.idx[t - 21] - 1) * 100 - (P.idx[t] / P.idx[t - 21] - 1) * 100;
        }
      }
      const ma50 = new Array(n).fill(null);
      for (let t = 49; t < n; t++) {
        let s = 0, ok = true;
        for (let k = t - 49; k <= t; k++) {
          if (sp3m[k] == null) { ok = false; break; }
          s += sp3m[k];
        }
        if (ok) ma50[t] = s / 50;
      }
      const fwdRel = (t, k) => (t + k < n && L.idx[t] > 0 && L.idx[t + k] > 0 && P.idx[t] > 0 && P.idx[t + k] > 0)
        ? (L.idx[t + k] / L.idx[t] - 1) * 100 - (P.idx[t + k] / P.idx[t] - 1) * 100 : null;

      let eState = "none", eSince = null, eArmed = false;
      let cState = "none", cSince = null, cArmed = false;
      let belowStreak = 0, aboveStreak = 0;
      let trough = Infinity, troughDate = null;
      let cTrough = Infinity, cTroughDate = null;
      const signals = [];

      for (let t = dispIdx; t < n; t++) {
        const s3 = sp3m[t], m5 = ma50[t], s1 = sp1m[t];
        if (s3 == null || m5 == null || s1 == null) continue;
        if (s3 < m5) { belowStreak++; aboveStreak = 0; } else { aboveStreak++; belowStreak = 0; }

        // Early warning tracker (unchanged)
        if (eState === "done") {
          if (belowStreak >= 5) {
            eState = "none"; eSince = null; eArmed = true; trough = Infinity; troughDate = null;
            for (let k = t - belowStreak + 1; k <= t; k++) { if (sp3m[k] < trough) { trough = sp3m[k]; troughDate = dates[k]; } }
          }
        } else if (!eArmed) {
          if (belowStreak >= 5) {
            eArmed = true; trough = Infinity; troughDate = null;
            for (let k = t - belowStreak + 1; k <= t; k++) { if (sp3m[k] < trough) { trough = sp3m[k]; troughDate = dates[k]; } }
          }
        } else {
          if (eState === "early" && s3 < m5 && s3 < trough) { eState = "none"; eSince = null; }
          if (s3 < trough) { trough = s3; troughDate = dates[t]; }
          if (aboveStreak >= 5) { eState = "done"; eArmed = false; }
          else if (eState === "none" && s1 > 0 && (s3 - trough) >= 10.0) {
            eState = "early"; eSince = dates[t];
            signals.push({
              level: "early", idx: t, date: dates[t], sp3m: s3, ma50: m5, sp1m: s1,
              offTrough: s3 - trough, trough, troughDate,
              fwd1m: fwdRel(t, 21), fwd3m: fwdRel(t, 63), fwd6m: fwdRel(t, 126)
            });
          }
        }

        // Confirmed tracker (tightened: >MA50 for 5d AND cycle trough <= -15 pp)
        if (cState === "confirmed") {
          if (belowStreak >= 5) {
            cState = "none"; cSince = null; cArmed = true; cTrough = Infinity; cTroughDate = null;
            for (let k = t - belowStreak + 1; k <= t; k++) { if (sp3m[k] < cTrough) { cTrough = sp3m[k]; cTroughDate = dates[k]; } }
          }
        } else if (!cArmed) {
          if (belowStreak >= 5) {
            cArmed = true; cTrough = Infinity; cTroughDate = null;
            for (let k = t - belowStreak + 1; k <= t; k++) { if (sp3m[k] < cTrough) { cTrough = sp3m[k]; cTroughDate = dates[k]; } }
          }
        } else {
          if (s3 < cTrough) { cTrough = s3; cTroughDate = dates[t]; }
          if (aboveStreak >= 5 && cTrough <= -15.0) {
            cState = "confirmed"; cSince = dates[t]; cArmed = false;
            signals.push({
              level: "confirmed", idx: t, date: dates[t], sp3m: s3, ma50: m5, sp1m: s1,
              offTrough: s3 - cTrough, trough: cTrough, troughDate: cTroughDate,
              fwd1m: fwdRel(t, 21), fwd3m: fwdRel(t, 63), fwd6m: fwdRel(t, 126)
            });
          }
        }
      }

      const summarize = sub => {
        const st = vals => {
          if (!vals.length) return { n: 0, med: null, avg: null, hit: null };
          const s = vals.slice().sort((a, b) => a - b);
          const med = s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
          return { n: s.length, med, avg: s.reduce((a, b) => a + b, 0) / s.length, hit: 100 * s.filter(v => v > 0).length / s.length };
        };
        const v1 = sub.map(x => x.fwd1m).filter(v => v != null);
        const v3 = sub.map(x => x.fwd3m).filter(v => v != null);
        const v6 = sub.map(x => x.fwd6m).filter(v => v != null);
        return {
          count: sub.length,
          f1m: st(v1), f3m: st(v3), f6m: st(v6),
          false3m: v3.length ? 100 * v3.filter(v => v < 0).length / v3.length : null
        };
      };

      const state = cState === "confirmed" ? "confirmed" : (eState === "early" ? "early" : "none");
      const since = cState === "confirmed" ? cSince : (eState === "early" ? eSince : null);
      const last = n - 1;
      const curS3 = sp3m[last], curM5 = ma50[last], curS1 = sp1m[last];
      const actTr = isFinite(cTrough) ? cTrough : (isFinite(trough) ? trough : null);
      const actTrDate = isFinite(cTrough) ? cTroughDate : troughDate;
      const offTr = (curS3 != null && actTr != null) ? (curS3 - actTr) : null;
      return {
        state, since, armed: eArmed || cArmed, ma50, sp1m, signals,
        cond: {
          sp3m: curS3, ma50: curM5, sp1m: curS1, trough: actTr, troughDate: actTrDate, offTrough: offTr,
          aboveStreak, belowStreak,
          rel1mMet: curS1 != null && curS1 > 0,
          offTroughMet: offTr != null && offTr >= 10.0,
          dislocationMet: actTr != null && actTr <= -15.0,
          confirmedMet: state === "confirmed"
        },
        bt: {
          earlyAll: summarize(signals.filter(x => x.level === "early")),
          early2007: summarize(signals.filter(x => x.level === "early" && x.date >= "2007-01-01")),
          confAll: summarize(signals.filter(x => x.level === "confirmed")),
          conf2007: summarize(signals.filter(x => x.level === "confirmed" && x.date >= "2007-01-01"))
        }
      };
    }

    function recompute() {
      const lSyms = defaultL.filter(t => activeL.has(t));
      const pSyms = defaultP.filter(t => activeP.has(t));
      const L = buildIndex(lSyms), P = buildIndex(pSyms);
      const l3m = new Array(n).fill(null), p3m = new Array(n).fill(null), sp3m = new Array(n).fill(null);
      for (let i = win; i < n; i++) {
        if (L.idx[i] === L.idx[i] && L.idx[i - win] > 0 && P.idx[i] === P.idx[i] && P.idx[i - win] > 0 && L.cnt[i] > 0 && P.cnt[i] > 0) {
          l3m[i] = (L.idx[i] / L.idx[i - win] - 1) * 100;
          p3m[i] = (P.idx[i] / P.idx[i - win] - 1) * 100;
          sp3m[i] = l3m[i] - p3m[i];
        }
      }
      const sig = computeTurnSignal(L, P, sp3m);

      const validAll = [], valid2007 = [];
      for (let i = dispIdx; i < n; i++) {
        if (sp3m[i] != null) {
          validAll.push([sp3m[i], i]);
          if (dates[i] >= "2007-01-01") valid2007.push(sp3m[i]);
        }
      }
      const curSp = sp3m[n - 1], curL = l3m[n - 1], curP = p3m[n - 1];
      const pctAll = curSp != null && validAll.length ? 100 * validAll.filter(x => x[0] <= curSp).length / validAll.length : null;
      const rankAll = curSp != null && validAll.length ? validAll.filter(x => x[0] < curSp).length + 1 : null;
      const pct2007 = curSp != null && valid2007.length ? 100 * valid2007.filter(v => v <= curSp).length / valid2007.length : null;

      let dec18 = null;
      for (let i = n - 1; i >= 0; i--) {
        if (dates[i] <= "2026-12-18" && sp3m[i] != null) {
          dec18 = { date: dates[i], l: l3m[i], p: p3m[i], sp: sp3m[i] };
          break;
        }
      }

      const sorted = validAll.slice().sort((a, b) => a[0] - b[0]);
      const episodes = [];
      for (const [val, idx] of sorted) {
        if (episodes.every(e => Math.abs(idx - e.idx) >= 126)) {
          episodes.push({
            idx, date: dates[idx], label: tagEpisode(dates[idx]),
            sp: val, l: l3m[idx], p: p3m[idx], nl: L.cnt[idx], np: P.cnt[idx],
            isCurrent: dates[idx].startsWith(String(curYear))
          });
          if (episodes.length >= 10) break;
        }
      }

      const yrLast = {};
      for (let i = 0; i < n; i++) yrLast[parseInt(dates[i].slice(0, 4), 10)] = i;
      const calYears = [];
      for (let y = parseInt(dispStart.slice(0, 4), 10); y <= curYear; y++) {
        const pi = yrLast[y - 1], ei = yrLast[y];
        if (pi != null && ei != null && L.idx[pi] > 0 && P.idx[pi] > 0 && L.cnt[ei] > 0 && P.cnt[ei] > 0) {
          const lr = (L.idx[ei] / L.idx[pi] - 1) * 100;
          const pr = (P.idx[ei] / P.idx[pi] - 1) * 100;
          calYears.push({ year: y, ytd: y === curYear, l: lr, p: pr, gap: lr - pr });
        }
      }
      const prevYrI = yrLast[curYear - 1];
      const ytdDates = [], ytdL = [], ytdP = [];
      if (prevYrI != null && L.idx[prevYrI] > 0 && P.idx[prevYrI] > 0) {
        for (let i = prevYrI; i < n; i++) {
          ytdDates.push(dates[i]);
          ytdL.push((L.idx[i] / L.idx[prevYrI] - 1) * 100);
          ytdP.push((P.idx[i] / P.idx[prevYrI] - 1) * 100);
        }
      }
      const ytdRow = calYears.find(c => c.year === curYear) || null;
      const ytdRank = ytdRow ? calYears.filter(c => c.gap < ytdRow.gap).length + 1 : null;

      return {
        lSyms, pSyms, L, P, l3m, p3m, sp3m, sig, curSp, curL, curP,
        pctAll, rankAll, nObs: validAll.length, pct2007, dec18,
        episodes, calYears, ytdDates, ytdL, ytdP, ytdRow, ytdRank
      };
    }

    const bidUrl = "https://readbid.substack.com/p/the-great-lender-sell-off-of-2026";
    const bidUrl2 = "https://readbid.substack.com/p/the-2-dataexchange-stocks-i-own-the";
    const srcHtml = 'Yahoo Finance daily dividend- and split-adjusted closes · inspired by <a href="' + bidUrl + '" target="_blank" rel="noopener noreferrer">Bid on Substack</a>';

    app.innerHTML =
      '<h1>Lenders vs. Pipes: 3-Month Return Spread</h1>' +
      '<p class="sub">Trailing 3-month (' + win + ' trading days) equal-weight total return spread between US <b>Lenders</b> (large/regional banks &amp; consumer finance) and <b>Pipes</b> (exchanges, payment networks &amp; data providers), back to 2000, with a two-level <b>Lender Turn</b> regime signal. All returns, spreads, percentiles, signals and backtests are calculations (calc). Toggle any constituent below to recompute live, or edit <code>' + esc(D.config_path) + '</code> to change the default baskets.</p>' +
      '<div id="lp-sig-banner"></div>' +
      '<div class="kpis sec" id="lp-kpis"></div>' +
      '<div class="lp-bar">' +
        '<div class="lp-presets">' +
          '<button class="btn sm" id="lp-def">Default (' + defaultL.length + 'L / ' + defaultP.length + 'P)</button>' +
          '<button class="btn sm" id="lp-bid">Bid&apos;s 17 Named (' + bidL.length + 'L / ' + bidP.length + 'P)</button>' +
          '<span class="lp-pill" id="lp-status"></span>' +
        '</div>' +
        '<div class="seg" id="lp-rng">' +
          '<button data-r="3Y">3Y</button><button data-r="10Y">10Y</button><button data-r="2007">Since 2007</button><button data-r="Max" class="on">Max (2000+)</button>' +
        '</div>' +
      '</div>' +
      '<h2>Rolling 3-month spread &amp; turn signals <span class="hint">' + win + '-trading-day spread (pp) · amber dashed = 50D MA · markers = Early warning / Confirmed turns (calc)</span></h2>' +
      '<div class="panel full"><div class="cv" style="height:400px"><canvas id="lp-c1"></canvas></div><div class="src">Source: ' + srcHtml + '. Daily-rebalanced equal-weight total-return baskets and zero-lookahead turn signals (calc).</div></div>' +
      '<h2>Lender turn signal backtest <span class="hint">forward Lenders &minus; Pipes relative return from signal close t, zero lookahead (calc)</span></h2>' +
      '<div class="qwrap"><table class="sumtbl kie" id="lp-bt"><thead><tr><th>Signal level &amp; window</th><th class="r">Signals</th><th class="r">Fwd 1M med / avg (hit%)</th><th class="r">Fwd 3M med / avg (hit%)</th><th class="r">Fwd 6M med / avg (hit%)</th><th class="r">False @ 3M</th></tr></thead><tbody></tbody></table></div>' +
      '<div class="qbar" style="margin-top:12px"><div class="gtg"><span class="glab">Level</span><div class="seg" id="lp-sf"><button data-f="all" class="on">All</button><button data-f="early">Early warning</button><button data-f="confirmed">Confirmed</button></div><span class="glab">Window</span><div class="seg" id="lp-sc"><button data-c="all" class="on">2000+</button><button data-c="2007">2007+</button></div></div><div class="qdl"><button class="btn sm" id="lp-sig-csv">Download signals CSV</button></div></div>' +
      '<div class="qwrap lp-sig-scroll"><table class="sumtbl kie" id="lp-sigs"><thead><tr><th>Date</th><th>Level</th><th class="r">3M Spread</th><th class="r">50D MA</th><th class="r">1M Rel</th><th class="r">Off Trough</th><th class="r">Fwd 1M (calc)</th><th class="r">Fwd 3M (calc)</th><th class="r">Fwd 6M (calc)</th></tr></thead><tbody></tbody></table></div>' +
      '<h2>Most extreme 3-month sell-off episodes <span class="hint">deepest non-overlapping troughs (&ge;126 trading days apart) since 2000 (calc)</span></h2>' +
      '<div class="qbar"><div class="gtg"></div><div class="qdl"><button class="btn sm" id="lp-csv">Download daily 3M CSV</button></div></div>' +
      '<div class="qwrap"><table class="sumtbl kie" id="lp-ep"><thead><tr><th class="r">Rank</th><th>Trough date</th><th>Episode</th><th class="r">3M Spread (calc)</th><th class="r">Lenders 3M (calc)</th><th class="r">Pipes 3M (calc)</th><th class="r">Active (L / P)</th></tr></thead><tbody></tbody></table></div>' +
      '<h2>YTD ' + curYear + ' &amp; calendar-year gap history <span class="hint">secondary view tying back to annual performance · equal-weight total returns (calc)</span></h2>' +
      '<div class="lp-grid2">' +
        '<div class="panel"><h3 style="margin:0 0 8px;font-size:14px">YTD ' + curYear + ' cumulative performance <span class="hint">rebased to 0% at prior year-end</span></h3><div class="cv" style="height:300px"><canvas id="lp-c2"></canvas></div></div>' +
        '<div class="panel"><h3 style="margin:0 0 8px;font-size:14px">Calendar-year gap: Lenders &minus; Pipes <span class="hint">2000–' + curYear + ' (pp, calc)</span></h3><div class="cv" style="height:300px"><canvas id="lp-c3"></canvas></div></div>' +
      '</div>' +
      '<h2>Basket constituents <span class="hint">uncheck any ticker to exclude it and recompute all charts, signals &amp; stats live in the browser</span></h2>' +
      '<div class="lp-grid2" id="lp-const"></div>' +
      '<h2>Methodology &amp; attribution</h2>' +
      '<div class="panel full"><div class="pnote" style="margin-top:0">' +
        '<b>Credit &amp; tie-back to Bid:</b> Inspired by <a href="' + bidUrl + '" target="_blank" rel="noopener noreferrer">Bid&apos;s "The Great Lender Sell-Off of 2026"</a> (Substack, Dec 23, 2026; see also Bid&apos;s <a href="' + bidUrl2 + '" target="_blank" rel="noopener noreferrer">earlier financials universe post</a>). Bid reported that as of Dec 18, 2026, Lenders were down ~15% and Pipes up ~14% over the prior 3 months (~29 pp gap, wider than all but 6 of 989 weeks since 2007). Because Bid&apos;s full ~137-name lender universe is behind a paywall, this page uses a transparent, customizable liquid US-listed proxy (' + defaultL.length + ' Lenders, ' + defaultP.length + ' Pipes) plus a one-click preset for the 17 example tickers Bid named.<br><br>' +
        '<b>Lender turn signal rules (calc, zero lookahead):</b> Two-level regime turn indicator evaluated on each close <i>t</i>:<br>' +
        '&bull; <b>Early warning:</b> 21-trading-day (1M) Lenders &minus; Pipes relative return &gt; 0 <i>and</i> the 63-day (3M) spread is at least +10.0 pp above its cycle trough (defined as the running minimum 3M spread during the current below-50D-MA stretch since the last reset).<br>' +
        '&bull; <b>Confirmed:</b> 3M spread closes above its own 50-trading-day simple moving average (50D MA) for 5 consecutive trading days, following a prior period below the 50D MA, <i>and</i> the cycle trough reached &le; &minus;15.0 pp (a genuine lender dislocation). <i>Note:</i> an earlier unfiltered version omitted the &le; &minus;15 pp dislocation gate, which triggered on shallow/positive-spread chop and hit only 44% at 3M since 2007.<br>' +
        '&bull; <b>Reset rule (anti-flicker):</b> A Confirmed signal resets back to "No signal" (re-arming the watch cycle) only after 5 consecutive closes below the 50D MA. An unconfirmed Early warning resets if the 3M spread drops back below the 50D MA and sets a new cycle low below its prior trough. Forward 1M (21d), 3M (63d), and 6M (126d) relative returns are measured strictly from close <i>t</i> with no lookahead; incomplete recent windows are omitted from hit rates. Machine-readable current status for alerts is written to <code>data/lenders-pipes-signal.json</code> on every refresh.<br><br>' +
        '<b>Calculation &amp; caveats:</b> Daily dividend- and split-adjusted closes from Yahoo Finance; daily-rebalanced equal-weight total-return indices. (1) <b>American Express (AXP)</b> is placed in Lenders (Consumer Finance) per Bid&apos;s classification; uncheck AXP above to test excluding it. (2) <b>Survivorship bias:</b> Current liquid US-listed stocks omit historically acquired or failed lenders (e.g., Lehman, Bear Stearns, WaMu, SIVB, FRC, DFS), so historical crisis lender drawdowns (2008–09, 2023) are likely understated. (3) <b>Early-2000s Pipes breadth:</b> Only 4 default Pipes (SPGI, MCO, FICO, FDS) traded in 2000 prior to exchange/network IPOs; use "Since 2007" for broader Pipes coverage. (4) <b>Secular Pipes tailwind &amp; sample size:</b> Pipes outperformed Lenders in most years over 2000–2026; gating Confirmed to troughs &le; &minus;15 pp improves 2007+ hit rates (59% at 3M, 53% at 6M) on n=17 dislocations, though out-of-sample 3M outcomes (2017–2026, n=9) still include shallow-negative 3M prints that turned strongly positive by 6M (e.g., Jun 2020).<br><br>' +
        '<b>Customizing permanently:</b> Edit <code>' + esc(D.config_path) + '</code> and re-run <code>python3 lenders_pipes.py</code> (or wait for the weekday GitHub Actions refresh).' +
      '</div></div>';

    function renderSignalTable() {
      const C = lastCalc;
      if (!C) return;
      const list = C.sig.signals.filter(x =>
        (sigFilter === "all" || x.level === sigFilter) &&
        (sigCut === "all" || x.date >= "2007-01-01")
      ).slice().reverse();
      document.querySelector("#lp-sigs tbody").innerHTML = list.map(x =>
        '<tr>' +
          '<td class="b">' + fdt(x.date) + '</td>' +
          '<td><span class="lp-lvl ' + x.level + '">' + (x.level === "early" ? "Early warning" : "Confirmed") + '</span></td>' +
          '<td class="r' + sc(x.sp3m) + '">' + pp(x.sp3m) + '</td>' +
          '<td class="r flat">' + pp(x.ma50) + '</td>' +
          '<td class="r' + sc(x.sp1m) + '">' + pp(x.sp1m) + '</td>' +
          '<td class="r">' + pp(x.offTrough) + '</td>' +
          '<td class="r' + sc(x.fwd1m) + '">' + pp(x.fwd1m) + '</td>' +
          '<td class="r b' + sc(x.fwd3m) + '">' + pp(x.fwd3m) + '</td>' +
          '<td class="r' + sc(x.fwd6m) + '">' + pp(x.fwd6m) + '</td>' +
        '</tr>'
      ).join("") || '<tr><td colspan="9" class="flat">No signals match the current filter.</td></tr>';
    }

    function renderConstituents() {
      const box = document.getElementById("lp-const");
      function renderSide(side, title, list, activeSet) {
        const groups = Array.from(new Set(list.map(x => x.group)));
        const gBtns = groups.map(g => '<button class="lp-gbtn" data-side="' + side + '" data-grp="' + esc(g) + '">' + esc(g) + '</button>').join("") +
          '<button class="lp-gbtn" data-side="' + side + '" data-all="1">All</button>';
        const rows = list.map(x => {
          const on = activeSet.has(x.ticker);
          return '<tr class="' + (on ? "" : "off") + '">' +
            '<td><input type="checkbox" data-side="' + side + '" data-t="' + esc(x.ticker) + '"' + (on ? " checked" : "") + '></td>' +
            '<td><a href="https://finance.yahoo.com/quote/' + encodeURIComponent(x.ticker) + '/" target="_blank" rel="noopener noreferrer">' + esc(x.ticker) + '</a></td>' +
            '<td>' + esc(x.name) + '</td>' +
            '<td class="flat">' + esc(x.group) + '</td>' +
            '<td class="r' + sc(x.ret_3m) + '">' + pc(x.ret_3m) + '</td>' +
            '<td class="r' + sc(x.ret_ytd) + '">' + pc(x.ret_ytd) + '</td>' +
          '</tr>';
        }).join("");
        return '<div class="lp-const"><div class="lp-const-hd"><h3>' + title + ' <span class="hint">(' + activeSet.size + ' / ' + list.length + ' active)</span></h3></div>' +
          '<div class="lp-grp-bar">' + gBtns + '</div>' +
          '<table class="lp-tbl"><thead><tr><th></th><th>Ticker</th><th>Name</th><th>Group</th><th class="r">3M (calc)</th><th class="r">YTD (calc)</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
      }
      box.innerHTML = renderSide("lenders", "Lenders", allMeta.lenders, activeL) + renderSide("pipes", "Pipes", allMeta.pipes, activeP);

      box.querySelectorAll("input[type=checkbox]").forEach(cb => {
        cb.onchange = () => {
          const set = cb.dataset.side === "lenders" ? activeL : activeP;
          if (cb.checked) set.add(cb.dataset.t); else if (set.size > 1) set.delete(cb.dataset.t); else { cb.checked = true; return; }
          cb.closest("tr").classList.toggle("off", !cb.checked);
          updateView();
        };
      });
      box.querySelectorAll(".lp-gbtn").forEach(btn => {
        btn.onclick = () => {
          const side = btn.dataset.side, list = allMeta[side], set = side === "lenders" ? activeL : activeP;
          if (btn.dataset.all) {
            list.forEach(x => set.add(x.ticker));
          } else {
            const gTickers = list.filter(x => x.group === btn.dataset.grp).map(x => x.ticker);
            const allOn = gTickers.every(t => set.has(t));
            if (allOn && set.size > gTickers.length) gTickers.forEach(t => set.delete(t));
            else gTickers.forEach(t => set.add(t));
          }
          renderConstituents();
          updateView();
        };
      });
    }

    function updateView() {
      destroy();
      const C = lastCalc = recompute();
      const isDefault = C.lSyms.length === defaultL.length && C.pSyms.length === defaultP.length;
      const stEl = document.getElementById("lp-status");
      stEl.textContent = (isDefault ? "Default basket: " : "Custom basket: ") + C.lSyms.length + " Lenders · " + C.pSyms.length + " Pipes";
      stEl.className = "lp-pill" + (isDefault ? "" : " custom");

      // Signal status banner
      const S = C.sig, cd = S.cond;
      const sLabel = S.state === "confirmed" ? "Confirmed (since " + fdt(S.since) + ")"
        : S.state === "early" ? "Early warning (since " + fdt(S.since) + ")"
        : "No signal";
      const mark = ok => ok ? "✓ " : "• ";
      document.getElementById("lp-sig-banner").innerHTML =
        '<div class="lp-sig ' + S.state + '">' +
          '<div class="lp-sig-left">' +
            '<span style="font-size:12px;color:var(--mut);font-weight:600;text-transform:uppercase;letter-spacing:.04em">Lender turn signal (calc)</span>' +
            '<span class="lp-sig-badge">' + esc(sLabel) + '</span>' +
          '</div>' +
          '<div class="lp-sig-conds">' +
            '<span class="lp-cond' + (cd.rel1mMet ? " met" : "") + '">' + mark(cd.rel1mMet) + '1M rel: <b>' + pp(cd.sp1m) + '</b> (needs &gt;0)</span>' +
            '<span class="lp-cond' + (cd.offTroughMet ? " met" : "") + '">' + mark(cd.offTroughMet) + 'Off trough: <b>' + pp(cd.offTrough) + '</b>' + (cd.troughDate ? ' from ' + pp(cd.trough) + ' on ' + fdt(cd.troughDate) : '') + ' (needs &ge;+10.0 pp)</span>' +
            '<span class="lp-cond' + (cd.dislocationMet ? " met" : "") + '">' + mark(cd.dislocationMet) + 'Dislocation gate: <b>' + pp(cd.trough) + '</b> (needs &le;&minus;15.0 pp)</span>' +
            '<span class="lp-cond' + (cd.confirmedMet ? " met" : "") + '">' + mark(cd.confirmedMet) + 'Above 50D MA: <b>' + cd.aboveStreak + '/5 days</b> (3M ' + pp(cd.sp3m) + ' vs. MA ' + pp(cd.ma50) + ')</span>' +
          '</div>' +
        '</div>';

      // KPIs
      const card = (t, v, d, c) => '<div class="kpi"><div class="t" title="' + esc(t) + '">' + t + '</div><div class="v' + (c || "") + '">' + v + '</div><div class="d">' + d + '</div></div>';
      document.getElementById("lp-kpis").innerHTML =
        card("3M Spread: Lenders − Pipes (calc)", pp(C.curSp), "Lenders " + pc(C.curL) + " · Pipes " + pc(C.curP) + " · " + win + " trading days", sc(C.curSp)) +
        card("Historical Percentile (calc)", C.pctAll != null ? ord(C.pctAll) : "–", "rank #" + (C.rankAll || "–") + " of " + C.nObs.toLocaleString() + " days (2000+) · " + (C.pct2007 != null ? ord(C.pct2007) : "–") + " since 2007") +
        card("Dec 18, 2026 Check vs. Bid (calc)", C.dec18 ? pp(C.dec18.sp) : "–", C.dec18 ? "Lenders " + pc(C.dec18.l) + " · Pipes " + pc(C.dec18.p) + " (Bid: −15% / +14%, −29 pp)" : "n/a", C.dec18 ? sc(C.dec18.sp) : "") +
        card("YTD " + curYear + " Gap (calc)", C.ytdRow ? pp(C.ytdRow.gap) : "–", C.ytdRow ? "Lenders " + pc(C.ytdRow.l) + " · Pipes " + pc(C.ytdRow.p) + " · #" + C.ytdRank + " worst of " + C.calYears.length + " yrs" : "n/a", C.ytdRow ? sc(C.ytdRow.gap) : "");

      const grid = { color: "rgba(139,155,176,.14)" }, tk = { color: "#8b9bb0", font: { size: 11 } };

      // Chart 1: Rolling 3M Spread + 50D MA + Signal Markers
      let minDate = dispStart;
      if (lpRange === "2007") minDate = "2007-01-01";
      else if (lpRange === "10Y") minDate = (curYear - 10) + D.asof.slice(4);
      else if (lpRange === "3Y") minDate = (curYear - 3) + D.asof.slice(4);
      const pts1 = [], ptsMa = [], meta1 = [];
      for (let i = dispIdx; i < n; i++) {
        if (dates[i] >= minDate && C.sp3m[i] != null) {
          const ts = new Date(dates[i] + "T00:00:00Z").getTime();
          pts1.push({ x: ts, y: C.sp3m[i] });
          if (S.ma50[i] != null) ptsMa.push({ x: ts, y: S.ma50[i] });
          meta1.push(i);
        }
      }
      const ptsEarly = S.signals.filter(x => x.level === "early" && x.date >= minDate).map(x => ({ x: new Date(x.date + "T00:00:00Z").getTime(), y: x.sp3m }));
      const ptsConf = S.signals.filter(x => x.level === "confirmed" && x.date >= minDate).map(x => ({ x: new Date(x.date + "T00:00:00Z").getTime(), y: x.sp3m }));

      const refLines = {
        id: "lpRef",
        afterDatasetsDraw(ch) {
          const ctx = ch.ctx, a = ch.chartArea, sy = ch.scales.y;
          ctx.save();
          const y0 = sy.getPixelForValue(0);
          if (y0 >= a.top && y0 <= a.bottom) {
            ctx.strokeStyle = "rgba(230,237,243,.35)"; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(a.left, y0); ctx.lineTo(a.right, y0); ctx.stroke();
          }
          if (C.curSp != null) {
            const yc = sy.getPixelForValue(C.curSp);
            if (yc >= a.top && yc <= a.bottom) {
              ctx.setLineDash([5, 4]); ctx.strokeStyle = "rgba(255,255,255,.7)"; ctx.lineWidth = 1.2;
              ctx.beginPath(); ctx.moveTo(a.left, yc); ctx.lineTo(a.right, yc); ctx.stroke();
              ctx.setLineDash([]);
              ctx.fillStyle = "#e6edf3"; ctx.font = "600 11px system-ui,sans-serif"; ctx.textAlign = "right";
              ctx.fillText("Now: " + pp(C.curSp), a.right - 6, yc - 5);
            }
          }
          ctx.restore();
        }
      };
      charts.push(new Chart(document.getElementById("lp-c1"), {
        type: "line",
        data: {
          datasets: [
            {
              label: "3M Spread (Lenders − Pipes)", data: pts1,
              borderColor: "#4ea1ff", borderWidth: 1.4, pointRadius: 0, tension: 0,
              fill: { target: { value: 0 }, above: "rgba(63,185,80,.13)", below: "rgba(248,81,73,.16)" }
            },
            {
              label: "50-day MA", data: ptsMa,
              borderColor: "#e3b341", borderWidth: 1.5, borderDash: [5, 4], pointRadius: 0, tension: 0, fill: false
            },
            {
              label: "Early warning", data: ptsEarly,
              showLine: false, pointRadius: 4.5, pointHoverRadius: 6, pointStyle: "triangle",
              backgroundColor: "#e3b341", borderColor: "#0f1419", borderWidth: 1
            },
            {
              label: "Confirmed", data: ptsConf,
              showLine: false, pointRadius: 4, pointHoverRadius: 6, pointStyle: "circle",
              backgroundColor: "#3fb950", borderColor: "#0f1419", borderWidth: 1
            }
          ]
        },
        plugins: [refLines],
        options: {
          animation: false, maintainAspectRatio: false, parsing: false, normalized: true,
          interaction: { mode: "nearest", axis: "x", intersect: false },
          plugins: {
            legend: { labels: { color: "#e6edf3", boxWidth: 12, usePointStyle: true, font: { size: 11.5 } } },
            tooltip: {
              filter: it => it.datasetIndex === 0,
              callbacks: {
                title: it => fdt(dates[meta1[it[0].dataIndex]]),
                label: it => {
                  const idx = meta1[it.dataIndex];
                  const lines = [
                    " Spread (L − P): " + pp(C.sp3m[idx]),
                    " 50-day MA: " + pp(S.ma50[idx]),
                    " Lenders 3M: " + pc(C.l3m[idx]) + " (n=" + C.L.cnt[idx] + ")",
                    " Pipes 3M: " + pc(C.p3m[idx]) + " (n=" + C.P.cnt[idx] + ")"
                  ];
                  const hit = S.signals.find(x => x.idx === idx);
                  if (hit) lines.push(" Signal: " + (hit.level === "early" ? "Early warning" : "Confirmed"));
                  return lines;
                }
              }
            }
          },
          scales: {
            x: { type: "time", time: { unit: lpRange === "3Y" ? "quarter" : "year" }, grid, ticks: Object.assign({ maxRotation: 0, autoSkip: true }, tk) },
            y: { grid, title: { display: true, text: "3M return spread (pp)", color: "#8b9bb0" }, ticks: Object.assign({ callback: v => (v > 0 ? "+" : "") + v + " pp" }, tk) }
          }
        }
      }));

      // Backtest summary table
      const fmtCell = o => o.n ? '<b class="' + sc(o.med) + '">' + pp(o.med) + '</b> / ' + pp(o.avg) + ' <span class="hint">(' + o.hit.toFixed(0) + '%, n=' + o.n + ')</span>' : "–";
      const btRows = [
        ["Early warning (2000+)", "early", S.bt.earlyAll],
        ["Early warning (2007+)", "early", S.bt.early2007],
        ["Confirmed (2000+)", "confirmed", S.bt.confAll],
        ["Confirmed (2007+)", "confirmed", S.bt.conf2007]
      ];
      document.querySelector("#lp-bt tbody").innerHTML = btRows.map(([lab, lvl, o]) =>
        '<tr><td><span class="lp-lvl ' + lvl + '" style="margin-right:6px">' + (lvl === "early" ? "Early" : "Confirmed") + '</span>' + esc(lab) + '</td>' +
        '<td class="r b">' + o.count + '</td>' +
        '<td class="r">' + fmtCell(o.f1m) + '</td>' +
        '<td class="r">' + fmtCell(o.f3m) + '</td>' +
        '<td class="r">' + fmtCell(o.f6m) + '</td>' +
        '<td class="r' + (o.false3m != null && o.false3m >= 50 ? " neg" : "") + '">' + (o.false3m != null ? o.false3m.toFixed(1) + "%" : "–") + '</td></tr>'
      ).join("");
      renderSignalTable();

      // Episodes table
      document.querySelector("#lp-ep tbody").innerHTML = C.episodes.map((e, i) =>
        '<tr class="' + (e.isCurrent ? "kcur" : "") + '">' +
          '<td class="r">' + (i + 1) + '</td>' +
          '<td class="b">' + fdt(e.date) + (e.isCurrent ? ' <span class="kcb">2026</span>' : "") + '</td>' +
          '<td>' + esc(e.label) + '</td>' +
          '<td class="r b' + sc(e.sp) + '">' + pp(e.sp) + '</td>' +
          '<td class="r' + sc(e.l) + '">' + pc(e.l) + '</td>' +
          '<td class="r' + sc(e.p) + '">' + pc(e.p) + '</td>' +
          '<td class="r flat">' + e.nl + ' / ' + e.np + '</td>' +
        '</tr>'
      ).join("");

      // Chart 2: YTD Cumulative Performance
      charts.push(new Chart(document.getElementById("lp-c2"), {
        type: "line",
        data: {
          datasets: [
            { label: "Lenders (EW)", data: C.ytdDates.map((d, i) => ({ x: new Date(d + "T00:00:00Z").getTime(), y: C.ytdL[i] })), borderColor: "#f85149", borderWidth: 2, pointRadius: 0, tension: 0 },
            { label: "Pipes (EW)", data: C.ytdDates.map((d, i) => ({ x: new Date(d + "T00:00:00Z").getTime(), y: C.ytdP[i] })), borderColor: "#3fb950", borderWidth: 2, pointRadius: 0, tension: 0 }
          ]
        },
        options: {
          animation: false, maintainAspectRatio: false, parsing: false, normalized: true,
          interaction: { mode: "index", intersect: false },
          plugins: {
            legend: { labels: { color: "#e6edf3", boxWidth: 14, font: { size: 11.5 } } },
            tooltip: { callbacks: { title: it => fdt(C.ytdDates[it[0].dataIndex]), label: it => " " + it.dataset.label + ": " + pc(it.parsed.y) } }
          },
          scales: {
            x: { type: "time", time: { unit: "month" }, grid, ticks: Object.assign({ maxRotation: 0, autoSkip: true }, tk) },
            y: { grid, ticks: Object.assign({ callback: v => (v > 0 ? "+" : "") + v + "%" }, tk) }
          }
        }
      }));

      // Chart 3: Calendar-Year Gap Bar Chart
      charts.push(new Chart(document.getElementById("lp-c3"), {
        type: "bar",
        data: {
          labels: C.calYears.map(c => c.ytd ? c.year + "*" : String(c.year)),
          datasets: [{
            label: "Annual Gap (Lenders − Pipes)",
            data: C.calYears.map(c => c.gap),
            backgroundColor: C.calYears.map(c => c.ytd ? "#4ea1ff" : (c.gap >= 0 ? "rgba(63,185,80,.78)" : "rgba(248,81,73,.78)")),
            borderColor: C.calYears.map(c => c.ytd ? "#ffffff" : "transparent"),
            borderWidth: C.calYears.map(c => c.ytd ? 1.5 : 0)
          }]
        },
        options: {
          animation: false, maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: { callbacks: { label: it => { const c = C.calYears[it.dataIndex]; return [" Gap (L − P): " + pp(c.gap), " Lenders: " + pc(c.l), " Pipes: " + pc(c.p)]; } } }
          },
          scales: {
            x: { grid: { display: false }, ticks: Object.assign({ maxRotation: 60, autoSkip: false, font: { size: 10 } }, tk) },
            y: { grid, ticks: Object.assign({ callback: v => (v > 0 ? "+" : "") + v + " pp" }, tk) }
          }
        }
      }));
    }

    document.getElementById("lp-def").onclick = () => { activeL = new Set(defaultL); activeP = new Set(defaultP); renderConstituents(); updateView(); };
    document.getElementById("lp-bid").onclick = () => { activeL = new Set(bidL); activeP = new Set(bidP); renderConstituents(); updateView(); };
    document.querySelectorAll("#lp-rng button").forEach(b => {
      b.onclick = () => { lpRange = b.dataset.r; document.querySelectorAll("#lp-rng button").forEach(x => x.classList.toggle("on", x === b)); updateView(); };
    });
    document.querySelectorAll("#lp-sf button").forEach(b => {
      b.onclick = () => { sigFilter = b.dataset.f; document.querySelectorAll("#lp-sf button").forEach(x => x.classList.toggle("on", x === b)); renderSignalTable(); };
    });
    document.querySelectorAll("#lp-sc button").forEach(b => {
      b.onclick = () => { sigCut = b.dataset.c; document.querySelectorAll("#lp-sc button").forEach(x => x.classList.toggle("on", x === b)); renderSignalTable(); };
    });
    document.getElementById("lp-sig-csv").onclick = () => {
      const C = lastCalc;
      const rows = [["date", "level", "spread_3m_pp", "ma50_pp", "rel_1m_pp", "off_trough_pp", "trough_pp", "trough_date", "fwd_1m_pp", "fwd_3m_pp", "fwd_6m_pp"]];
      C.sig.signals.forEach(x => rows.push([x.date, x.level, x.sp3m.toFixed(2), x.ma50.toFixed(2), x.sp1m.toFixed(2), x.offTrough.toFixed(2), x.trough.toFixed(2), x.troughDate || "", x.fwd1m != null ? x.fwd1m.toFixed(2) : "", x.fwd3m != null ? x.fwd3m.toFixed(2) : "", x.fwd6m != null ? x.fwd6m.toFixed(2) : ""]));
      const blob = new Blob([rows.map(r => r.join(",")).join("\n") + "\n"], { type: "text/csv" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "lenders-vs-pipes-turn-signals.csv"; document.body.appendChild(a); a.click(); a.remove();
    };
    document.getElementById("lp-csv").onclick = () => {
      const C = lastCalc;
      const rows = [["date", "lenders_3m_pct", "pipes_3m_pct", "spread_3m_pp", "ma50_pp", "rel_1m_pp", "active_lenders", "active_pipes"]];
      for (let i = dispIdx; i < n; i++) {
        if (C.sp3m[i] != null) rows.push([dates[i], C.l3m[i].toFixed(3), C.p3m[i].toFixed(3), C.sp3m[i].toFixed(3), C.sig.ma50[i] != null ? C.sig.ma50[i].toFixed(3) : "", C.sig.sp1m[i] != null ? C.sig.sp1m[i].toFixed(3) : "", C.L.cnt[i], C.P.cnt[i]]);
      }
      const blob = new Blob([rows.map(r => r.join(",")).join("\n") + "\n"], { type: "text/csv" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "lenders-vs-pipes-3m-spread.csv"; document.body.appendChild(a); a.click(); a.remove();
    };

    renderConstituents();
    updateView();
  }

  window.addEventListener("hashchange", route);
  route();
})();
