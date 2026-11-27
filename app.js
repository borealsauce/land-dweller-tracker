(function () {
  const LS = {
    sorts: "ld40.table.sorts.v1",
    widths: "ld40.table.widths.v1",
    order: "ld40.table.order.v1",
  };
  const COLS = [
    { key: "date", label: "Date", type: "date" },
    { key: "site", label: "Site", type: "text" },
    { key: "type", label: "Type", type: "text" },
    { key: "condition", label: "Condition", type: "text" },
    { key: "full_set", label: "Full set", type: "text" },
    { key: "price", label: "Price", type: "num" },
    { key: "shipping", label: "Shipping", type: "num" },
    { key: "total", label: "Total", type: "num" },
    { key: "wire_price", label: "Wire", type: "num" },
    { key: "returns", label: "Returns", type: "text" },
    { key: "status", label: "Status", type: "text" },
    { key: "notes", label: "Notes", type: "text" },
    { key: "url", label: "Link", type: "text" },
  ];

  const $ = (id) => document.getElementById(id);
  const loadJSON = (k, fb) => {
    try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fb; }
    catch (e) { return fb; }
  };
  const saveJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

  const money = (n) => {
    if (n == null || n === "" || Number.isNaN(n)) return "—";
    return "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 });
  };
  const money2 = (n) => {
    if (n == null || n === "" || Number.isNaN(n)) return "—";
    const v = Number(n);
    const d = Number.isInteger(v) ? 0 : 2;
    return "$" + v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  };
  const fmtDate = (s) => {
    if (!s) return "—";
    const [y, m, d] = s.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });
  };
  const parseISO = (s) => {
    const [y, m, d] = s.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  const addDays = (iso, days) => {
    const t = parseISO(iso) + days * 86400000;
    const dt = new Date(t);
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
    const d = String(dt.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  };
  const amt = (r) => (r.total != null ? r.total : r.price);
  const bestAsk = (r) => {
    const c = [];
    if (amt(r) != null) c.push(amt(r));
    if (r.wire_price != null) c.push(r.wire_price + (r.shipping || 0));
    return c.length ? Math.min(...c) : null;
  };
  const displayDate = (r) => r.type === "sold" ? (r.sale_date || r.date_checked) : r.date_checked;
  const returnsBucket = (r) => {
    const v = (r.returns || "unknown").toLowerCase();
    if (v === "final-sale") return "final-sale";
    if (v === "returns") return "returns";
    if (v === "returns-fees") return "returns-fees";
    if (v === "n/a") return "na";
    return "unknown";
  };

  let DATA = { listings: [], as_of: null, retail_usd: 16450 };
  let WEEKLY = { weeks: [], monthly_sold_medians: [] };
  let sorts = loadJSON(LS.sorts, [{ key: "total", dir: "asc" }]);
  let widths = loadJSON(LS.widths, {});
  let order = loadJSON(LS.order, COLS.map((c) => c.key));
  order = order.filter((k) => COLS.some((c) => c.key === k));
  COLS.forEach((c) => { if (!order.includes(c.key)) order.push(c.key); });

  function cols() { return order.map((k) => COLS.find((c) => c.key === k)).filter(Boolean); }

  function avg(arr) {
    const v = arr.filter((x) => x != null && !Number.isNaN(x));
    if (!v.length) return null;
    return v.reduce((a, b) => a + b, 0) / v.length;
  }

  function currentAsking() {
    return DATA.listings.filter((r) =>
      r.type === "asking" && r.include_in_avg && amt(r) != null &&
      (r.status === "active" || r.status === "verify-stock")
    );
  }

  function renderStats() {
    const asOf = DATA.as_of;
    const asking = currentAsking();
    const newAsk = asking.filter((r) => r.condition === "new").map(amt);
    const lnAsk = asking.filter((r) => r.condition === "like-new").map(amt);
    const aNew = avg(newAsk);
    const aLn = avg(lnAsk);

    const confirmed = asking.filter((r) => r.status === "active" && bestAsk(r) != null);
    const cheapest = confirmed.slice().sort((a, b) => bestAsk(a) - bestAsk(b))[0];

    const sold = DATA.listings.filter((r) => r.type === "sold" && r.include_in_avg && amt(r) != null && r.sale_date);
    const cutoff = addDays(asOf, -30);
    const last30 = sold.filter((r) => r.sale_date >= cutoff);
    const a30 = avg(last30.map(amt));
    let soldHint, soldVal, soldClass = "";
    if (last30.length) {
      soldVal = money(a30);
      soldHint = `${last30.length} recorded sale${last30.length === 1 ? "" : "s"} in the last 30 days.`;
    } else {
      const newest = sold.reduce((m, r) => r.sale_date > m ? r.sale_date : m, "");
      if (newest) {
        const winStart = addDays(newest, -30);
        const win = sold.filter((r) => r.sale_date >= winStart);
        soldVal = money(avg(win.map(amt)));
        soldHint = `No recorded sales in the 30 days before ${fmtDate(asOf)}. Showing the 30 days ending at the newest sale on file, ${fmtDate(newest)} (${win.length} sales). WristPrices last updated Oct 26, 2026.`;
        soldClass = "warn";
      } else {
        soldVal = "—";
        soldHint = "No sold prices on file.";
        soldClass = "warn";
      }
    }

    const weeks = (WEEKLY.weeks || []).filter((w) => w.n_asking_new || w.n_asking_like_new);
    let wow = "—";
    let wowHint = "First asking snapshot — week-over-week starts after the next refresh.";
    let wowClass = "";
    if (weeks.length >= 2) {
      const cur = weeks[weeks.length - 1];
      const prev = weeks[weeks.length - 2];
      const cAvg = avg([cur.avg_asking_new, cur.avg_asking_like_new].filter((x) => x != null));
      const pAvg = avg([prev.avg_asking_new, prev.avg_asking_like_new].filter((x) => x != null));
      if (cAvg != null && pAvg != null && pAvg) {
        const d = cAvg - pAvg;
        const pct = (d / pAvg) * 100;
        const sign = d > 0 ? "+" : "";
        wow = `${sign}${money(Math.round(d))} (${sign}${pct.toFixed(1)}%)`;
        wowHint = `Combined asking average vs the prior week starting ${fmtDate(prev.week_start)}.`;
        wowClass = d < 0 ? "good" : d > 0 ? "bad" : "";
      }
    }

    const cheapHint = cheapest
      ? `${cheapest.site} · ${cheapest.condition} · ${cheapest.full_set === "y" ? "full set" : "set incomplete/unstated"}${cheapest.wire_price ? " · wire " + money2(cheapest.wire_price) : ""}${cheapest.shipping == null ? " · shipping not stated" : ""}`
      : "No confirmed in-stock asking price.";
    const cheapVal = cheapest
      ? `<a href="${cheapest.url}" target="_blank" rel="noopener">${money2(bestAsk(cheapest))}</a>`
      : "—";

    const boxes = [
      { id: "avg-new", lbl: "Avg asking · new", val: money(aNew), hint: `${newAsk.length} current new listing${newAsk.length === 1 ? "" : "s"} (listed total). Retail is ${money(DATA.retail_usd)}.` },
      { id: "avg-ln", lbl: "Avg asking · like-new", val: money(aLn), hint: `${lnAsk.length} current like-new listing${lnAsk.length === 1 ? "" : "s"} (listed total).` },
      { id: "avg-sold", lbl: "Avg sold · last 30 days", val: soldVal, hint: soldHint, hintClass: soldClass },
      { id: "cheap", lbl: "Cheapest confirmed listing", val: cheapVal, hint: cheapHint, html: true },
      { id: "wow", lbl: "Week-over-week asking", val: wow, hint: wowHint, hintClass: wowClass },
    ];
    $("stats").innerHTML = boxes.map((b) =>
      `<article class="stat" id="${b.id}" data-key="${b.id}">
        <div class="lbl">${b.lbl}</div>
        <div class="val">${b.val}</div>
        <div class="hint ${b.hintClass || ""}">${b.hint}</div>
      </article>`
    ).join("");

    $("asof").innerHTML = `As of ${fmtDate(asOf)} · America/Los_Angeles<br>Official retail ${money(DATA.retail_usd)}`;
  }

  function renderChart() {
    const weeks = WEEKLY.weeks || [];
    const monthly = WEEKLY.monthly_sold_medians || [];
    const labelsSet = new Set();
    weeks.forEach((w) => labelsSet.add(w.week_start));
    monthly.forEach((m) => labelsSet.add(m.week_start));
    const labels = [...labelsSet].sort();
    const findW = (d) => weeks.find((w) => w.week_start === d);
    const findM = (d) => monthly.find((m) => m.week_start === d);
    const askNew = labels.map((d) => (findW(d) && findW(d).avg_asking_new) || null);
    const askLn = labels.map((d) => (findW(d) && findW(d).avg_asking_like_new) || null);
    const sold = labels.map((d) => (findW(d) && findW(d).avg_sold) || null);
    const mon = labels.map((d) => (findM(d) && findM(d).median_sold) || null);
    const ctx = $("trend");
    if (!ctx || typeof Chart === "undefined") return;
    if (window.__ldChart) window.__ldChart.destroy();
    const pretty = labels.map((d) => {
      const [y, m] = d.split("-");
      const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
      return months[+m - 1] + " " + y.slice(2);
    });
    window.__ldChart = new Chart(ctx, {
      type: "line",
      data: {
        labels: pretty,
        datasets: [
          { label: "Avg asking · new", data: askNew, borderColor: "#c6a35a", backgroundColor: "transparent", tension: 0.25, spanGaps: true, pointRadius: 4, borderWidth: 2 },
          { label: "Avg asking · like-new", data: askLn, borderColor: "#8aa59a", backgroundColor: "transparent", tension: 0.25, spanGaps: true, pointRadius: 4, borderWidth: 2 },
          { label: "Avg sold (weekly, our rows)", data: sold, borderColor: "#3f9d6d", backgroundColor: "transparent", tension: 0.25, spanGaps: true, pointRadius: 4, borderWidth: 2.5 },
          { label: "WristPrices monthly sold median", data: mon, borderColor: "#9b9588", backgroundColor: "transparent", tension: 0.2, spanGaps: true, pointRadius: 3, borderWidth: 1.5, borderDash: [5, 4] },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: { labels: { color: "#cfc8b8", font: { family: "DM Sans", size: 11 } } },
          tooltip: {
            callbacks: {
              title(items) { return labels[items[0].dataIndex]; },
              label(item) { return item.dataset.label + ": " + money(item.raw); },
            },
          },
        },
        scales: {
          x: { ticks: { color: "#9b9588", maxRotation: 45, font: { size: 10 } }, grid: { color: "rgba(255,255,255,.04)" } },
          y: { ticks: { color: "#9b9588", callback: (v) => "$" + (v/1000).toFixed(0) + "k" }, grid: { color: "rgba(255,255,255,.06)" } },
        },
      },
    });
  }

  function cmp(a, b, key, dir) {
    const m = dir === "desc" ? -1 : 1;
    const va = value(a, key), vb = value(b, key);
    const aN = va == null || va === "", bN = vb == null || vb === "";
    if (aN && bN) return 0;
    if (aN) return 1;
    if (bN) return -1;
    if (typeof va === "number" && typeof vb === "number") return (va - vb) * m;
    return String(va).localeCompare(String(vb), undefined, { numeric: true, sensitivity: "base" }) * m;
  }
  function value(r, key) {
    if (key === "date") return displayDate(r) || "";
    if (key === "price" || key === "shipping" || key === "total" || key === "wire_price") {
      const v = r[key];
      return v == null ? null : Number(v);
    }
    if (key === "url") return r.url || "";
    if (key === "returns") return returnsBucket(r);
    return (r[key] == null ? "" : r[key]);
  }

  function filtered() {
    const q = ($("q").value || "").trim().toLowerCase();
    const typ = $("f-type").value;
    const cond = $("f-cond").value;
    const ret = $("f-ret").value;
    const site = $("f-site").value;
    return DATA.listings.filter((r) => {
      if (typ && r.type !== typ) return false;
      if (cond && r.condition !== cond) return false;
      if (site && r.site !== site) return false;
      const rb = returnsBucket(r);
      if (ret === "returns" && rb !== "returns" && rb !== "returns-fees") return false;
      if (ret === "no-final" && rb === "final-sale") return false;
      if (ret === "final-sale" && rb !== "final-sale") return false;
      if (ret === "unknown" && rb !== "unknown" && rb !== "seller-discretion" && r.returns !== "seller-discretion") return false;
      if (q) {
        const blob = [r.site, r.type, r.condition, r.notes, r.url, r.returns, r.returns_note, r.status].join(" ").toLowerCase();
        if (!blob.includes(q)) return false;
      }
      return true;
    });
  }

  function sorted(rows) {
    const list = rows.slice();
    const stack = sorts.length ? sorts : [{ key: "total", dir: "asc" }];
    list.sort((a, b) => {
      for (const s of stack) {
        const c = cmp(a, b, s.key, s.dir);
        if (c) return c;
      }
      return 0;
    });
    return list;
  }

  function pillReturn(r) {
    const b = returnsBucket(r);
    const note = r.returns_note ? ` title="${escapeAttr(r.returns_note)}"` : "";
    if (b === "final-sale") return `<span class="pill final"${note}>Final sale</span>`;
    if (b === "returns") return `<span class="pill ok"${note}>Returns</span>`;
    if (b === "returns-fees") return `<span class="pill fees"${note}>Returns + fees</span>`;
    if (b === "na") return `<span class="pill unk"${note}>n/a</span>`;
    if (r.returns === "seller-discretion") return `<span class="pill fees"${note}>Seller discretion</span>`;
    return `<span class="pill unk"${note}>Unknown</span>`;
  }
  function escapeHtml(s) {
    return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function escapeAttr(s) { return escapeHtml(s).replace(/\n/g, " "); }

  function cell(r, key) {
    switch (key) {
      case "date": return `<td data-v="${displayDate(r) || ""}">${fmtDate(displayDate(r))}${r.type === "sold" && r.sale_date ? "" : (r.type === "asking" ? "" : "")}</td>`;
      case "site": return `<td>${escapeHtml(r.site)}</td>`;
      case "type": return `<td><span class="pill ${r.type === "sold" ? "sold" : "ask"}">${r.type}</span></td>`;
      case "condition": return `<td><span class="pill ${r.condition === "new" ? "new" : "ln"}">${r.condition}</span></td>`;
      case "full_set": return `<td>${r.full_set === "y" ? "Yes" : "No"}</td>`;
      case "price": return `<td class="num" data-v="${r.price ?? ""}">${money2(r.price)}</td>`;
      case "shipping": return `<td class="num" data-v="${r.shipping ?? ""}">${r.shipping == null ? "—" : (r.shipping === 0 ? "Free" : money2(r.shipping))}</td>`;
      case "total": return `<td class="num" data-v="${r.total ?? ""}">${money2(r.total)}</td>`;
      case "wire_price": return `<td class="num" data-v="${r.wire_price ?? ""}">${money2(r.wire_price)}</td>`;
      case "returns": return `<td>${pillReturn(r)}</td>`;
      case "status": {
        const cls = r.status === "unsold" ? "unsold" : r.status === "sold" ? "sold" : r.status === "verify-stock" ? "fees" : "unk";
        return `<td><span class="pill ${cls}">${escapeHtml(r.status)}</span></td>`;
      }
      case "notes": return `<td class="notes">${escapeHtml(r.notes)}</td>`;
      case "url": return `<td>${r.url ? `<a href="${escapeAttr(r.url)}" target="_blank" rel="noopener">Open</a>` : "—"}</td>`;
      default: return `<td></td>`;
    }
  }

  function renderSortBar() {
    if (!sorts.length) {
      $("sortBar").textContent = "Click a column to sort. Shift-click to add a sort. Drag a header to reorder. Drag the edge to resize.";
      return;
    }
    $("sortBar").innerHTML = "Sort: " + sorts.map((s, i) =>
      `${i + 1}. ${COLS.find((c) => c.key === s.key).label} ${s.dir === "asc" ? "▲" : "▼"}`
    ).join(" · ");
  }

  function renderTable() {
    const rows = sorted(filtered());
    $("shown").textContent = `${rows.length} of ${DATA.listings.length} rows`;
    const cs = cols();
    $("thead").innerHTML = cs.map((c) => {
      const sidx = sorts.findIndex((s) => s.key === c.key);
      const arrow = sidx >= 0 ? `<span class="srt">${sorts[sidx].dir === "asc" ? "▲" : "▼"}${sorts.length > 1 ? (sidx + 1) : ""}</span>` : "";
      const w = widths[c.key];
      const style = w ? ` style="width:${w}px;min-width:${w}px"` : "";
      const cls = c.type === "num" ? " num" : "";
      return `<th data-key="${c.key}" class="${cls}"${style}><span class="th-label">${c.label}</span>${arrow}<span class="col-resizer" data-resize="${c.key}"></span></th>`;
    }).join("");
    $("tbody").innerHTML = rows.map((r) => {
      const flag = returnsBucket(r) === "final-sale" ? " class=\"flag-row\"" : "";
      return `<tr${flag}>${cs.map((c) => cell(r, c.key)).join("")}</tr>`;
    }).join("");
    renderSortBar();
    bindTableHead();
  }

  function bindTableHead() {
    const table = $("tbl");
    table.querySelectorAll("thead th").forEach((th) => {
      th.addEventListener("click", (ev) => {
        if (ev.target.closest(".col-resizer")) return;
        const key = th.dataset.key;
        if (ev.shiftKey) {
          const i = sorts.findIndex((s) => s.key === key);
          if (i >= 0) {
            sorts[i].dir = sorts[i].dir === "asc" ? "desc" : "asc";
          } else {
            sorts.push({ key, dir: "asc" });
          }
        } else {
          const cur = sorts.length === 1 && sorts[0].key === key ? sorts[0] : null;
          sorts = [{ key, dir: cur && cur.dir === "asc" ? "desc" : "asc" }];
        }
        saveJSON(LS.sorts, sorts);
        renderTable();
      });
    });
    // column resize
    table.querySelectorAll(".col-resizer").forEach((h) => {
      h.addEventListener("pointerdown", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const key = h.dataset.resize;
        const th = h.parentElement;
        const startX = ev.clientX;
        const startW = th.getBoundingClientRect().width;
        const move = (e) => {
          const w = Math.max(56, startW + (e.clientX - startX));
          widths[key] = Math.round(w);
          th.style.width = th.style.minWidth = w + "px";
        };
        const up = () => {
          window.removeEventListener("pointermove", move);
          window.removeEventListener("pointerup", up);
          saveJSON(LS.widths, widths);
        };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
      });
    });
    // drag to reorder
    let dragKey = null;
    table.querySelectorAll("thead th").forEach((th) => {
      th.setAttribute("draggable", "true");
      th.addEventListener("dragstart", (e) => {
        if (e.target.closest(".col-resizer")) { e.preventDefault(); return; }
        dragKey = th.dataset.key;
        e.dataTransfer.setData("text/plain", dragKey);
        e.dataTransfer.effectAllowed = "move";
        th.classList.add("dragging");
      });
      th.addEventListener("dragend", () => { th.classList.remove("dragging"); dragKey = null; });
      th.addEventListener("dragover", (e) => {
        e.preventDefault();
        table.querySelectorAll("th.cr-over").forEach((x) => x.classList.remove("cr-over"));
        if (th.dataset.key !== dragKey) th.classList.add("cr-over");
      });
      th.addEventListener("drop", (e) => {
        e.preventDefault();
        table.querySelectorAll("th.cr-over").forEach((x) => x.classList.remove("cr-over"));
        const from = dragKey || e.dataTransfer.getData("text/plain");
        const to = th.dataset.key;
        if (!from || from === to) return;
        const next = order.slice();
        const i = next.indexOf(from), j = next.indexOf(to);
        if (i < 0 || j < 0) return;
        next.splice(i, 1);
        next.splice(j, 0, from);
        order = next;
        saveJSON(LS.order, order);
        renderTable();
      });
    });
  }

  function exportCsv() {
    const rows = sorted(filtered());
    const cs = cols();
    const header = cs.map((c) => c.label);
    const lines = [header];
    rows.forEach((r) => {
      lines.push(cs.map((c) => {
        if (c.key === "date") return displayDate(r) || "";
        if (c.key === "returns") return (r.returns || "") + (r.returns_note ? " — " + r.returns_note : "");
        const v = r[c.key];
        return v == null ? "" : String(v);
      }));
    });
    const body = lines.map((cols) => cols.map((v) => {
      const s = String(v).replace(/"/g, '""');
      return /[",\n\r]/.test(s) ? `"${s}"` : s;
    }).join(",")).join("\r\n");
    const blob = new Blob(["\uFEFF" + body + "\r\n"], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `land-dweller-127334-${DATA.as_of || "export"}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function fillSites() {
    const sites = [...new Set(DATA.listings.map((r) => r.site))].sort();
    const sel = $("f-site");
    sites.forEach((s) => {
      const o = document.createElement("option");
      o.value = s; o.textContent = s;
      sel.appendChild(o);
    });
  }

  $("q").addEventListener("input", renderTable);
  $("f-type").addEventListener("change", renderTable);
  $("f-cond").addEventListener("change", renderTable);
  $("f-ret").addEventListener("change", renderTable);
  $("f-site").addEventListener("change", renderTable);
  $("clearSorts").addEventListener("click", () => { sorts = []; saveJSON(LS.sorts, sorts); renderTable(); });
  $("exportCsv").addEventListener("click", exportCsv);

  // Also clear table layout when the shared Reset layout button is used.
  document.addEventListener("click", (e) => {
    if (e.target && e.target.id === "bxd-reset") {
      localStorage.removeItem(LS.sorts);
      localStorage.removeItem(LS.widths);
      localStorage.removeItem(LS.order);
      sorts = [{ key: "total", dir: "asc" }];
      widths = {};
      order = COLS.map((c) => c.key);
    }
  });

  Promise.all([
    fetch("data/listings.json").then((r) => r.json()),
    fetch("data/weekly.json").then((r) => r.json()),
  ]).then(([listings, weekly]) => {
    DATA = listings;
    WEEKLY = weekly;
    fillSites();
    renderStats();
    renderChart();
    renderTable();
    const nAsk = DATA.listings.filter((r) => r.type === "asking").length;
    const nSold = DATA.listings.filter((r) => r.type === "sold" && r.include_in_avg).length;
    const nUnsold = DATA.listings.filter((r) => r.status === "unsold").length;
    $("foot-meta").textContent = `${DATA.listings.length} rows on file · ${nAsk} asking · ${nSold} sold (in averages) · ${nUnsold} unsold/unconfirmed auctions excluded from sold averages.`;
  }).catch((err) => {
    $("asof").textContent = "Could not load data: " + err.message;
  });
})();
