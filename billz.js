/* Billz bilan aloqa. Parol hech qayerda saqlanmaydi: u faqat kirish so'rovida yuboriladi,
   brauzerda esa Billz bergan kirish kaliti (token) turadi. Billz'dan faqat o'qiladi.
   Eslatma: bu Billz veb-saytining ichki API'si, rasmiy hujjati yo'q, Billz uni o'zgartirishi mumkin. */
(() => {
  const KEY = "joji-billz", PLATFORM = "7d4a4c38-dd84-4902-b744-0488b80a4c01";
  let db = { device: "", stores: {} };
  const load = () => { try { const d = JSON.parse(localStorage.getItem(KEY)); if (d && d.stores) db = d; } catch {} };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch {} };
  load();
  addEventListener("storage", e => { if (e.key === KEY) load(); });

  const uuid = () => {
    const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = b[6] & 15 | 64; b[8] = b[8] & 63 | 128;
    return [...b].map((x, i) => ([4, 6, 8, 10].includes(i) ? "-" : "") + x.toString(16).padStart(2, "0")).join("");
  };
  const get = s => db.stores[s.host] || {};
  const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  async function call(s, path, opt = {}) {
    if (!db.device) { db.device = uuid(); save(); }
    const headers = { "platform-id": PLATFORM, "device-guid": db.device, ...opt.headers };
    let r;
    try { r = await fetch(`https://${s.host}/api/${path}`, { ...opt, headers, signal: AbortSignal.timeout(45000) }); }
    catch { throw new Error("Billz bilan aloqa bo'lmadi. Internetni tekshiring."); }
    const body = await r.json().catch(() => null);
    return { status: r.status, ok: r.ok, body };
  }

  async function login(s, phone, password) {
    const r = await call(s, "v2/auth/web/login", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ company_id: s.companyId, phone, password }),
    });
    const token = r.body?.data?.token?.access_token;
    if (!r.ok || !token) {
      if (r.body?.error?.code === "MAX_DEVICES_LIMIT_REACHED") throw new Error("Billz'da qurilmalar soni to'lgan. Billz'dan eski qurilmani o'chiring.");
      if (r.body?.message === "not_allowed") throw new Error("Bu foydalanuvchiga Billz'ning veb-saytiga kirish ruxsat etilmagan.");
      if (r.status === 429) throw new Error("Juda ko'p urinish bo'ldi. Birozdan keyin qayta urining.");
      if (r.status >= 500) throw new Error("Billz serverida xato. Birozdan keyin qayta urining.");
      if (r.ok) throw new Error("Billz kutilmagan javob qaytardi, ulanib bo'lmadi.");
      throw new Error("Telefon raqami yoki parol noto'g'ri.");
    }
    db.stores[s.host] = { phone, token }; save();
  }

  /* Faqat telefon raqamini eslab qoladi: Billz'ga so'rov yubormaydi, ulanishga tegmaydi */
  const savePhone = (s, phone) => { load(); db.stores[s.host] = { ...get(s), saved: phone }; try { localStorage.setItem(KEY, JSON.stringify(db)); return true; } catch { return false; } };

  async function report(s, date, token, end, shopId) {
    const q = new URLSearchParams({ start_date: ymd(date), detalization: end ? "day" : "hour", seller_field: "sales_sum", currency: "UZS", product_group_field: "name", product_field: "net_sales" });
    if (end) q.set("end_date", ymd(end));
    if (shopId) q.set("shop_id", shopId);
    const body = await read(s, `v1/dashboard-report?${q}`, token);
    if (typeof body?.total_orders_price !== "number") throw new Error("Billz hisobotni bermadi. Birozdan keyin yangilang.");
    return body;
  }

  async function read(s, path, token, opt = {}) {
    const r = await call(s, path, { ...opt, headers: { ...opt.headers, Authorization: `Bearer ${token}` } });
    if (r.status === 401) {
      if (get(s).token === token) { db.stores[s.host] = { ...get(s), token: "", expired: true }; save(); }
      throw new Error("Billz kirish muddati tugagan. Sozlamalarda parolni qayta kiriting.");
    }
    if (r.status === 403) throw new Error("Bu foydalanuvchida Billz'dagi shu ma'lumotni ko'rish huquqi yo'q.");
    if (!r.ok) throw new Error("Billz hisobotni bermadi. Birozdan keyin yangilang.");
    return r.body;
  }

  /* Ixtiyoriy davr, kunlar bo'yicha */
  const period = (s, from, to) => report(s, from, get(s).token, to);

  /* Har bir filial alohida: to'lov turlari faqat filial bo'yicha so'ralganda ajraladi */
  async function branches(s, from, to) {
    const { token } = get(s), list = (await read(s, "v1/shop?limit=100&only_allowed=true", token))?.shops;
    if (!Array.isArray(list)) throw new Error("Billz filiallar ro'yxatini bermadi. Birozdan keyin yangilang.");
    return Promise.all(list.map(async x => ({ name: String(x.name), report: await report(s, from, token, ymd(from) === ymd(to) ? null : to, x.id) })));
  }

  /* Katalogning bitta sahifasi. POST bo'lsa ham bu qidiruv so'rovi, Billz'da hech narsani o'zgartirmaydi. */
  const catalogPage = (s, page, limit) => read(s, "v2/product-search-with-filters", get(s).token, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ archived_list: false, statistics: false, group_variations: false, limit, page }),
  });

  /* Sotilgan tovarlar hisoboti, bitta sahifa */
  const salesPage = (s, from, to, shopIds, page, limit, opt = {}) => read(s, `v1/product-general-table?${new URLSearchParams({ start_date: ymd(from), end_date: ymd(to), shop_ids: shopIds.join(","), currency: "UZS", page, limit, ...opt })}`, get(s).token);

  const shopIds = async s => ((await read(s, "v1/shop?limit=100&only_allowed=true", get(s).token))?.shops || []).map(x => x.id);

  /* Ziyonga sotilganlar: foyda bo'yicha o'sish tartibida, foyda manfiy bo'lgan joygacha o'qiladi */
  async function lossSales(s, from, to) {
    const ids = await shopIds(s), rows = [];
    for (let page = 1; page <= 40; page++) {
      const r = await salesPage(s, from, to, ids, page, 500, { sort_field: "net_profit", sort_direction: "asc" }), x = r?.products_stats_by_date;
      if (!Array.isArray(x)) { if (r?.count === 0) return rows; throw new Error("Billz sotuvlar hisobotini bermadi. Birozdan keyin yangilang."); }
      rows.push(...x.filter(p => p.net_profit < 0 && p.sold_measurement_value > 0));
      if (x.length < 500 || x[x.length - 1].net_profit >= 0) return rows;
    }
    return rows;
  }

  /* Omborda bor va sotuv narxi tannarxidan past tovarlar (har bir filial va partiya alohida) */
  async function belowCost(s) {
    const size = 500, seen = new Set(), rows = [], first = await catalogPage(s, 1, size), total = first?.count || 0;
    const take = r => (r?.products || []).forEach(x => {
      if (seen.has(x.id)) return; seen.add(x.id);
      (x.product_supply_stock || []).forEach(k => {
        const p = (x.shop_prices || []).find(y => y.shop_id === k.shop_id);
        if (!p || !(k.active_measurement_value > 0) || p.retail_currency !== "UZS" || p.supply_currency !== "UZS") return;
        const price = p.promo_price > 0 ? Math.min(p.promo_price, p.retail_price) : p.retail_price;
        if (price > 0 && k.supply_price > price) rows.push({ name: x.name, sku: x.sku, shop: k.shop_name, qty: k.active_measurement_value, cost: k.supply_price, price });
      });
    });
    take(first);
    const pages = []; for (let p = 2; p <= Math.ceil(total / size); p++) pages.push(p);
    await Promise.all([0, 1, 2].map(async () => { while (pages.length) take(await catalogPage(s, pages.shift(), size)); }));
    return { rows, total, checked: seen.size };
  }

  /* Yopilgan smena yozuvi: kassadan yuborilgan va qabul qilingan summa (Billz'da "Smenalarni yopish"). Vaqtlari UTC'da keladi. */
  async function closing(s, id, token) {
    const r = await read(s, `v1/transactions/shift-close/${id}`, token);
    if (typeof r?.sent_amount !== "number") throw new Error("Billz bu smenaning yuborilgan summasini bermadi.");
    const sum = (p, k) => (p.currencies || []).filter(x => x.currency_name === "UZS").reduce((t, x) => t + Math.abs(+x[k] || 0), 0);
    return { status: r.status, sent: Math.abs(r.sent_amount), got: Math.abs(+r.received_amount || 0), receiver: r.receiver || "", gotAt: r.received_date ? r.received_date.replace(" ", "T") + "Z" : "",
      types: (r.payment_methods || []).map(p => ({ name: p.payment_method_name, sent: sum(p, "amount"), got: sum(p, "received_amount") })) };
  }

  /* Har bir kassaning hozirgi smenasi, yopiq bo'lsa oxirgi yopilgani. Faqat o'qiladi, smena bu yerdan yopilmaydi. */
  async function shifts(s) {
    const { token } = get(s), boxes = [];
    for (let page = 1; page <= 20; page++) {
      const r = await read(s, `v1/cashbox-shifts?limit=50&page=${page}`, token), x = r?.cashboxes || (r?.count === 0 ? [] : null);
      if (!Array.isArray(x)) throw new Error("Billz kassalar ro'yxatini bermadi. Birozdan keyin yangilang.");
      boxes.push(...x);
      if (x.length < 50 || boxes.length >= r.count) break;
    }
    return Promise.all(boxes.map(async x => {
      const open = x.last_history?.action_type === "open", box = { id: x.id, name: String(x.name || ""), shop: String(x.shop?.name || ""), open, at: x.last_history?.created_at || "", shift: null, error: "" };
      if (!open && !x.external_id) return box;
      try {
        const d = await read(s, open ? `v1/cashbox/${x.id}/shift` : `v1/cashbox-shift/${x.external_id}`, token);
        if (!Array.isArray(d?.amount?.payment_methods)) throw new Error("Billz bu smenaning summalarini bermadi.");
        if (!open) box.close = await closing(s, x.external_id, token);
        box.shift = d;
      } catch (e) { box.error = e.message; }
      return box;
    }));
  }

  /* Tanlangan kunning smenalari. Smena ko'pincha yarim tundan keyin yopiladi, shuning uchun u yopilgan sanaga emas,
     ishlagan kuniga tegishli: tushki 12:00 qaysi kun smena ichiga tushsa, o'sha kun. Tushni qamramagan qisqa smena o'rtasi bo'yicha. */
  const time = t => new Date(String(t).replace(" ", "T"));
  const inDay = (from, to, day) => {
    const noon = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 12);
    if (from <= noon && noon <= to) return true;
    const first = new Date(from); first.setHours(12, 0, 0, 0); if (first < from) first.setDate(first.getDate() + 1);
    return first > to && ymd(new Date((+from + +to) / 2)) === ymd(day);
  };
  async function shiftsOn(s, day) {
    const { token } = get(s), list = [], d = n => ymd(new Date(day.getFullYear(), day.getMonth(), day.getDate() + n));
    for (let page = 1; page <= 20; page++) {
      const r = await read(s, `v1/cashbox-shift?limit=100&page=${page}&start_date_start=${d(-7)}&start_date_end=${d(1)}`, token), x = r?.shifts || (r?.count === 0 ? [] : null);
      if (!Array.isArray(x)) throw new Error("Billz smenalar tarixini bermadi. Birozdan keyin yangilang.");
      list.push(...x);
      if (x.length < 100 || list.length >= r.count) break;
    }
    return Promise.all(list.map(x => ({ x, open: !x.closed_user?.id })).filter(({ x, open }) => inDay(time(x.opened_time), open ? new Date() : time(x.closed_time), day)).map(async ({ x, open }) => {
      const box = { id: x.external_id, name: String(x.cashbox?.name || ""), shop: String(x.shop?.name || ""), open, at: open ? x.opened_time : x.closed_time, shift: null, error: "" };
      try {
        const r = await read(s, `v1/cashbox-shift/${x.external_id}`, token);
        if (!Array.isArray(r?.amount?.payment_methods)) throw new Error("Billz bu smenaning summalarini bermadi.");
        if (!open) box.close = await closing(s, x.external_id, token);
        box.shift = r;
      } catch (e) { box.error = e.message; }
      return box;
    }));
  }

  /* Bugungi va kechagi savdo. Bir vaqtda bitta so'rov. */
  const busy = {};
  function refresh(s) {
    return busy[s.host] ||= (async () => {
      const { token } = get(s); if (!token) return;
      const now = new Date(), y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
      try {
        const [a, b] = await Promise.all([report(s, now, token), report(s, y, token)]);
        if (get(s).token !== token) return; // shu orada uzilgan
        db.stores[s.host] = { ...get(s), error: "", data: {
          at: Date.now(), day: ymd(now), total: a.total_orders_price, prev: b.total_orders_price, checks: a.transactions?.total ?? null,
          shops: (a.shops || []).map(x => ({ name: String(x.shop_name), total: +x.total_price || 0 })),
        } };
      } catch (e) { if (get(s).phone) db.stores[s.host] = { ...get(s), error: e.message }; }
      save();
    })().finally(() => delete busy[s.host]);
  }

  function disconnect(s) {
    const { token } = get(s);
    delete db.stores[s.host]; save();
    if (token) call(s, "v1/auth/logout", { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
  }
  window.Billz = { get, login, savePhone, refresh, period, branches, lossSales, belowCost, shifts, shiftsOn, ymd, disconnect, isBusy: s => !!busy[s.host], today: () => ymd(new Date()) };
})();
