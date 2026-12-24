(() => {
  const { products, orders, STATUSES } = window.DB;
  const $ = (s, r = document) => r.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const ic = n => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
  const fmt = n => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, "\u00a0");
  const dec = (n, d = 1) => n.toFixed(d).replace(/\.0+$/, "").replace(".", ",");
  // Kichik savdoda ming, kattasida mln so'mda ko'rsatiladi
  let U = { d: 1e6, n: "mln" };
  const short = n => Math.abs(n / U.d) >= 1000 ? fmt(n / U.d) : dec(n / U.d, U.d === 1e6 ? 1 : 0);
  const exact = n => dec(n / U.d, U.d === 1e6 ? 2 : 1);
  const MON = ["yan", "fev", "mar", "apr", "may", "iyn", "iyl", "avg", "sen", "okt", "noy", "dek"];
  const day = d => `${d.getDate()}-${MON[d.getMonth()]}`;
  const prod = id => products.find(p => p.id === id);
  const initials = n => n.trim().split(/\s+/).slice(0, 2).map(w => w[0]).join("").toUpperCase();
  const ST_ICON = ["plus", "clock", "truck", "check", "x"];
  const badge = s => `<span class="badge s${s}">${ic(ST_ICON[s])}${STATUSES[s]}</span>`;
  const midnight = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
  let today = midnight();
  let lastId = 0;
  const WALK = "Do'kon xaridori"; // ismi yozilmagan xaridor, mijozlar hisobiga kirmaydi
  const live = () => products.filter(p => !p.gone);

  /* ---------- Saqlash (shu brauzerda) ---------- */
  const DATA = "joji-data";
  const dump = () => JSON.stringify({ app: "joji", v: 1, lastId, products, orders });
  function parseData(text) {
    const d = JSON.parse(text), int = n => Number.isInteger(n) && n >= 0;
    if (!d || d.app !== "joji" || !Array.isArray(d.products) || !Array.isArray(d.orders)) throw Error();
    const ps = d.products.map(p => {
      if (!int(p.id) || typeof p.name !== "string" || typeof p.cat !== "string" || !int(p.price) || !int(p.stock)) throw Error();
      return { id: p.id, name: p.name, cat: p.cat, price: p.price, stock: p.stock, gone: !!p.gone };
    });
    const ids = new Set(ps.map(p => p.id));
    const os = d.orders.map(o => {
      const date = new Date(o.date);
      if (!int(o.id) || !ids.has(o.productId) || typeof o.customer !== "string" || !int(o.qty) || !int(o.total) || !STATUSES[o.status] || isNaN(date)) throw Error();
      return { id: o.id, date, customer: o.customer, productId: o.productId, qty: o.qty, total: o.total, status: o.status };
    });
    return { ps, os, sample: !!d.sample, lastId: Math.max(0, int(d.lastId) ? d.lastId : 0, ...os.map(o => o.id)) };
  }
  function useData(d) {
    products.length = orders.length = 0;
    d.ps.forEach(p => products.push(p)); d.os.forEach(o => orders.push(o));
    lastId = d.lastId;
  }
  function loadData() {
    try { const t = localStorage.getItem(DATA); if (!t) return true;
      const d = parseData(t);
      if (d.sample) { localStorage.setItem(DATA + "-namuna", t); localStorage.removeItem(DATA); return true; } // eski namuna ko'rsatilmaydi
      useData(d); }
    catch { try { localStorage.setItem(DATA + "-buzilgan", localStorage.getItem(DATA)); } catch {} return false; }
    return true;
  }
  function persist() {
    try { localStorage.setItem(DATA, dump()); } catch { toast("Saqlab bo'lmadi: brauzer xotirasi yopiq yoki to'lgan", true); }
  }
  const daysAgo = d => Math.round((today - d) / 864e5);
  const sum = a => a.reduce((t, o) => t + o.total, 0);

  const KEY = "joji-settings";
  const settings = { goal: 0, period: 30, toasts: true, compare: true, theme: "auto" };
  try { Object.assign(settings, JSON.parse(localStorage.getItem(KEY))); } catch {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch {} };

  /* Rejim: "light", "dark" yoki "auto" (qurilma sozlamasi bo'yicha). Rangni index.html'dagi setTheme qo'yadi. */
  const isDark = () => document.documentElement.dataset.theme === "dark";
  function paint() {
    setTheme(); $(".theme").setAttribute("aria-pressed", isDark());
    document.querySelectorAll("[name=theme]").forEach(r => { r.checked = r.value === settings.theme; });
  }
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", paint);
  addEventListener("storage", e => { if (e.key === KEY && e.newValue) { try { Object.assign(settings, JSON.parse(e.newValue)); } catch {} paint(); } });
  paint();

  const st = { period: settings.period, table: false, q: "", status: -1, page: 1, sort: "date", dir: -1 };
  const VIEWS = {
    umumiy: ["Umumiy", "home", overview], dokonlar: ["Do'konlar", "store", storesView], smena: ["Smena", "cash", shiftView], buyurtmalar: ["Ziyon", "down", ordersView],
    mahsulotlar: ["Mahsulotlar", "box", productsView], mijozlar: ["Mijozlar", "user", customersView],
    sozlamalar: ["Sozlamalar", "gear", settingsView],
  };
  const parts = () => location.hash.slice(1).split("/");
  const route = () => VIEWS[parts()[0]] ? parts()[0] : "umumiy";

  function render() {
    const cur = route();
    today = midnight();
    $("#tip").hidden = true;
    $("#nav").innerHTML = Object.entries(VIEWS).map(([k, [n, i]]) =>
      `<a href="#${k}" ${k === cur ? 'aria-current="page"' : ""}>${ic(i)}${n}</a>`).join("");
    document.title = `${VIEWS[cur][0]} · Joji Dashbord`;
    $("#view").innerHTML = VIEWS[cur][2]();
    if (cur === "umumiy") { drawChart(); loadOverview(); }
    if (cur === "mahsulotlar") loadLoss();
    if (cur === "smena") loadShift();
    if (cur === "buyurtmalar") loadStock();
  }
  const head = (t, sub, right = "") => `<div class="head"><div><h1>${t}</h1><p class="muted">${sub}</p></div>${right}</div>`;
  const tabs = (act, items, val) => `<div class="tabs">${items.map(([v, l]) =>
    `<button data-act="${act}" data-v="${v}" aria-pressed="${v === val}">${l}</button>`).join("")}</div>`;

  /* ---------- Umumiy ---------- */
  const range = (from, to) => orders.filter(o => { const a = daysAgo(o.date); return a >= from && a < to; });
  const sold = a => a.filter(o => o.status !== 4);

  /* Umumiy sahifa faqat Billz'dagi savdoni ko'rsatadi, ulangan do'konlar jamlanadi */
  const ov = { key: "", at: 0, busy: "", res: null };
  const linked = () => STORES.filter(s => Billz.get(s).token);
  const ovKey = () => [st.period, Billz.today(), !!settings.goal, ...linked().map(s => s.host)].join("|");
  const back = n => { const d = midnight(); d.setDate(d.getDate() - n); return d; };
  async function loadOverview(force) {
    const L = linked(), key = ovKey(), P = st.period;
    if (!L.length || ov.busy === key || (!force && ov.key === key && Date.now() - ov.at < 3e5)) return;
    ov.busy = key;
    const res = await Promise.all(L.map(async s => {
      try {
        const t = midnight(), first = new Date(t.getFullYear(), t.getMonth(), 1);
        const [cur, prev, month] = await Promise.all([Billz.period(s, back(P - 1), t), Billz.period(s, back(2 * P - 1), back(P)), settings.goal ? Billz.period(s, first, t) : null]);
        return { s, cur, prev, month };
      } catch (e) { return { s, error: e.message }; }
    }));
    if (ov.busy !== key) return; // shu orada davr yoki do'kon o'zgargan
    Object.assign(ov, { key, at: Date.now(), busy: "", res, resKey: key });
    if (route() === "umumiy") render();
  }

  function series() {
    const P = st.period, step = P === 90 ? 5 : 1, n = P / step;
    const cur = Array(n).fill(0), prev = Array(n).fill(0), days = {};
    ov.res.filter(r => !r.error).forEach(r => [...r.cur.total, ...r.prev.total].forEach(x => { const k = x.start_date.slice(0, 10); days[k] = (days[k] || 0) + x.total_price; }));
    for (let g = 0; g < P * 2; g++) (g < P ? cur : prev)[n - 1 - Math.floor((g % P) / step)] += days[Billz.ymd(back(g))] || 0;
    const labels = cur.map((_, i) => {
      const e = back((n - 1 - i) * step), b = back((n - 1 - i) * step + step - 1);
      return step === 1 ? day(e) : `${day(b)} – ${day(e)}`;
    });
    return { cur, prev, labels, step };
  }

  function overview() {
    const P = st.period, L = linked(), top = sub => head("Umumiy", sub, tabs("period", [[7, "7 kun"], [30, "30 kun"], [90, "90 kun"]], P));
    if (!L.length) return head("Umumiy", "Do'konlaringizning Billz'dagi umumiy savdosi") + `<section class="card"><div class="empty">${ic("store")}<h2>Billz ulanmagan</h2>
      <p class="muted">${STORES.some(s => Billz.get(s).expired) ? "Kirish muddati tugagan. Sozlamalarda parolni qayta kiriting." : "Sozlamalarda telefon raqami va parolingiz bilan do'konlarni ulang."}</p><a class="btn small" href="#sozlamalar">Sozlamalarga o'tish</a></div></section>`;
    if (!ov.res || ov.resKey !== ovKey()) return top(`Oxirgi ${P} kun`) + `<section class="card"><p class="muted" role="status">Billz'dan ma'lumot olinmoqda…</p></section>`;
    const good = ov.res.filter(r => !r.error), bad = ov.res.filter(r => r.error);
    const refresh = `<button class="btn small ghost" data-act="ovrefresh" ${ov.busy ? "disabled" : ""}>${ov.busy ? "Yangilanmoqda…" : "Yangilash"}</button>`;
    const note = bad.length ? `<div class="note" role="alert">${ic("warn")}<div>${bad.map(r => `<p>${esc(r.s.name)}: ${esc(r.error)}</p>`).join("")}</div></div>` : "";
    if (!good.length) return top(`Oxirgi ${P} kun`) + note + refresh;
    const add = (k, f) => good.reduce((t, r) => t + (+f(r[k]) || 0), 0);
    const rev = k => add(k, d => d.total_orders_price), chk = k => add(k, d => d.transactions?.total), refd = k => add(k, d => d.transactions?.refunds);
    const avg = k => chk(k) ? rev(k) / chk(k) : 0, total = rev("cur"), many = good.length > 1;
    U = total < 1e7 ? { d: 1e3, n: "ming" } : { d: 1e6, n: "mln" };
    /* good: o'sish yaxshimi (qaytarishlarda aksincha) */
    const chip = (c, p, good = 1) => {
      if (!p) return `<span class="chip">${c ? "yangi" : "0%"}</span>`;
      if (c > p * 10) return '<span class="chip">oldin kam</span>';
      const d = (c - p) / p * 100;
      if (Math.abs(d) < .05) return '<span class="chip">0%</span>';
      return `<span class="chip ${d * good > 0 ? "up" : "down"}">${ic(d > 0 ? "up" : "down")}${d > 0 ? "+" : "−"}${dec(Math.abs(d))}%</span>`;
    };
    const tile = (n, v, x) => `<div class="tile"><span>${n}</span><b class="num">${v}</b>${x}</div>`;
    const by = (x, y) => y.v - x.v;
    const shops = good.flatMap(r => (r.cur.shops || []).map(x => ({ n: x.shop_name, s: r.s, v: +x.total_price || 0, p: +(r.prev.shops || []).find(y => y.shop_name === x.shop_name)?.total_price || 0 })));
    /* Filial rangi nomiga bog'liq, o'rniga emas */
    [...shops].sort((x, y) => (x.n + x.s.host).localeCompare(y.n + y.s.host)).forEach((x, i) => { x.hue = i + 2; }); shops.sort(by);
    const top5 = r => (r.cur.top_sellers || []).map(x => ({ n: x.name, v: +x.total || 0 })).sort(by);
    const sellers = good.flatMap(top5).sort(by).slice(0, 5);
    const prods = good.flatMap(r => (r.cur.top_products || []).map(x => ({ n: x.product_field, s: many ? r.s.name : "", v: +x.value || 0 }))).sort(by).slice(0, 8);
    const month = settings.goal ? rev("month") : 0, pct = settings.goal ? month / (settings.goal * 1e6) * 100 : 0;
    const unit = U.d === 1e3 ? "so'm" : "mln so'm", money = v => `${U.d === 1e3 ? fmt(v) : short(v)} ${unit}`;
    const pv = rev("prev"), diff = pv ? (total - pv) / pv * 100 : 0;
    const say = !pv || total > pv * 10 ? "" : Math.abs(diff) < .05 ? ", oldingi davr bilan teng" : `, oldingi ${P} kundan ${dec(Math.abs(diff))}% ${diff > 0 ? "ko'p" : "kam"}`;
    const drop = (c, p) => p && c < p;
    const dot = down => `<span class="dot ${down ? "bad" : ""}"></span>`;
    const feat = s => {
      const r = ov.res.find(x => x.s === s), i = STORES.indexOf(s);
      if (!r || r.error) return `<article class="feat"><div class="up-part">${art(i)}<div class="txt"><p class="meta"><span>${esc(s.host)}</span></p><h2>${esc(s.name)}</h2><p class="muted">${r ? esc(r.error) : "Billz'ga ulanmagan. Ulansa, savdosi shu yerda chiqadi."}</p></div>${dot(1)}</div>
        <div class="strip" style="align-items:center"><span class="muted">Umumiy raqamlarga kirmagan</span><a class="btn small" href="#sozlamalar">${r ? "Sozlamalar" : "Ulash"}</a></div></article>`;
      const d = r.cur, c = +d.total_orders_price || 0, p = +r.prev.total_orders_price || 0, g = pays([d]), val = n => g.rows.find(x => x[0] === n)?.[1] || 0;
      const seg = [["Naqd", val("Naqd"), "good"], ["Karta", val("Karta"), "amber"], ["Click", val("Click"), "main"], ["Qarz", val("Qarzdorlik"), "gray"]];
      seg.push(["Boshqa", g.total - seg.reduce((t, x) => t + x[1], 0), "context"]);
      const parts = seg.filter(x => x[1] > 0);
      return `<article class="feat tap"><div class="up-part">${art(i)}<div class="txt"><p class="meta"><span>${fmt(d.transactions?.total || 0)} ta chek</span><span>${(d.shops || []).length} ta filial</span></p>
        <h2><a class="more-h" href="#dokonlar/${s.host}">${esc(s.name)}</a></h2><p class="big num">${money(c)}</p>${chip(c, p)}</div>${dot(drop(c, p))}</div>
        <div class="strip"><div><h3>To'lovlar</h3><div class="seg" aria-hidden="true">${parts.map(x => `<span style="flex:${x[1]};background:var(--${x[2]})"></span>`).join("")}</div>
          <p class="keys">${parts.map(x => `<span><i style="background:var(--${x[2]})"></i>${x[0]} ${dec(x[1] / g.total * 100, 0)}%</span>`).join("")}</p></div>
        ${top5(r).length ? `<div><h3>Eng yaxshi sotuvchilar</h3><div class="avas">${top5(r).slice(0, 4).map(x => `<span class="av" role="img" aria-label="${esc(x.n)}" title="${esc(x.n)}">${esc(initials(x.n))}</span>`).join("")}</div></div>` : ""}</div></article>`;
    };
    return top(`Oxirgi ${P} kunlik tushum <b class="num">${money(total)}</b>${say}`) +
      `<div class="feats">${STORES.map(feat).join("")}</div>
      <h2 class="sect">Barcha filiallar</h2>
      <div class="smalls">${shops.map(x => { const sh = total > 0 ? Math.max(0, x.v / total * 100) : 0, dn = drop(x.v, x.p); return `<article class="small-c tap ${dn ? "bad" : ""}"><div class="who">${art(x.hue)}<div style="flex:1"><p class="sm muted">${esc(x.s.name)}</p><h3><a class="more-h" href="#dokonlar/${x.s.host}">${esc(x.n)}</a></h3></div>${dot(dn)}</div>
        <p class="v num">${money(x.v)}</p><div class="strip"><div><h3>Ulushi ${dec(sh, 0)}%</h3><div class="track"><span style="width:${Math.min(100, sh)}%"></span></div></div>${chip(x.v, x.p)}</div></article>`; }).join("")}</div>
      <h2 class="sect">Ko'rsatkichlar</h2>
      <div class="smalls">${tile("Cheklar", fmt(chk("cur")), chip(chk("cur"), chk("prev")))}${tile("O'rtacha chek, so'm", fmt(avg("cur")), chip(avg("cur"), avg("prev")))}${tile("Qaytarishlar", fmt(refd("cur")), chip(refd("cur"), refd("prev"), -1))}
        ${settings.goal ? tile("Oylik reja", `${Math.round(pct)}%`, `<span class="sm">${fmt(month / 1e6)} / ${fmt(settings.goal)} mln so'm</span><div class="track"><span style="width:${Math.max(0, Math.min(100, pct))}%"></span></div>`) : tile("Oylik reja", "<span style=\"font-size:18px\">Belgilanmagan</span>", '<a class="link" href="#sozlamalar">Belgilash</a>')}</div>
      <div class="grid two">
        <section class="card"><div class="card-h"><h2>Tushum, ${U.n} so'm</h2><button class="link" data-act="table">${st.table ? "Grafik ko'rinishi" : "Jadval ko'rinishi"}</button></div><div id="chartbox"></div></section>
        <section class="card"><div class="card-h"><h2>To'lov turlari</h2></div><dl class="pays">${pays(good.map(r => r.cur)).rows.filter(x => x[1]).map(([n, v, sub]) => `<div class="${sub ? "sub" : ""}"><dt>${esc(n)}</dt><dd class="num">${money(v)}</dd></div>`).join("")}</dl></section>
      </div>
      <div class="grid two">
        <section class="card"><div class="card-h"><h2>Eng ko'p tushum keltirgan mahsulotlar</h2></div>${prods.length ? `<ol class="ranks">${prods.map(x => `<li><span>${esc(x.n)}${x.s ? ` <span class="sm muted">${esc(x.s)}</span>` : ""}</span><b class="num">${money(x.v)}</b></li>`).join("")}</ol>` : '<p class="muted">Bu davrda savdo bo\'lmagan.</p>'}</section>
        <section class="card"><div class="card-h"><h2>Sotuvchilar</h2></div>${sellers.length ? `<ol class="ranks">${sellers.map(x => `<li><span class="av" aria-hidden="true">${esc(initials(x.n))}</span><span>${esc(x.n)}</span><b class="num">${money(x.v)}</b></li>`).join("")}</ol>` : '<p class="muted">Ma\'lumot yo\'q.</p>'}</section>
      </div>
      <p class="sm muted" style="margin-bottom:12px">Foizlar oldingi ${P} kunga nisbatan. Qizil belgi: tushum kamaygan yoki do'kon ulanmagan. Yangilangan: ${stamp(ov.at)}</p>${refresh}`;
  }
  /* Rangli belgi: [och fon, 1-rang, 2-rang, to'q bo'lak] */
  const HUES = [["#f1d9e8", "#f39acb", "#d0409a", "#94125f"], ["#d8ece6", "#34e6bd", "#1fae8b", "#0c7a61"], ["#f5dcd8", "#f7a48c", "#dd5a44", "#94261a"], ["#fae3cd", "#f8c488", "#dd8a33", "#96530f"], ["#d7e3f7", "#5fd0f7", "#3a62d8", "#1f3a94"], ["#e2dcf7", "#b69cf9", "#7748e0", "#43209c"], ["#faf0cf", "#fbe27a", "#e9b92c", "#977106"], ["#d5ebee", "#5fdbe4", "#1c93a4", "#0c5b67"]];
  const art = i => { const k = i % HUES.length, [p, x, y, z] = HUES[k]; return `<svg class="art" viewBox="0 0 92 92" aria-hidden="true"><defs><linearGradient id="hue${k}" x2=".4" y2="1"><stop stop-color="${x}"/><stop offset="1" stop-color="${y}"/></linearGradient></defs><path fill="${p}" d="M0 0h92v92H0z"/><path d="M0 30h48q28 0 28 28v34H0z" fill="url(#hue${k})"/><path d="M76 56q8-3 16-3v39H72q4-8 4-18z" fill="${z}"/><path d="M30 92q2-20 24-20h38" fill="none" stroke="#fff" stroke-opacity=".85" stroke-width="3"/></svg>`; };

  function drawChart() {
    const box = $("#chartbox"); if (!box) return;
    const { cur, prev, labels, step } = series(), cmp = settings.compare;
    if (st.table) {
      box.innerHTML = `<div class="scroll" style="max-height:300px;overflow-y:auto"><table><thead><tr><th>Sana</th><th class="r">Joriy davr</th>${cmp ? '<th class="r">Oldingi davr</th>' : ""}</tr></thead><tbody>
        ${labels.map((l, i) => `<tr><td>${l}</td><td class="r num">${exact(cur[i])}</td>${cmp ? `<td class="r num">${exact(prev[i])}</td>` : ""}</tr>`).join("")}</tbody></table></div>`;
      return;
    }
    box.innerHTML = `${cmp ? '<div class="legend"><span><i></i>Joriy davr</span><span><i class="prev"></i>Oldingi davr</span></div>' : ""}<div class="chart"></div>
      ${step > 1 ? `<p class="sm muted">Har bir nuqta ${step} kunlik tushum</p>` : ""}`;
    const c = $(".chart", box), W = c.clientWidth, H = c.clientHeight, L = 40, R = 10, T = 12, B = 28, n = cur.length;
    const top = Math.max(...cur, ...(cmp ? prev : [0]), 1) / U.d;
    const unit = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000].find(u => top / u <= 5) || 10000, ymax = Math.ceil(top / unit) * unit;
    const x = i => L + i * (W - L - R) / (n - 1), y = v => T + (1 - v / U.d / ymax) * (H - T - B);
    const path = a => a.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join("");
    let g = "";
    for (let v = 0; v <= ymax + 1e-9; v += unit) g += `<line class="g" x1="${L}" x2="${W - R}" y1="${y(v * U.d)}" y2="${y(v * U.d)}"/><text x="${L - 8}" y="${y(v * U.d) + 4}" text-anchor="end">${dec(v)}</text>`;
    const every = Math.ceil(n / Math.max(2, Math.floor((W - L) / 75)));
    const xl = labels.map((l, i) => (n - 1 - i) % every || (i === 0 && n > 7) ? "" : `<text x="${x(i)}" y="${H - 6}" text-anchor="${i === n - 1 ? "end" : i ? "middle" : "start"}">${l.split(" – ").pop()}</text>`).join("");
    c.innerHTML = `<svg role="img" aria-label="Tushum grafigi. Aniq qiymatlar jadval ko'rinishida.">${g}${xl}
      <path d="${path(cur)}L${x(n - 1)} ${y(0)}L${x(0)} ${y(0)}Z" fill="var(--main)" opacity=".08"/>
      ${cmp ? `<path d="${path(prev)}" fill="none" stroke="var(--context)" stroke-width="2" stroke-dasharray="5 5"/>` : ""}
      <path d="${path(cur)}" fill="none" stroke="var(--main)" stroke-width="2.5" stroke-linejoin="round"/>
      <g class="hov" visibility="hidden"><line y1="${T}" y2="${H - B}" stroke="var(--context)"/><circle r="5.5" fill="var(--main)" stroke="var(--raised)" stroke-width="2"/></g></svg>`;
    const hov = $(".hov", c), tip = $("#tip");
    c.onpointermove = e => {
      const r = c.getBoundingClientRect();
      const i = Math.max(0, Math.min(n - 1, Math.round((e.clientX - r.left - L) / (W - L - R) * (n - 1))));
      hov.setAttribute("visibility", "visible");
      hov.children[0].setAttribute("x1", x(i)); hov.children[0].setAttribute("x2", x(i));
      hov.children[1].setAttribute("cx", x(i)); hov.children[1].setAttribute("cy", y(cur[i]));
      tip.innerHTML = `<b>${labels[i]}</b><br>Joriy: ${exact(cur[i])} ${U.n}${cmp ? `<br>Oldingi: ${exact(prev[i])} ${U.n}` : ""}`;
      tip.hidden = false;
      const tx = r.left + x(i);
      tip.style.left = (tx + 14 + tip.offsetWidth > innerWidth - 8 ? tx - 14 - tip.offsetWidth : tx + 14) + "px";
      tip.style.top = Math.max(8, r.top + y(cur[i]) - tip.offsetHeight - 10) + "px";
    };
    c.onpointerleave = () => { hov.setAttribute("visibility", "hidden"); tip.hidden = true; };
  }

  /* ---------- Buyurtmalar ---------- */
  function table(list, full) {
    const th = (k, l, cls = "") => {
      if (!full) return `<th class="${cls}">${l}</th>`;
      const on = st.sort === k;
      return `<th class="${cls}" ${on ? `aria-sort="${st.dir > 0 ? "ascending" : "descending"}"` : ""}><button data-act="sort" data-v="${k}">${l} ${on ? (st.dir > 0 ? "▲" : "▼") : ""}</button></th>`;
    };
    return `<div class="scroll"><table><thead><tr>${th("id", "Raqam")}${th("customer", "Mijoz")}<th>Mahsulot</th>${th("date", "Sana")}<th>Holat</th>${th("total", "Summa, so'm", "r")}<th><span class="sm">Amal</span></th></tr></thead><tbody>
      ${list.map(o => `<tr data-id="${o.id}"><td class="num">${o.id}</td><td><span class="who"><span class="ava" aria-hidden="true">${esc(initials(o.customer))}</span>${esc(o.customer)}</span></td>
        <td>${esc(prod(o.productId).name)}${o.qty > 1 ? ` × ${o.qty}` : ""}</td><td>${day(o.date)}</td><td>${badge(o.status)}</td><td class="r num">${fmt(o.total)}</td>
        <td><button class="link" data-act="open" data-v="${o.id}" aria-label="${o.id}-buyurtmani ko'rish">Ko'rish</button></td></tr>`).join("")}</tbody></table></div>`;
  }
  function ordersView() {
    if (!orders.length) return lossHead() + lossNow();
    const q = st.q.trim().toLowerCase();
    const list = orders.filter(o => (st.status < 0 || o.status === st.status) && (!q || o.customer.toLowerCase().includes(q) || String(o.id).includes(q) || prod(o.productId).name.toLowerCase().includes(q)));
    list.sort((a, b) => (st.sort === "customer" ? a.customer.localeCompare(b.customer) : a[st.sort] - b[st.sort]) * st.dir || b.id - a.id);
    const pages = Math.max(1, Math.ceil(list.length / 10)); st.page = Math.min(st.page, pages);
    const from = Math.max(1, Math.min(st.page - 2, pages - 4)), nums = [];
    for (let i = from; i <= Math.min(pages, from + 4); i++) nums.push(i);
    const count = `${fmt(list.length)} ta buyurtma${q ? `, qidiruv: "${esc(st.q.trim())}"` : ""}`;
    return (q ? head("Buyurtmalar", count) : lossHead() + lossNow() + `<h2 class="sect">Buyurtmalar</h2><p class="muted" style="margin:-10px 0 16px">${count}</p>`) +
      `<div style="margin-bottom:20px">${tabs("status", [[-1, "Hammasi"], ...STATUSES.map((s, i) => [i, s])], st.status)}</div><section class="card">
      ${list.length ? table(list.slice((st.page - 1) * 10, st.page * 10), true) + `<div class="pager"><span class="sm muted">${st.page} / ${pages} sahifa</span><div>
        <button data-act="page" data-v="${st.page - 1}" ${st.page === 1 ? "disabled" : ""}>Oldingi</button>
        ${nums.map(i => `<button data-act="page" data-v="${i}" ${i === st.page ? 'aria-current="page"' : ""}>${i}</button>`).join("")}
        <button data-act="page" data-v="${st.page + 1}" ${st.page === pages ? "disabled" : ""}>Keyingi</button></div></div>`
      : `<div class="empty">${ic("search")}<h2>Hech narsa topilmadi</h2><p class="muted">Boshqa so'z yozing yoki filtrni olib tashlang.</p><button class="btn small" data-act="clear">Filtrni tozalash</button></div>`}</section>`;
  }

  /* ---------- Do'konlar (Billz) ---------- */
  const stamp = t => { const d = new Date(t), z = n => String(n).padStart(2, "0"); return `${z(d.getDate())}.${z(d.getMonth() + 1)} ${z(d.getHours())}:${z(d.getMinutes())}`; };
  const phoneFmt = p => String(p).replace(/^\+998(\d\d)(\d{3})(\d\d)(\d\d)$/, "+998 $1 $2 $3 $4");
  function storeCard(s) {
    const b = Billz.get(s), d = b.data, max = d ? Math.max(1, ...d.shops.map(x => x.total)) : 1;
    const body = d ? `<div class="kpi" style="margin-top:16px"><span class="muted">${d.day === Billz.today() ? "Bugungi tushum" : `Tushum, ${d.day}`}</span><b>${fmt(d.total)} <small>so'm${d.checks === null ? "" : `, ${fmt(d.checks)} ta chek`}</small></b>
        <span class="sm muted">Undan oldingi kun: ${fmt(d.prev)} so'm</span></div>
      <div class="bars" style="margin-top:18px">${d.shops.map(x => `<div><div class="t"><span>${esc(x.name)}</span><span class="num">${fmt(x.total)}</span></div><div class="track"><span style="width:${Math.max(0, x.total / max * 100)}%"></span></div></div>`).join("")}</div>
      <p class="sm muted" style="margin-top:16px">Oxirgi ma'lumot: ${stamp(d.at)}</p>`
      : b.token ? `<p class="muted" style="margin-top:14px">${b.error ? "" : "Ma'lumot olinmoqda…"}</p>`
      : `<p class="muted" style="margin-top:14px">${b.expired ? "" : "Raqamlarni ko'rish uchun Billz'ga ulang."}</p>`;
    return `<article class="card ${b.token ? "tap" : ""}"><div class="card-h" style="margin:0"><div class="who">${art(STORES.indexOf(s))}<div><h2>${esc(s.name)}</h2><p class="sm muted">${esc(s.host)}</p></div></div></div>
      ${body}${b.error ? `<p class="help err" role="alert">${esc(b.error)}</p>` : ""}
      ${b.token ? `<a class="link more" href="#dokonlar/${s.host}" aria-label="${esc(s.name)}: filiallar va to'lov turlari">Filiallar va to'lov turlari</a>` : ""}
      <div class="acts" style="justify-content:flex-start;margin-top:14px">${b.token ? `<button class="btn small" data-act="bzrefresh" data-v="${s.host}" ${Billz.isBusy(s) ? "disabled" : ""}>${Billz.isBusy(s) ? "Yangilanmoqda…" : "Yangilash"}</button>` : `<a class="btn small" href="#sozlamalar">Ulash</a>`}
      <a class="btn small ghost" href="https://${s.host}/dashboard" target="_blank" rel="noopener noreferrer">Billz'da ochish</a></div></article>`;
  }
  /* Bitta do'kon ichi: filiallar bo'yicha to'lov turlari */
  const openStore = () => parts()[0] === "dokonlar" && parts()[1] ? storeBy(parts()[1]) : null;
  const dt = { p: 0, key: "", at: 0, busy: "", res: null, error: "" };
  const DT = [[0, "Bugun"], [1, "Kecha"], [7, "7 kun"], [30, "30 kun"]];
  const dtKey = s => [s.host, dt.p, Billz.today()].join("|");
  async function loadDetail(force) {
    const s = openStore(); if (!s || !Billz.get(s).token) return;
    const key = dtKey(s);
    if (dt.busy === key || (!force && dt.key === key && Date.now() - dt.at < 6e4)) return;
    dt.busy = key;
    let res = null, error = "";
    try { res = await Billz.branches(s, back(dt.p > 1 ? dt.p - 1 : dt.p), back(dt.p === 1 ? 1 : 0)); } catch (e) { error = e.message; }
    if (dt.busy !== key) return;
    Object.assign(dt, { key, at: Date.now(), busy: "", error, res: res || (dt.key === key ? dt.res : null) });
    if (openStore() === s) render();
  }
  /* Billz'dagi to'lov nomlarini guruhlash. Notanish nom o'z nomi bilan chiqadi, yo'qolib qolmaydi. */
  function pays(reports) {
    const g = { cash: 0, click: 0, uzcard: 0, humo: 0, debt: 0 }, cards = {}, other = {};
    reports.forEach(r => (r.payment_type_stats || []).forEach(x => {
      const n = (x.company_payment_type?.name || "Boshqa").trim(), v = +x.sum || 0;
      const k = /налич|naqd|cash/i.test(n) ? "cash" : /долг|qarz|nasiya/i.test(n) ? "debt" : /cli[ck]|клик/i.test(n) ? "click" : /uz\s*card|узкард/i.test(n) ? "uzcard" : /humo|хумо/i.test(n) ? "humo" : "";
      if (k) g[k] += v; else { const o = /карт|kart|card|visa|terminal|терминал/i.test(n) ? cards : other; o[n] = (o[n] || 0) + v; }
    }));
    const sumOf = o => Object.values(o).reduce((t, v) => t + v, 0);
    const card = g.uzcard + g.humo + sumOf(cards);
    return { rows: [["Naqd", g.cash], ["Karta", card], ["UzCard", g.uzcard, 1], ["Humo", g.humo, 1], ...Object.entries(cards).map(([n, v]) => [n, v, 1]), ["Click", g.click], ...Object.entries(other), ["Qarzdorlik", g.debt]].map(r => r[0] === "Системная оплата" ? ["Tizim to'lovi", ...r.slice(1)] : r),
      total: g.cash + card + g.click + sumOf(other) + g.debt };
  }
  function branchCard(name, reports) {
    const p = pays(reports), t = reports.reduce((x, r) => x + r.total_orders_price, 0), c = reports.reduce((x, r) => x + (r.transactions?.total || 0), 0);
    return `<article class="card ${name === "Jami" ? "sum" : ""}"><h2>${esc(name)}</h2><div class="kpi"><b>${fmt(t)} <small>so'm</small></b><span class="sm muted">${fmt(c)} ta chek</span></div>
      <dl class="pays">${p.rows.map(([n, v, sub]) => `<div class="${sub ? "sub" : ""} ${v ? "" : "zero"}"><dt>${esc(n)}</dt><dd class="num">${fmt(v)}</dd></div>`).join("")}
      <div class="tot"><dt>To'lovlar jami</dt><dd class="num">${fmt(p.total)}</dd></div></dl></article>`;
  }
  function detailView(s) {
    const link = '<a class="link" href="#dokonlar">Barcha do\'konlar</a>';
    if (!Billz.get(s).token) return link + head(esc(s.name), esc(s.host)) + `<section class="card"><p class="muted" style="margin-bottom:16px">${Billz.get(s).expired ? "Billz kirish muddati tugagan." : "Bu do'kon Billz'ga ulanmagan."}</p><a class="btn small" href="#sozlamalar">Ulash</a></section>`;
    const ready = dt.key === dtKey(s) && dt.res, err = dt.key === dtKey(s) && dt.error;
    return link + head(esc(s.name), ready ? `${dt.res.length} ta filial · yangilangan: ${stamp(dt.at)}` : esc(s.host), tabs("dtper", DT, dt.p)) +
      (err ? `<div class="note" role="alert">${ic("warn")}<p>${esc(err)}</p></div>` : "") +
      (ready ? `<div class="grid branches">${dt.res.length > 1 ? branchCard("Jami", dt.res.map(x => x.report)) : ""}${dt.res.map(x => branchCard(x.name, [x.report])).join("")}</div>
        <p class="sm muted" style="margin:20px 0 14px;max-width:70ch">Summalar so'mda. Karta: UzCard, Humo va boshqa kartalar yig'indisi. Qarzdorlik: shu davrda qarzga sotilgani, mijozlarning umumiy qarzi emas. To'lovlar jami tushumdan biroz farq qilishi mumkin, ikkalasi ham Billz'dan o'zgarishsiz olinadi.</p>`
      : err ? "" : '<section class="card"><p class="muted" role="status">Billz\'dan ma\'lumot olinmoqda…</p></section>') +
      `<button class="btn small ghost" data-act="dtrefresh" ${dt.busy ? "disabled" : ""}>${dt.busy ? "Yangilanmoqda…" : "Yangilash"}</button>`;
  }
  function storesView() { if (openStore()) return detailView(openStore()); return head("Do'konlar", `Billz'dagi ${STORES.length} ta do'kon`) + `<div class="grid stores">${STORES.map(storeCard).join("")}</div>`; }
  const storeBy = host => STORES.find(s => s.host === host);
  async function pull(s) {
    const p = Billz.refresh(s);
    if (route() === "dokonlar" && !openStore()) render();
    await p;
    if (route() === "dokonlar") { if (!openStore()) render(); } else if (route() === "sozlamalar") bzUpdate(s);
  }

  /* Sozlamalardagi Billz kartasi */
  function bzCard(s) {
    const b = Billz.get(s), id = "bz" + STORES.indexOf(s), on = !!b.token;
    const info = on ? [`${phoneFmt(b.phone)} @ ${s.host}`, ...(b.data ? [`${b.data.shops.length} ta filial`, `oxirgi ma'lumot: ${stamp(b.data.at)}`] : [])].join(" · ") : b.expired ? "Kirish muddati tugagan. Parolni qayta kiriting." : "Billz'ga kiradigan telefon raqami va parolingizni yozing.";
    return `<form class="card bz" id="${id}" data-host="${s.host}" novalidate>
      <h2>${esc(s.name)} ${on ? `<span class="ok">${ic("check")}ulangan</span>` : ""}</h2><p class="sm muted">${esc(info)}</p>
      <div class="form"><div><label class="lbl" for="${id}a">Billz manzili</label><div class="field"><input id="${id}a" value="${s.host}" readonly></div></div>
      <div class="pair"><div><label class="lbl" for="${id}p">Telefon raqami</label><div class="field"><span>+998</span><input id="${id}p" name="phone" type="tel" inputmode="tel" autocomplete="username" placeholder="90 123 45 67" value="${esc(phoneFmt(b.saved || b.phone || "").replace("+998 ", ""))}" aria-describedby="${id}ph"></div><p class="help" id="${id}ph"></p></div>
      <div><label class="lbl" for="${id}w">${on ? "Yangi parol" : "Parol"}</label><div class="field"><input id="${id}w" name="password" type="password" autocomplete="current-password" aria-describedby="${id}wh"></div><p class="help" id="${id}wh">${on ? "Faqat almashtirish uchun yozing" : ""}</p></div></div></div>
      <p class="help err" data-err role="alert">${esc(b.error || "")}</p>
      <div class="acts" style="justify-content:flex-start"><button class="btn">Ulash</button><button type="button" class="btn ghost" data-act="bzsave" data-v="${s.host}">Saqlash</button>${on ? `<button type="button" class="btn ghost danger" data-act="bzoff" data-v="${s.host}">Uzish</button>` : ""}</div></form>`;
  }
  const BZ_PHONE = "9 ta raqam yozing, masalan 90 123 45 67";
  const bzDigits = f => $("[name=phone]", f).value.replace(/\D/g, "").replace(/^998(?=\d{9}$)/, "");
  function bzSave(host) {
    const s = storeBy(host), f = $("#bz" + STORES.indexOf(s)), digits = bzDigits(f);
    if (!mark(f.id + "p", digits.length !== 9 ? BZ_PHONE : "", "")) return $("[name=phone]", f).focus();
    if (!Billz.savePhone(s, "+998" + digits)) return toast("Saqlab bo'lmadi: brauzer xotirasi yopiq yoki to'lgan", true);
    toast(Billz.get(s).token ? "Raqam saqlandi" : "Raqam saqlandi. Ulash uchun parolni yozib, Ulash tugmasini bosing");
  }
  function bzUpdate(s) {
    const f = $("#bz" + STORES.indexOf(s));
    if (f && !f.contains(document.activeElement) && !$("[name=password]", f).value) f.outerHTML = bzCard(s);
  }
  document.addEventListener("submit", async e => {
    const f = e.target; if (!f.matches(".bz")) return;
    e.preventDefault();
    const s = storeBy(f.dataset.host), id = f.id, btn = $(".btn", f), err = $("[data-err]", f);
    const digits = bzDigits(f), pw = $("[name=password]", f).value;
    err.textContent = "";
    const okW = mark(id + "w", pw.length < 8 ? "Parol kamida 8 belgi" : "", ""), okP = mark(id + "p", digits.length !== 9 ? BZ_PHONE : "", "");
    if (!okP) return $("[name=phone]", f).focus(); if (!okW) return $("[name=password]", f).focus();
    btn.disabled = true; btn.textContent = "Ulanmoqda…";
    try { await Billz.login(s, "+998" + digits, pw); }
    catch (x) { err.textContent = x.message; btn.disabled = false; btn.textContent = "Ulash"; return; }
    if (f.isConnected) f.outerHTML = bzCard(s);
    ov.key = ""; toast(`${s.name} Billz'ga ulandi`); pull(s);
  });

  /* ---------- Mahsulotlar, mijozlar, sozlamalar ---------- */
  /* ---------- Smena (kassa) ---------- */
  const sm = { key: "", at: 0, busy: "", res: null };
  /* day: "" - hozirgi holat, aks holda tanlangan sana */
  const sd = { day: "", key: "", at: 0, busy: "", res: null };
  const sdKey = () => sd.day + "|" + stKey(), sdDate = () => { const [y, m, d] = sd.day.split("-"); return new Date(y, m - 1, d); };
  const setDay = v => { sd.day = v && v < Billz.today() ? v : ""; loadShift(); render(); };
  const loadShift = force => { if (!linked().length) return; if (sd.day) loadInto(sd, sdKey(), sdKey, s => Billz.shiftsOn(s, sdDate()), force, "smena", 6e4); else loadInto(sm, stKey(), stKey, s => Billz.shifts(s), force, "smena", 6e4); };
  const daysBar = () => `<div class="daybar"><button class="btn small ${sd.day ? "ghost" : ""}" data-act="smday" data-v="" aria-pressed="${!sd.day}">Hozir</button>
    <button class="btn small ghost sq" data-act="smstep" data-v="-1" aria-label="Oldingi kun">${ic("prev")}</button>
    <label class="field"><span class="sr">Sana</span><input type="date" id="smdate" min="2020-01-01" max="${Billz.today()}" value="${sd.day || Billz.today()}"></label>
    <button class="btn small ghost sq" data-act="smstep" data-v="1" aria-label="Keyingi kun" ${sd.day ? "" : "disabled"}>${ic("next")}</button></div>`;
  document.addEventListener("change", e => {
    if (e.target.id !== "smdate") return;
    const v = e.target.value; if (v < "2020-01-01" || v > Billz.today()) return;
    setDay(v); $("#smdate")?.focus();
  });
  function dayView() {
    const D = sdDate(), t0 = `${day(D)} ${D.getFullYear()}, smenalar`, busy = sd.busy === sdKey();
    const top = sub => head("Smena", sub, daysBar());
    if (!sd.res || sd.key !== sdKey()) return top(t0) + `<section class="card">${wait}</section>`;
    const all = sd.res.filter(r => r.data).flatMap(r => r.data.map(x => ({ x, s: r.s }))).sort((p, q) => (p.s.name + p.x.shop + p.x.name).localeCompare(q.s.name + q.x.shop + q.x.name));
    const shut = all.filter(r => !r.x.open && r.x.shift), open = all.filter(r => r.x.open).length, miss = all.filter(r => !r.x.open && !r.x.shift).length;
    const k = closedSum(shut.map(r => r.x));
    const t = (n, v) => `<div class="tile"><span>${n}</span><b class="num">${v}</b></div>`;
    return top(`${t0}. Yangilangan: ${stamp(sd.at)}`) + errNote(sd.res) +
      (shut.length ? `<div class="smalls five">${t("Kutilgan, so'm", fmt(k.exp.total))}${t("Yuborilgan, so'm", fmt(k.sent))}${t("Qabul qilingan, so'm", fmt(k.got))}${t("Kassada qoldi, so'm", fmt(k.left))}${t("Farq, so'm", farq(k.act.total - k.exp.total))}</div>` : "") +
      (miss ? `<p class="help err" role="alert" style="margin:-14px 0 20px">${miss} ta smenaning summasi olinmadi, jamiga kirmagan.</p>` : "") +
      (open ? `<p class="muted" style="margin:-14px 0 20px">${open} ta smena hali yopilmagan, jamiga kirmagan.</p>` : "") +
      (all.length ? `<div class="grid branches" style="margin-bottom:24px">${shut.length > 1 ? `<article class="card sum"><h2 style="margin-bottom:12px">Jami, ${shut.length} ta smena</h2>${sentBox(k)}<div style="height:12px"></div>${closedTable(k)}</article>` : ""}${all.map((r, i) => shiftCard(r.x, r.s, i)).join("")}</div>`
        : sd.res.some(r => r.data) ? '<section class="card" style="margin-bottom:24px"><p class="muted">Bu kunda smena bo\'lmagan.</p></section>' : "") +
      `<p class="sm muted" style="max-width:75ch;margin-bottom:14px">Yarim tundan keyin yopilgan smena ishlagan kuniga yoziladi. Yuborilgan va qabul qilingan summa Billz'dagi "Smenalarni yopish" bilan bir xil. Farq: yuborilgan va kassada qolgan pul yig'indisidan kutilgan summa ayirilgani.</p><button class="btn small ghost" data-act="smrefresh" ${busy ? "disabled" : ""}>${busy ? "Yangilanmoqda…" : "Yangilash"}</button>`;
  }
  const inSum = L => (L || []).filter(x => x.currency_name !== "USD").reduce((t, x) => t + (+x.cash_amount || 0) + (+x.cashless_amount || 0), 0);
  const inUsd = L => (L || []).filter(x => x.currency_name === "USD").reduce((t, x) => t + (+x.cash_amount || 0) + (+x.cashless_amount || 0), 0);
  const shiftPays = (list, f) => pays([{ payment_type_stats: list.map(p => ({ company_payment_type: { name: p.payment_type_name }, sum: f(p) })) }]);
  const farq = v => Math.abs(v) < 1 ? '<span class="muted">0</span>' : `<b class="${v < 0 ? "bad-t" : "good-t"}">${v > 0 ? "+" : "−"}${fmt(Math.abs(v))}</b>`;
  const payList = p => `<dl class="pays">${p.rows.map(([n, v, sub]) => `<div class="${sub ? "sub" : ""} ${v ? "" : "zero"}"><dt>${esc(n)}</dt><dd class="num">${fmt(v)}</dd></div>`).join("")}</dl>`;
  /* Yopilgan smenalar yig'indisi. Farq = sanalgan (yuborilgan + kassada qolgan) - kutilgan */
  function closedSum(list) {
    const pm = list.flatMap(x => x.shift.amount.payment_methods), ty = list.flatMap(x => x.close.types).map(t => ({ payment_type_name: t.name, ...t }));
    return { exp: shiftPays(pm, p => inSum(p.expected)), act: shiftPays(pm, p => p.actual), sentBy: shiftPays(ty, t => t.sent), gotBy: shiftPays(ty, t => t.got),
      sent: list.reduce((t, x) => t + x.close.sent, 0), got: list.reduce((t, x) => t + (x.close.status === "accepted" ? x.close.got : 0), 0), left: list.reduce((t, x) => t + inSum(x.shift.amount.left_in_cashbox), 0), done: list.every(x => x.close.status === "accepted") };
  }
  function closedTable(k) {
    const of = (p, n) => p.rows.find(r => r[0] === n)?.[1] || 0;
    const tr = ([n, e, g, d, got, sub], cls = "") => `<tr class="${sub ? "subr" : ""} ${cls}"><td>${esc(n)}</td><td class="r num">${fmt(e)}</td><td class="r num">${fmt(g)}${k.done && got !== g ? `<br><span class="sm bad-t">qabul: ${fmt(got)}</span>` : ""}</td><td class="r num">${farq(d)}</td></tr>`;
    const left = k.left ? `<tr class="subr"><td>Kassada qoldi</td><td></td><td class="r num">+${fmt(k.left)}</td><td></td></tr>` : "";
    return `<div class="scroll shift-t"><table><thead><tr><th>To'lov</th><th class="r">Kutilgan</th><th class="r">Yuborilgan</th><th class="r">Farq</th></tr></thead><tbody>${k.exp.rows.map(([n, e, sub]) => tr([n, e, of(k.sentBy, n), of(k.act, n) - e, of(k.gotBy, n), sub]) + (n === "Naqd" ? left : "")).join("")}${tr(["Jami", k.exp.total, k.sent, k.act.total - k.exp.total, k.got], "tot")}</tbody></table></div>`;
  }
  const sentBox = k => `<div class="sentgot"><div><span class="sm muted">Yuborilgan</span><b class="num">${fmt(k.sent)}</b></div><div><span class="sm muted">Qabul qilingan</span><b class="num">${fmt(k.got)}</b></div></div>`;
  function shiftCard(x, s, i) {
    const d = x.shift, list = d?.amount.payment_methods || [], exp = shiftPays(list, p => inSum(p.expected)), usd = list.reduce((t, p) => t + inUsd(p.expected), 0);
    const when = t => { const v = String(t || "").replace(" ", "T"); return v && !isNaN(new Date(v)) ? stamp(v) : ""; };
    const who = u => u?.name ? `, ${esc(u.name)}` : "";
    const state = x.open ? `<b class="good-t">Ochiq</b> ${when(d?.opened_time || x.at)} dan${who(d?.opened_user)}` : x.at ? `<b>Yopilgan</b> ${d?.opened_time ? when(d.opened_time) + " – " : ""}${when(d?.closed_time || x.at)}${who(d?.closed_user)}` : "Smena hali ochilmagan";
    let body = "";
    if (d && x.open) body = `<div class="kpi"><span class="muted">Kutilmoqda</span><b>${fmt(exp.total)} <small>so'm</small></b></div>${payList(exp)}`;
    if (d && !x.open) {
      const k = closedSum([x]), ok = x.close.status === "accepted";
      body = `${sentBox(k)}<p class="sm" style="margin:10px 0"><span class="chip ${ok ? "up" : ""}">${ok ? "Qabul qilingan" : x.close.status === "pending" ? "Qabul kutilmoqda" : "Qabul qilinmagan"}</span>${ok ? ` ${when(x.close.gotAt)}${x.close.receiver ? `, ${esc(x.close.receiver)}` : ""}` : ""}</p>${closedTable(k)}`;
    }
    return `<article class="card"><div class="who">${art(i + 2)}<div style="flex:1;min-width:0"><h2>${esc(x.shop || x.name)}</h2><p class="sm muted">${esc(s.name)}${x.name ? `, kassa: ${esc(x.name)}` : ""}</p></div>${x.open ? '<span class="dot"></span>' : ""}</div>
      <p class="sm" style="margin:12px 0">${state}</p>${x.error ? `<p class="help err" role="alert">${esc(x.error)}</p>` : body}${usd ? `<p class="sm muted" style="margin-top:10px">Bundan tashqari dollarda: ${dec(usd, 2)} USD</p>` : ""}</article>`;
  }
  function shiftView() {
    const title = "Smena";
    if (!linked().length) return head(title, "Kassalarda kutilayotgan summalar") + `<section class="card"><div class="empty">${ic("cash")}<h2>Billz ulanmagan</h2><p class="muted">Kassalarni ko'rish uchun Sozlamalarda do'konni ulang.</p><a class="btn small" href="#sozlamalar">Sozlamalarga o'tish</a></div></section>`;
    if (sd.day) return dayView();
    if (!sm.res || sm.key !== stKey()) return head(title, "Kassalarda kutilayotgan summalar", daysBar()) + `<section class="card">${wait}</section>`;
    const all = sm.res.filter(r => r.data).flatMap(r => r.data.map(x => ({ x, s: r.s }))).sort((p, q) => (p.s.name + p.x.shop + p.x.name).localeCompare(q.s.name + q.x.shop + q.x.name)).map((r, i) => ({ ...r, i }));
    const open = all.filter(r => r.x.open), closed = all.filter(r => !r.x.open), ready = open.filter(r => r.x.shift);
    const sum = shiftPays(ready.flatMap(r => r.x.shift.amount.payment_methods), p => inSum(p.expected)), val = n => sum.rows.find(r => r[0] === n)[1];
    const off = STORES.filter(s => !linked().includes(s)), miss = open.length - ready.length;
    const cards = L => `<div class="grid branches" style="margin-bottom:30px">${L.map(r => shiftCard(r.x, r.s, r.i)).join("")}</div>`;
    const t = (n, v) => `<div class="tile"><span>${n}</span><b class="num">${fmt(v)}</b></div>`;
    return head(title, `${open.length} ta ochiq, ${closed.length} ta yopiq kassa. Yangilangan: ${stamp(sm.at)}`, daysBar()) + errNote(sm.res) +
      (ready.length ? `<h2 class="sect">Hozir jami kutilmoqda, so'm</h2><div class="smalls">${t("Jami", sum.total)}${t("Naqd", val("Naqd"))}${t("Karta", val("Karta"))}${t("Click", val("Click"))}</div>` : "") +
      (miss ? `<p class="help err" role="alert" style="margin:-14px 0 20px">${miss} ta ochiq kassaning summasi olinmadi, jamiga kirmagan.</p>` : "") +
      (open.length ? `<h2 class="sect">Ochiq smenalar</h2>${cards(open)}` : all.length ? '<section class="card" style="margin-bottom:30px"><p class="muted">Hozir ochiq smena yo\'q.</p></section>' : sm.res.some(r => r.data) ? '<section class="card"><p class="muted">Billz\'da kassa topilmadi.</p></section>' : "") +
      (closed.length ? `<h2 class="sect">Oxirgi yopilgan smenalar</h2>${cards(closed)}` : "") +
      `<p class="sm muted" style="max-width:75ch">"Kutilmoqda" smena boshidagi qoldiq, kirim va chiqimdan keyin kassada bo'lishi kerak bo'lgan summa, Billz hisobi. Smena Billz'ning o'zida yopiladi.${off.length ? ` ${off.map(s => esc(s.name)).join(", ")} ulanmagan.` : ""}</p><button class="btn small ghost" style="margin-top:14px" data-act="smrefresh" ${sm.busy ? "disabled" : ""}>${sm.busy ? "Yangilanmoqda…" : "Yangilash"}</button>`;
  }

  /* Ziyonda sotilayotgan tovarlar (Billz) */
  const ls = { p: 7, shop: "", more: false, key: "", at: 0, busy: "", res: null };
  const LS = [[1, "Bugun"], [7, "7 kun"], [30, "30 kun"]];
  const lsKey = () => [ls.p, Billz.today(), ...linked().map(s => s.host)].join("|");
  const stock = { key: "", at: 0, busy: "", res: null };
  const stKey = () => linked().map(s => s.host).join("|");
  const settle = (L, f) => Promise.all(L.map(async s => { try { return { s, data: await f(s) }; } catch (e) { return { s, error: e.message }; } }));
  async function loadInto(box, key, now, f, force, view = "mahsulotlar", ttl = 6e5) {
    if (box.busy === key || (!force && box.key === key && Date.now() - box.at < ttl)) return;
    box.busy = key;
    const res = await settle(linked(), f);
    if (box.busy !== key) return;
    Object.assign(box, { key, at: Date.now(), busy: "", res });
    if ([].concat(view).includes(route()) && now() === key) render();
  }
  function loadLoss(force) {
    if (!linked().length) return;
    loadInto(ls, lsKey(), lsKey, s => Billz.lossSales(s, back(ls.p - 1), midnight()), force);
    loadStock(force);
  }
  const loadStock = force => { if (linked().length) loadInto(stock, stKey(), stKey, s => Billz.belowCost(s), force, ["mahsulotlar", "buyurtmalar"]); };
  const qtyFmt = n => dec(n, 2);
  const errNote = res => { const e = res.filter(r => r.error); return e.length ? `<div class="note" role="alert">${ic("warn")}<div>${e.map(r => `<p>${esc(r.s.name)}: ${esc(r.error)}</p>`).join("")}</div></div>` : ""; };
  function lossTable(rows, cols) {
    return `<div class="scroll"><table><thead><tr>${cols.map(c => `<th class="${c[2] ? "r" : ""}">${c[0]}</th>`).join("")}</tr></thead><tbody>${rows.map(r => `<tr data-id>${cols.map(c => `<td class="${c[2] ? "r num" : ""}">${c[1](r)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  }
  const nameCell = r => `<span class="pname">${esc(r.name)}<span class="sm muted">${esc(r.sku)}</span></span>`;
  const wait = '<p class="muted" role="status">Billz\'dan ma\'lumot olinmoqda…</p>';
  /* Buyurtmalar tepasida: Billz katalogida sotuv narxi tannarxidan past, omborda bor tovarlar. Foiz tannarxga nisbatan. */
  const lossHead = () => head("Ziyondagi tovarlar", "Ziyonda sotilib turgan tovarlar");
  function lossNow() {
    if (!linked().length) return `<section class="card" style="margin-bottom:28px"><div class="empty">${ic("store")}<h2>Billz ulanmagan</h2><p class="muted">Ziyondagi tovarlarni ko'rish uchun Sozlamalarda do'konni ulang.</p><a class="btn small" href="#sozlamalar">Sozlamalarga o'tish</a></div></section>`;
    const box = (body, sub = "") => `<section class="card" style="margin-bottom:28px"><div class="card-h"><div><h2>Narxi tannarxidan past, omborda bor</h2>${sub ? `<p class="sm muted">${sub}</p>` : ""}</div><button class="btn small ghost" data-act="srefresh" ${stock.busy ? "disabled" : ""}>${stock.busy ? "Yangilanmoqda…" : "Yangilash"}</button></div>${body}</section>`;
    if (!stock.res || stock.key !== stKey()) return box(wait);
    const good = stock.res.filter(r => r.data), many = linked().length > 1, pct = r => (r.cost - r.price) / r.cost * 100, n = k => good.reduce((s, r) => s + r.data[k], 0);
    const rows = good.flatMap(({ s, data }) => data.rows.map(r => ({ ...r, shop: many ? `${r.shop}, ${s.name}` : r.shop }))).sort((x, y) => pct(y) - pct(x)), shown = stock.more ? rows : rows.slice(0, 10);
    return box(errNote(stock.res) + (rows.length ? lossTable(shown, [["Tovar", nameCell], ["Do'kon", r => esc(r.shop)], ["Tannarx", r => fmt(r.cost), 1], ["Sotuv narxi", r => fmt(r.price), 1], ["Ziyon", r => `<b class="bad-t">${dec(pct(r), 1)}%</b>`, 1], ["Bir donada, so'm", r => fmt(r.cost - r.price), 1], ["Qoldiq", r => qtyFmt(r.qty), 1]]) +
        (rows.length > shown.length ? `<button class="btn small ghost" style="margin-top:16px" data-act="smore">Yana ${rows.length - shown.length} tasini ko'rsatish</button>` : "") : good.length ? '<p class="muted">Hozir narxi tannarxidan past tovar yo\'q.</p>' : "") +
      (good.length ? `<p class="sm muted" style="margin-top:14px;max-width:75ch">Billz katalogidagi narx bo'yicha, foiz tannarxga nisbatan. Chegirma bilan ziyonga sotib yuborilganlari <a class="link" href="#mahsulotlar">Mahsulotlar</a> bo'limida.</p>` : ""),
      good.length ? `${fmt(n("checked"))} ta tovar tekshirildi${n("checked") < n("total") ? `, ${fmt(n("total") - n("checked"))} tasini Billz bermadi` : ""}. Yangilangan: ${stamp(stock.at)}` : "");
  }
  function lossView() {
    const many = linked().length > 1, shopName = (s, n) => many ? `${n}, ${s.name}` : n;
    let sales = wait, sub = "", now = wait;
    if (ls.res && ls.key === lsKey()) {
      const g = new Map();
      ls.res.filter(r => r.data).forEach(({ s, data }) => data.forEach(p => {
        const shop = shopName(s, p.shop_name), k = [s.host, p.shop_id, p.product_id].join("|");
        const x = g.get(k) || { name: p.product_name, sku: p.product_sku, shop, qty: 0, rev: 0, cost: 0, loss: 0, n: 0, last: "" };
        x.qty += p.sold_measurement_value; x.rev += p.net_sales; x.cost += p.sold_supply_sum; x.loss -= p.net_profit; x.n++; if (p.date > x.last) x.last = p.date;
        g.set(k, x);
      }));
      const all = [...g.values()].sort((x, y) => y.loss - x.loss), shops = [...new Set(all.map(x => x.shop))].sort();
      if (!shops.includes(ls.shop)) ls.shop = "";
      const rows = all.filter(x => !ls.shop || x.shop === ls.shop), shown = ls.more ? rows : rows.slice(0, 20), tot = f => rows.reduce((t, x) => t + x[f], 0);
      sub = `Yangilangan: ${stamp(ls.at)}`;
      sales = errNote(ls.res) + (all.length ? `${shops.length > 1 ? `<div style="margin-bottom:16px">${tabs("lshop", [["", "Hammasi"], ...shops.map(x => [esc(x), esc(x)])], esc(ls.shop))}</div>` : ""}
        <p class="losssum"><b class="num">${fmt(tot("loss"))} so'm</b> <span class="muted">ziyon, ${fmt(rows.length)} ta tovar, ${fmt(tot("n"))} ta sotuvda</span></p>
        ${lossTable(shown, [["Tovar", nameCell], ["Filial", r => esc(r.shop)], ["Soni", r => qtyFmt(r.qty), 1], ["Tannarx", r => fmt(r.cost / r.qty), 1], ["Sotilgan narx", r => fmt(r.rev / r.qty), 1], ["Ziyon, so'm", r => `<b class="bad-t">${fmt(r.loss)}</b>`, 1], ["Oxirgi sotuv", r => day(new Date(r.last.replace(" ", "T")))]])}
        ${rows.length > shown.length ? `<button class="btn small ghost" style="margin-top:16px" data-act="lmore">Yana ${rows.length - shown.length} tasini ko'rsatish</button>` : ""}`
        : ls.res.some(r => r.data) ? '<p class="muted">Bu davrda ziyonga sotilgan tovar yo\'q.</p>' : "");
    }
    if (stock.res && stock.key === stKey()) {
      const good = stock.res.filter(r => r.data), rows = good.flatMap(({ s, data }) => data.rows.map(r => ({ ...r, shop: shopName(s, r.shop), loss: (r.cost - r.price) * r.qty }))).sort((x, y) => y.loss - x.loss);
      const checked = good.reduce((t, r) => t + r.data.checked, 0), total = good.reduce((t, r) => t + r.data.total, 0);
      now = errNote(stock.res) + (good.length ? `${rows.length ? lossTable(rows, [["Tovar", nameCell], ["Filial", r => esc(r.shop)], ["Qoldiq", r => qtyFmt(r.qty), 1], ["Tannarx", r => fmt(r.cost), 1], ["Sotuv narxi", r => fmt(r.price), 1], ["Hammasi sotilsa ziyon", r => `<b class="bad-t">${fmt(r.loss)}</b>`, 1]]) : '<p class="muted">Omborda bunday tovar yo\'q.</p>'}
        <p class="sm muted" style="margin-top:14px">Katalogdagi ${fmt(checked)} ta tovar tekshirildi${checked < total ? `, ${fmt(total - checked)} tasini Billz bermadi` : ""}.</p>` : "");
    }
    return head("Mahsulotlar", sub || "Billz'dagi ziyonda sotilayotgan tovarlar", tabs("lper", LS, ls.p)) +
      `<section class="card" style="margin-bottom:24px"><div class="card-h"><h2>Ziyonga sotilgan tovarlar</h2></div>${sales}
        <p class="sm muted" style="margin-top:16px;max-width:75ch">Tannarxidan past narxda o'tgan sotuvlar, chegirma va erkin narx ham hisobga olingan. Narxlar bir dona uchun o'rtacha. Qaytarilgan tovarlar kirmagan.</p></section>
      <section class="card"><div class="card-h"><h2>Hozir narxi tannarxidan past, omborda bor</h2></div>${now}</section>
      <button class="btn small ghost" style="margin-top:20px" data-act="lrefresh" ${ls.busy || stock.busy ? "disabled" : ""}>${ls.busy || stock.busy ? "Yangilanmoqda…" : "Yangilash"}</button>`;
  }
  function productsView() {
    const cnt = {}; sold(range(0, 30)).forEach(o => cnt[o.productId] = (cnt[o.productId] || 0) + o.qty);
    const l = live(), loss = linked().length ? lossView() : "", manual = loss ? '<h2 class="sec" style="margin:36px 0 14px">Qo\'lda kiritilgan mahsulotlar</h2>' : "";
    const add = `<button class="btn ghost" data-act="prod">${ic("plus")}Mahsulot qo'shish</button>`;
    return (loss || head("Mahsulotlar", `${l.length} xil mahsulot`, l.length ? add : "")) + manual + (loss && l.length ? `<div style="margin-bottom:18px">${add}</div>` : "") + (l.length ? `<div class="grid products">${l.map(p => `<article class="card">${ic("box")}
      <h2>${esc(p.name)}</h2><p class="sm muted">${esc(p.cat)}</p><p class="price num">${fmt(p.price)} so'm</p>
      <p class="sm">${p.stock ? `Omborda ${p.stock} ta${p.stock < 10 ? ", kam qoldi" : ""}` : "Omborda tugagan"}</p><p class="sm muted">30 kunda ${cnt[p.id] || 0} ta sotildi</p>
      <button class="link" data-act="prod" data-v="${p.id}" aria-label="${esc(p.name)}: tahrirlash">Tahrirlash</button></article>`).join("")}</div>`
      : loss ? `<p class="muted" style="margin-bottom:14px">Hali qo'shilmagan.</p>${add}` : `<section class="card"><div class="empty">${ic("box")}<h2>Hali mahsulot yo'q</h2><p class="muted">Nomi, narxi va ombordagi sonini kiriting.</p><button class="btn small" data-act="prod">Mahsulot qo'shish</button></div></section>`);
  }
  function customersView() {
    const m = new Map();
    orders.forEach(o => { if (o.customer === WALK) return; const c = m.get(o.customer) || { n: 0, t: 0, last: o.date }; c.n++; if (o.status !== 4) c.t += o.total; if (o.date > c.last) c.last = o.date; m.set(o.customer, c); });
    const l = [...m].sort((a, b) => b[1].t - a[1].t);
    return head("Mijozlar", `${l.length} nafar, xarid summasi bo'yicha`) + (!l.length ? `<section class="card"><div class="empty">${ic("user")}<h2>Hali mijoz yo'q</h2><p class="muted">Savdoda ismi yozilgan xaridorlar shu yerda chiqadi.</p></div></section>` : `<section class="card"><div class="scroll"><table><thead><tr><th>Mijoz</th><th class="r">Buyurtmalar</th><th>Oxirgi xarid</th><th class="r">Jami, so'm</th><th>Amal</th></tr></thead><tbody>
      ${l.map(([n, c]) => `<tr data-id><td><span class="who"><span class="ava" aria-hidden="true">${esc(initials(n))}</span>${esc(n)}</span></td><td class="r num">${c.n}</td><td>${day(c.last)}</td><td class="r num">${fmt(c.t)}</td><td><button class="link" data-act="cust" data-v="${esc(n)}">Buyurtmalari</button></td></tr>`).join("")}</tbody></table></div></section>`);
  }
  const goalP = () => `${settings.goal / 50}%`;
  function settingsView() {
    const sw = (k, t, d) => `<label class="row"><span><b>${t}</b><br><span class="sm muted">${d}</span></span><input type="checkbox" role="switch" class="switch" data-set="${k}" ${settings[k] ? "checked" : ""}></label>`;
    return head("Sozlamalar", "O'zgarishlar shu brauzerda darhol saqlanadi") + `<div class="grid two">
      <section class="card"><h2>Ko'rinish</h2>${sw("compare", "Oldingi davr bilan solishtirish", "Tushum grafigida ikkinchi chiziq")}${sw("toasts", "Bildirishnomalar", "Amal bajarilganda qisqa xabar chiqadi")}
        <div class="row modes" role="radiogroup" aria-labelledby="modet"><b id="modet">Rejim</b><span>${[["light", "Yorug'"], ["dark", "Qorong'i"], ["auto", "Qurilma bo'yicha"]].map(([v, n]) => `<label class="radio"><input type="radio" name="theme" value="${v}" ${settings.theme === v ? "checked" : ""}>${n}</label>`).join("")}</span></div></section>
      <div class="grid"><section class="card"><label for="goal"><h2>Oylik reja: <span id="goalv">${settings.goal}</span> mln so'm</h2></label>
        <input id="goal" class="range" type="range" min="0" max="5000" step="50" value="${settings.goal}" style="--p:${goalP()}"><div class="t sm muted" style="display:flex;justify-content:space-between"><span>0</span><span>5000</span></div></section>
      <section class="card"><h2 style="margin-bottom:8px">Boshlang'ich davr</h2>${[7, 30, 90].map(p => `<label class="radio"><input type="radio" name="per" value="${p}" ${settings.period === p ? "checked" : ""}>${p} kun</label>`).join("")}</section></div></div>
      <h2 class="sec">Billz do'konlari</h2><p class="muted sec-p">Savdo raqamlari shu hisoblar orqali avtomatik olinadi. Parol saqlanmaydi, u faqat Billz'ga kirishda ishlatiladi.</p>
      <div class="grid bzs">${STORES.map(bzCard).join("")}</div>
      <section class="card"><h2>Ma'lumotlar</h2><p class="muted" style="margin:6px 0 18px;max-width:65ch">Qo'lda kiritilgan mahsulot va savdolar faqat shu brauzerda saqlanadi. Brauzer tozalansa yo'qolmasligi uchun zaxira nusxani vaqti-vaqti bilan yuklab oling.</p>
      <div class="acts" style="justify-content:flex-start"><button class="btn" data-act="export">Zaxira nusxani yuklab olish</button><button class="btn ghost" data-act="pickfile">Nusxadan tiklash</button><button class="btn ghost" data-act="askwipe">Hammasini o'chirish</button></div>
      <input type="file" id="file" accept=".json,application/json" hidden></section>`;
  }

  /* ---------- Modallar ---------- */
  const dlg = $("#dlg");
  const show = h => { dlg.innerHTML = h; if (!dlg.open) dlg.showModal(); };
  function toast(t, bad) {
    if (!settings.toasts && !bad) return;
    const e = document.createElement("div"); e.className = "toast"; e.innerHTML = ic(bad ? "warn" : "check") + `<span>${esc(t)}</span>`;
    $("#toasts").append(e); setTimeout(() => e.remove(), 3500);
  }
  const dlgHead = t => `<div class="card-h" style="margin:0"><h2>${t}</h2><button class="icon-btn" data-act="close" aria-label="Yopish">${ic("x")}</button></div>`;
  function openOrder(id) {
    const o = orders.find(x => x.id === id), names = ["Yangi", "Tayyorlash", "Yo'lda", "Yetkazildi"];
    show(dlgHead(`${o.id}-buyurtma`) + (o.status === 4 ? `<p style="margin:20px 0">${badge(4)}</p>` :
      `<ol class="steps">${names.map((n, i) => `<li class="${i <= o.status ? "on" : ""} ${i === o.status ? "now" : ""}" ${i === o.status ? 'aria-current="step"' : ""}><span>${i + 1}</span>${n}</li>`).join("")}</ol>`) +
      `<dl class="dl"><dt>Mijoz</dt><dd>${esc(o.customer)}</dd><dt>Mahsulot</dt><dd>${esc(prod(o.productId).name)} × ${o.qty}</dd><dt>Sana</dt><dd>${day(o.date)} ${o.date.getFullYear()}</dd><dt>Summa</dt><dd class="num">${fmt(o.total)} so'm</dd></dl>
      <div class="acts"><button class="btn ghost" data-act="ask" data-v="${id}">O'chirish</button>${o.status < 3 ? `<button class="btn ghost" data-act="cancel" data-v="${id}">Bekor qilish</button>` : ""}${o.status < 3 ? `<button class="btn" data-act="next" data-v="${id}">Keyingi: ${names[o.status + 1]}</button>` : ""}</div>`);
  }
  function openNew() {
    const avail = live().filter(p => p.stock);
    if (!avail.length) { toast(live().length ? "Omborda mahsulot qolmagan. Qoldiqni yangilang." : "Avval mahsulot qo'shing", true); location.hash = "mahsulotlar"; if (!live().length) openProd(); return; }
    show(dlgHead("Yangi savdo") + `<form id="nf" novalidate><div class="form">
      <div style="display:flex;flex-wrap:wrap;gap:4px 24px"><label class="radio"><input type="radio" name="kind" value="3" checked>Do'konda sotildi</label><label class="radio"><input type="radio" name="kind" value="0">Yetkazib berish</label></div>
      <div><label class="lbl" for="fc">Mijoz ismi</label><div class="field"><input id="fc" autocomplete="off" maxlength="60" aria-describedby="fch"></div><p class="help" id="fch">${NAME_HELP}</p></div>
      <div><label class="lbl" for="fp">Mahsulot</label><div class="field"><select id="fp">${avail.map(p => `<option value="${p.id}">${esc(p.name)}, ${fmt(p.price)} so'm</option>`).join("")}</select></div></div>
      <div><label class="lbl" for="fq">Soni</label><div class="field"><input id="fq" type="number" min="1" value="1" aria-describedby="fqh"></div><p class="help" id="fqh"></p></div>
    </div><div class="acts"><button type="button" class="btn ghost" data-act="close">Bekor qilish</button><button class="btn">Qo'shish</button></div></form>`);
    $("#fc").focus();
  }
  const NAME_HELP = "Do'konda sotilganda bo'sh qoldirsa bo'ladi";
  function openProd(v) {
    const p = v ? prod(+v) : { name: "", cat: "", price: "", stock: "" };
    const f = (id, l, val, extra) => `<div><label class="lbl" for="${id}">${l}</label><div class="field"><input id="${id}" value="${esc(val)}" autocomplete="off" aria-describedby="${id}h" ${extra}></div><p class="help" id="${id}h"></p></div>`;
    show(dlgHead(v ? "Mahsulotni tahrirlash" : "Yangi mahsulot") + `<form id="pf" data-v="${v || ""}" novalidate><div class="form">
      ${f("pn", "Nomi", p.name, 'maxlength="60"')}${f("pc", "Toifa", p.cat, 'maxlength="40" list="cats"')}
      <datalist id="cats">${[...new Set(live().map(x => x.cat))].map(c => `<option value="${esc(c)}">`).join("")}</datalist>
      ${f("pp", "Narxi, so'm", p.price, 'type="number" min="1" inputmode="numeric"')}${f("ps", "Ombordagi soni", p.stock, 'type="number" min="0" inputmode="numeric"')}
    </div><div class="acts">${v ? `<button type="button" class="btn ghost" data-act="askprod" data-v="${v}">O'chirish</button>` : ""}<button class="btn">Saqlash</button></div></form>`);
    $("#pn").focus();
  }
  function saveProd(form) {
    const name = $("#pn").value.trim(), cat = $("#pc").value.trim(), price = +$("#pp").value, stockRaw = $("#ps").value, stock = +stockRaw;
    const ok = [mark("pn", name ? "" : "Mahsulot nomini yozing", ""), mark("pc", cat ? "" : "Toifani yozing", ""),
      mark("pp", Number.isInteger(price) && price > 0 ? "" : "Narxni butun so'mda yozing", ""), mark("ps", stockRaw !== "" && Number.isInteger(stock) && stock >= 0 ? "" : "0 yoki undan katta butun son yozing", "")];
    if (ok.includes(false)) return $("#" + ["pn", "pc", "pp", "ps"][ok.indexOf(false)]).focus();
    const v = +form.dataset.v;
    if (v) Object.assign(prod(v), { name, cat, price, stock });
    else products.push({ id: Math.max(0, ...products.map(p => p.id)) + 1, name, cat, price, stock });
    persist(); dlg.close(); render(); toast(v ? "Mahsulot yangilandi" : "Mahsulot qo'shildi");
  }
  const confirmBox = (t, d, yes, no) => show(`<div class="confirm">${ic("warn")}<h2>${t}</h2><p class="muted">${d}</p><div class="acts">${no}${yes}</div></div>`);
  const closeBtn = `<button class="btn ghost" data-act="close">Ortga</button>`;
  let pending = null; // tiklash uchun tanlangan fayl
  const mark = (id, err, help) => {
    const h = $(`#${id}h`), i = $("#" + id);
    h.textContent = err || help; h.classList.toggle("err", !!err); i.closest(".field").classList.toggle("bad", !!err);
    i.setAttribute("aria-invalid", !!err); return !err;
  };
  dlg.addEventListener("submit", e => {
    e.preventDefault();
    if (e.target.id === "pf") return saveProd(e.target);
    const status = +$("[name=kind]:checked").value;
    const name = $("#fc").value.trim(), p = prod(+$("#fp").value), q = +$("#fq").value;
    const okQ = mark("fq", !Number.isInteger(q) || q < 1 ? "1 yoki undan katta butun son yozing" : q > p.stock ? `Omborda faqat ${p.stock} ta bor` : "", "");
    const okN = mark("fc", name || status === 3 ? "" : "Yetkazib berish uchun ismini yozing", NAME_HELP);
    if (!okN) return $("#fc").focus(); if (!okQ) return $("#fq").focus();
    const id = ++lastId;
    p.stock -= q;
    orders.unshift({ id, date: midnight(), customer: name || WALK, productId: p.id, qty: q, total: p.price * q, status });
    persist(); dlg.close(); render(); toast(`Savdo saqlandi: ${fmt(p.price * q)} so'm`);
  });
  dlg.addEventListener("click", e => { if (e.target === dlg) {
    const r = dlg.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dlg.close();
  } });

  /* ---------- Hodisalar ---------- */
  const goOrders = () => { if (route() === "buyurtmalar") render(); else location.hash = "buyurtmalar"; };
  const acts = {
    new: openNew, close: () => dlg.close(), open: v => openOrder(+v),
    period: v => { st.period = +v; render(); }, table: () => { st.table = !st.table; render(); },
    status: v => { st.status = +v; st.page = 1; render(); }, page: v => { st.page = +v; render(); },
    sort: v => { if (st.sort === v) st.dir *= -1; else { st.sort = v; st.dir = v === "customer" ? 1 : -1; } st.page = 1; render(); },
    clear: () => { st.q = $("#q").value = ""; st.status = -1; render(); },
    cust: v => { st.q = $("#q").value = v; st.status = -1; st.page = 1; goOrders(); },
    next: v => { const o = orders.find(x => x.id === +v); o.status++; persist(); render(); openOrder(o.id); toast(`Holat: ${STATUSES[o.status]}`); },
    cancel: v => { const o = orders.find(x => x.id === +v); o.status = 4; prod(o.productId).stock += o.qty; persist(); render(); openOrder(o.id); toast("Buyurtma bekor qilindi, mahsulot omborga qaytdi"); },
    ask: v => show(`<div class="confirm">${ic("warn")}<h2>${v}-buyurtma o'chirilsinmi?</h2><p class="muted">Buyurtma hisobotlardan olib tashlanadi, mahsulot omborga qaytadi.</p>
      <div class="acts"><button class="btn ghost" data-act="open" data-v="${v}">Ortga</button><button class="btn" data-act="del" data-v="${v}">O'chirish</button></div></div>`),
    del: v => { const [o] = orders.splice(orders.findIndex(o => o.id === +v), 1); if (o.status !== 4) prod(o.productId).stock += o.qty; persist(); dlg.close(); render(); toast(`${v}-buyurtma o'chirildi`); },
  };
  Object.assign(acts, {
    dtper: v => { dt.p = +v; loadDetail(); render(); },
    dtrefresh: () => { loadDetail(true); render(); },
    lper: v => { ls.p = +v; ls.more = false; loadLoss(); render(); },
    lshop: v => { ls.shop = v; ls.more = false; render(); },
    smore: () => { stock.more = true; render(); }, srefresh: () => { loadStock(true); render(); },
    lmore: () => { ls.more = true; render(); },
    smday: v => setDay(v),
    smstep: v => { const d = sd.day ? sdDate() : midnight(); d.setDate(d.getDate() + +v); setDay(Billz.ymd(d)); },
    smrefresh: () => { loadShift(true); render(); },
    lrefresh: () => { loadLoss(true); render(); },
    ovrefresh: () => { loadOverview(true); render(); },
    bzrefresh: v => pull(storeBy(v)),
    theme: () => { settings.theme = isDark() ? "light" : "dark"; save(); paint(); },
    bzsave: bzSave,
    bzoff: v => { const s = storeBy(v); Billz.disconnect(s); $("#bz" + STORES.indexOf(s)).outerHTML = bzCard(s); toast(`${s.name} uzildi`); },
    prod: openProd,
    askprod: v => confirmBox(`${esc(prod(+v).name)} o'chirilsinmi?`, "Ro'yxatdan olinadi. Eski savdolar hisobotda qoladi.", `<button class="btn" data-act="delprod" data-v="${v}">O'chirish</button>`, `<button class="btn ghost" data-act="prod" data-v="${v}">Ortga</button>`),
    delprod: v => { prod(+v).gone = true; persist(); dlg.close(); render(); toast("Mahsulot o'chirildi"); },
    export: () => {
      const a = document.createElement("a"), d = new Date(), z = n => String(n).padStart(2, "0");
      a.href = URL.createObjectURL(new Blob([dump()], { type: "application/json" }));
      a.download = `joji-zaxira-${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}.json`;
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    },
    pickfile: () => $("#file").click(),
    restore: () => { useData(pending); pending = null; persist(); dlg.close(); render(); toast("Ma'lumotlar tiklandi"); },
    askwipe: () => confirmBox("Hamma ma'lumot o'chirilsinmi?", "Barcha mahsulot va savdolar o'chadi. Zaxira nusxasiz qaytarib bo'lmaydi.", `<button class="btn" data-act="wipe">Tozalash</button>`, closeBtn),
    wipe: () => { useData({ ps: [], os: [], lastId: 0 }); persist(); dlg.close(); st.q = $("#q").value = ""; st.status = -1; location.hash = "mahsulotlar"; render(); },
  });
  document.addEventListener("change", async e => {
    if (e.target.id !== "file" || !e.target.files[0]) return;
    const f = e.target.files[0]; e.target.value = "";
    try { pending = parseData(await f.text()); } catch { return toast("Bu fayl Joji zaxira nusxasi emas yoki buzilgan", true); }
    confirmBox("Nusxadan tiklansinmi?", `Faylda ${pending.ps.filter(p => !p.gone).length} ta mahsulot, ${pending.os.length} ta savdo bor. Hozirgi ma'lumotlar o'rniga yoziladi.`, `<button class="btn" data-act="restore">Tiklash</button>`, closeBtn);
  });
  addEventListener("storage", e => { if (e.key === DATA && e.newValue) { loadData(); render(); } });
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const { act, v } = b.dataset; acts[act](v);
    if (!b.isConnected && !dlg.open) [...document.querySelectorAll(`[data-act="${act}"]`)].find(x => x.dataset.v === v)?.focus({ preventScroll: true });
  });
  $("#q").addEventListener("input", e => { st.q = e.target.value; st.page = 1; goOrders(); });
  document.addEventListener("input", e => {
    const t = e.target;
    if (t.id === "goal") { settings.goal = +t.value; $("#goalv").textContent = t.value; t.style.setProperty("--p", goalP()); save(); }
    else if (t.dataset.set) { settings[t.dataset.set] = t.checked; save(); }
    else if (t.name === "theme") { settings.theme = t.value; save(); paint(); }
    else if (t.name === "per") { settings.period = st.period = +t.value; save(); }
  });
  const autoPull = () => { if (route() === "dokonlar") { if (openStore()) loadDetail(); else STORES.filter(s => Billz.get(s).token).forEach(pull); } };
  addEventListener("hashchange", () => { render(); scrollTo(0, 0); autoPull(); });
  setInterval(() => { if (document.hidden || dlg.open) return; if (route() === "umumiy") loadOverview(); if (route() === "smena") loadShift(); if (route() === "buyurtmalar") loadStock(); }, 6e4);
  let rt; addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(drawChart, 120); });
  const loaded = loadData();
  render(); autoPull();
  if (!loaded) toast("Saqlangan ma'lumotlarni o'qib bo'lmadi", true);
})();
