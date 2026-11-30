/* ==========================================
   APEX FINANCE — pocket money, balance and spending analysis
   Storage keys:
     apexFinanceTx        [ { id, kind:"in"|"out", amount, category, note, date, createdAt } ]
     apexFinanceSettings  { opening }   money you had before the first entry
   Balance = opening + money in − money out.
   "I currently have ₹X" simply recalculates `opening` so the balance equals X.
   Everything stays on this device, like the rest of APEX.
   ========================================== */
(() => {
  const TX_KEY = "apexFinanceTx", SET_KEY = "apexFinanceSettings";
  const C = window.ApexCharts;
  if (!C) { console.error("APEX finance: charts.js did not load."); return; }
  const h = C.h, money = C.money;
  const $ = id => document.getElementById(id);

  const OUT_CATS = ["Food & snacks", "Travel", "Games & apps", "Shopping", "Books & stationery", "Entertainment", "Friends & outings", "Other"];
  const IN_CATS = ["Pocket money", "Gift", "Earned", "Other"];
  const SMALL_PURCHASE = 100;           /* "small" spends, for the habit insight */
  const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const DAY_FULL = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

  let tx = [], settings = { opening: 0 };
  let kind = "out", range = "month", shown = 30;

  const round2 = n => Math.round(n * 100) / 100;
  const sum = list => list.reduce((a, t) => a + t.amount, 0);

  function colourFor(category) {
    const i = OUT_CATS.indexOf(category);
    if (category === "Other") return "#7c8798";
    return C.PALETTE[(i >= 0 ? i : category.length) % C.PALETTE.length];
  }

  /* ---------- data ---------- */
  function load() {
    const raw = typeof readStorage === "function" ? readStorage(TX_KEY, []) : [];
    tx = (Array.isArray(raw) ? raw : [])
      .filter(t => t && (t.kind === "in" || t.kind === "out") && Number(t.amount) > 0 && C.parseKey(t.date))
      .map(t => ({ ...t, amount: Number(t.amount), category: String(t.category || "Other"), note: String(t.note || "") }));
    const s = typeof readStorage === "function" ? readStorage(SET_KEY, null) : null;
    settings = { opening: s && Number.isFinite(Number(s.opening)) ? Number(s.opening) : 0 };
  }
  const persistTx = () => typeof writeStorage === "function" ? writeStorage(TX_KEY, tx) : false;
  const persistSettings = () => typeof writeStorage === "function" ? writeStorage(SET_KEY, settings) : false;

  const totalIn = () => sum(tx.filter(t => t.kind === "in"));
  const totalOut = () => sum(tx.filter(t => t.kind === "out"));
  const balance = () => round2(settings.opening + totalIn() - totalOut());

  /* The period the analytics look at. */
  function bounds() {
    const end = C.today();
    let start;
    if (range === "week") start = C.addDays(end, -6);
    else if (range === "30") start = C.addDays(end, -29);
    else if (range === "month") start = end.slice(0, 8) + "01";
    else {
      const dates = tx.map(t => t.date).sort();
      start = dates.length && dates[0] < end ? dates[0] : end;
    }
    return { start, end, days: Math.max(1, C.dayDiff(start, end) + 1) };
  }
  const inRange = (t, b) => t.date >= b.start && t.date <= b.end;

  /* ---------- actions ---------- */
  function setBalance() {
    const msg = $("fnBalMsg"), raw = $("fnBalInput").value;
    const value = Number(raw);
    if (raw === "" || !Number.isFinite(value) || value < 0) { msg.textContent = "Enter how much money you have right now (0 or more)."; return; }
    const before = settings.opening;
    settings.opening = round2(value - (totalIn() - totalOut()));
    if (!persistSettings()) { settings.opening = before; msg.textContent = "Could not save the balance."; return; }
    $("fnBalInput").value = "";
    msg.textContent = `Balance set to ${money(value)}. APEX adjusts it as you add money in and out.`;
    renderFinance();
  }
  function addTransaction() {
    const msg = $("fnMsg");
    const amount = round2(Number($("fnAmount").value)), category = $("fnCategory").value;
    const date = $("fnDate").value, note = $("fnNote").value.trim();
    if ($("fnAmount").value === "" || !Number.isFinite(amount) || amount <= 0) { msg.textContent = "Enter an amount greater than 0."; return; }
    if (amount > 10000000) { msg.textContent = "That amount looks too large. Check it."; return; }
    if (!date) { msg.textContent = "Select a date."; return; }
    tx.push({ id: "fx-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), kind, amount, category, note, date, createdAt: new Date().toISOString() });
    if (!persistTx()) { tx.pop(); msg.textContent = "Could not save this entry."; return; }
    msg.textContent = kind === "out" ? `Saved: ${money(amount)} spent on ${category}.` : `Saved: ${money(amount)} received (${category}).`;
    $("fnAmount").value = ""; $("fnNote").value = "";
    renderFinance();
  }
  function removeTransaction(id) {
    tx = tx.filter(t => t.id !== id);
    persistTx(); renderFinance();
  }
  function setKind(next) {
    kind = next;
    $("fnOut").classList.toggle("on", kind === "out");
    $("fnIn").classList.toggle("on", kind === "in");
    $("fnCategoryLabel").textContent = kind === "out" ? "WHAT FOR" : "WHERE FROM";
    const sel = $("fnCategory"); sel.replaceChildren();
    (kind === "out" ? OUT_CATS : IN_CATS).forEach(c => sel.appendChild(new Option(c, c)));
    $("fnSave").textContent = kind === "out" ? "SAVE SPENDING" : "SAVE MONEY IN";
  }

  /* ---------- page shell, built once ---------- */
  function buildShell(root) {
    root.innerHTML = `
      <section class="section am-first">
        <h2>Money Right Now</h2>
        <div class="card am-balance">
          <p class="am-balance-label">CURRENT BALANCE</p>
          <strong class="am-balance-value" id="fnBalance">₹0</strong>
          <p class="am-muted" id="fnBalanceSub"></p>
          <div class="am-inline">
            <input id="fnBalInput" type="number" min="0" step="0.01" inputmode="decimal" placeholder="I have ₹ … right now" aria-label="Money you have right now"/>
            <button id="fnBalSet" type="button">SET BALANCE</button>
          </div>
          <p class="am-msg" id="fnBalMsg" role="status">Type what you actually have in hand right now. From then on, APEX keeps it updated as you log money in and out.</p>
        </div>
      </section>
      <section class="section">
        <h2>Add Money In or Out</h2>
        <div class="card">
          <div class="am-form">
            <label>TYPE</label>
            <div class="am-seg"><button id="fnOut" type="button" class="secondary on">MONEY OUT</button><button id="fnIn" type="button" class="secondary">MONEY IN</button></div>
            <label for="fnAmount">AMOUNT (₹)</label><input id="fnAmount" type="number" min="0" step="0.01" inputmode="decimal" placeholder="e.g. 120"/>
            <label for="fnCategory" id="fnCategoryLabel">WHAT FOR</label><select id="fnCategory"></select>
            <label for="fnDate">DATE</label><input id="fnDate" type="date"/>
            <label for="fnNote">NOTE (OPTIONAL)</label><input id="fnNote" maxlength="80" placeholder="e.g. Vada pav with friends"/>
            <button id="fnSave" type="button">SAVE SPENDING</button>
            <p class="am-msg" id="fnMsg" role="status"></p>
          </div>
        </div>
      </section>
      <section class="section">
        <div class="am-section-head">
          <div><h2>Spending Analysis</h2><p class="subtitle">Where it goes, how often, and when.</p></div>
          <select id="fnRange" aria-label="Period to analyse">
            <option value="month">THIS MONTH</option><option value="week">LAST 7 DAYS</option><option value="30">LAST 30 DAYS</option><option value="all">ALL TIME</option>
          </select>
        </div>
        <div class="stats-grid am-stats" id="fnStats"></div>
        <div class="am-grid">
          <div class="card am-chart"><h3>WHERE IT GOES</h3><div id="fnCatBars"></div></div>
          <div class="card am-chart"><h3>SHARE OF SPENDING</h3><div id="fnDonut"></div></div>
          <div class="card am-chart wide"><h3>DAILY SPENDING · LAST 30 DAYS</h3><div id="fnDaily"></div></div>
          <div class="card am-chart"><h3>SPENDING BY WEEKDAY</h3><div id="fnWeekday"></div></div>
          <div class="card am-chart"><h3>WHAT THE NUMBERS SAY</h3><div id="fnInsights"></div></div>
          <div class="card am-chart wide"><h3>HOW OFTEN YOU SPEND, BY CATEGORY</h3><div class="am-tablewrap" id="fnFreq"></div></div>
        </div>
      </section>
      <section class="section">
        <h2>History</h2>
        <div class="card"><div id="fnHistory"></div></div>
      </section>`;
    $("fnDate").value = C.today();
    setKind("out");
    $("fnOut").addEventListener("click", () => setKind("out"));
    $("fnIn").addEventListener("click", () => setKind("in"));
    $("fnSave").addEventListener("click", addTransaction);
    $("fnBalSet").addEventListener("click", setBalance);
    $("fnRange").addEventListener("change", e => { range = e.target.value; renderAnalysis(); });
    $("fnHistory").addEventListener("click", e => {
      const del = e.target.closest("[data-del]"); if (del) removeTransaction(del.dataset.del);
      if (e.target.closest("[data-more]")) { shown += 30; renderHistory(); }
    });
  }

  /* ---------- rendering ---------- */
  function statCard(label, value, sub) {
    const card = h("div", "card stat-card");
    card.append(h("p", "", label), h("strong", "", value));
    if (sub) card.appendChild(h("small", "", sub));
    return card;
  }
  function renderBalance() {
    const bal = balance(), node = $("fnBalance");
    node.textContent = money(bal);
    node.classList.toggle("am-money-out", bal < 0);
    $("fnBalanceSub").textContent = `${money(totalIn())} in · ${money(totalOut())} out, all time`;
  }

  function groupByCategory(list) {
    const map = new Map();
    list.forEach(t => {
      if (!map.has(t.category)) map.set(t.category, []);
      map.get(t.category).push(t);
    });
    return [...map.entries()].map(([category, items]) => ({ category, items, total: sum(items), count: items.length }))
      .sort((a, b) => b.total - a.total);
  }

  function renderAnalysis() {
    const b = bounds();
    const spend = tx.filter(t => t.kind === "out" && inRange(t, b));
    const income = tx.filter(t => t.kind === "in" && inRange(t, b));
    const spent = sum(spend), cats = groupByCategory(spend);
    const spendDays = new Set(spend.map(t => t.date)).size;
    const perDay = spent / b.days;

    /* stat cards */
    const stats = $("fnStats"); stats.replaceChildren();
    const top = cats[0];
    stats.append(
      statCard("TOTAL SPENT", money(spent), `${spend.length} purchase${spend.length === 1 ? "" : "s"}`),
      statCard("MONEY IN", money(sum(income))),
      statCard("AVERAGE PER DAY", money(round2(perDay)), `over ${b.days} day${b.days === 1 ? "" : "s"}`),
      statCard("SPENDING DAYS", `${spendDays} / ${b.days}`, b.days ? Math.round(spendDays / b.days * 100) + "% of days" : ""),
      statCard("BIGGEST CATEGORY", top ? top.category : "—", top && spent ? Math.round(top.total / spent * 100) + "% of spending" : "")
    );

    /* where it goes */
    C.bars($("fnCatBars"), cats.map(c => ({
      label: c.category, value: c.total, colour: colourFor(c.category),
      display: `${money(c.total)} · ${Math.round(c.total / spent * 100)}%`
    })), "No spending in this period.");
    C.donut($("fnDonut"), cats.map(c => ({ label: c.category, value: c.total, colour: colourFor(c.category) })),
      { big: money(spent), small: "SPENT" }, "No spending in this period.");

    /* last 30 days, whatever the period */
    const today = C.today(), perDate = new Map();
    tx.filter(t => t.kind === "out").forEach(t => perDate.set(t.date, (perDate.get(t.date) || 0) + t.amount));
    const days = [];
    for (let i = 29; i >= 0; i--) {
      const key = C.addDays(today, -i), v = round2(perDate.get(key) || 0);
      days.push({ label: C.shortDate(key), value: v, title: `${C.shortDate(key)}: ${money(v)}` });
    }
    C.columns($("fnDaily"), days, { labelEvery: 5, yFormat: v => "₹" + v, aria: "Spending per day, last 30 days" });

    /* weekday */
    const wk = DAY_NAMES.map((name, i) => ({ label: name, value: 0, count: 0, i }));
    spend.forEach(t => { const w = C.weekday(t.date); wk[w].value += t.amount; wk[w].count++; });
    wk.forEach(w => { w.value = round2(w.value); w.title = `${DAY_FULL[w.i]}: ${money(w.value)} over ${w.count} purchase${w.count === 1 ? "" : "s"}`; });
    if (spent > 0) C.columns($("fnWeekday"), wk, { yFormat: v => "₹" + v, aria: "Spending by weekday" });
    else C.empty($("fnWeekday"), "No spending in this period.");

    renderFrequency(cats, b, spent);
    renderInsights({ b, spend, cats, spent, perDay, wk });
  }

  function renderFrequency(cats, b, spent) {
    const box = $("fnFreq"); box.replaceChildren();
    if (!cats.length) { box.appendChild(h("p", "am-empty", "No spending in this period.")); return; }
    const table = h("table", "am-table"), head = h("tr");
    ["CATEGORY", "PURCHASES", "HOW OFTEN", "AVG PER PURCHASE", "TOTAL", "SHARE"].forEach(t => head.appendChild(h("th", "", t)));
    table.appendChild(h("thead")).appendChild(head);
    const body = h("tbody");
    const often = count => { const gap = b.days / count; return gap <= 1.2 ? "about daily" : `every ${Math.round(gap * 10) / 10} days`; };
    cats.forEach(c => {
      const tr = h("tr");
      const name = h("td", "am-strong"), dot = h("i", "am-dot"); dot.style.background = colourFor(c.category);
      name.append(dot, document.createTextNode(" " + c.category));
      tr.append(name, h("td", "", String(c.count)), h("td", "", often(c.count)), h("td", "", money(round2(c.total / c.count))), h("td", "", money(c.total)), h("td", "", Math.round(c.total / spent * 100) + "%"));
      body.appendChild(tr);
    });
    const all = h("tr", "am-total");
    const n = cats.reduce((a, c) => a + c.count, 0);
    all.append(h("td", "am-strong", "EVERYTHING"), h("td", "", String(n)), h("td", "", often(n)), h("td", "", money(round2(spent / n))), h("td", "", money(spent)), h("td", "", "100%"));
    body.appendChild(all);
    table.appendChild(body); box.appendChild(table);
  }

  function renderInsights({ b, spend, cats, spent, perDay, wk }) {
    const box = $("fnInsights"); box.replaceChildren();
    if (!spend.length) { box.appendChild(h("p", "am-empty", "Log some spending and the patterns appear here.")); return; }
    const items = [];
    const top = cats[0];
    items.push({ tone: "info", title: "BIGGEST DRAIN", text: `${top.category} takes ${Math.round(top.total / spent * 100)}% of your spending (${money(top.total)}).` });
    const freq = [...cats].sort((a, b2) => b2.count - a.count)[0];
    items.push({ tone: "info", title: "MOST FREQUENT", text: `${freq.category}: ${freq.count} purchase${freq.count === 1 ? "" : "s"}, ${money(round2(freq.total / freq.count))} each on average.` });
    const day = [...wk].sort((a, b2) => b2.value - a.value)[0];
    if (day.value > 0) items.push({ tone: "info", title: "BUSIEST DAY", text: `${DAY_FULL[day.i]} is when most of it goes: ${money(day.value)} in this period.` });
    const small = spend.filter(t => t.amount < SMALL_PURCHASE);
    if (small.length >= 3) items.push({ tone: "warn", title: "SMALL SPENDS ADD UP", text: `${small.length} purchases under ${money(SMALL_PURCHASE)} came to ${money(sum(small))}, which is ${Math.round(sum(small) / spent * 100)}% of everything you spent.` });
    const biggest = [...spend].sort((a, b2) => b2.amount - a.amount)[0];
    items.push({ tone: "info", title: "BIGGEST SINGLE SPEND", text: `${money(biggest.amount)} on ${biggest.category}, ${C.shortDate(biggest.date)}${biggest.note ? " (" + biggest.note + ")" : ""}.` });
    const bal = balance();
    if (bal <= 0) items.push({ tone: "bad", title: "BALANCE", text: bal === 0 ? "You are at zero." : `You are ${money(-bal)} below zero. Check your entries or set your balance again.` });
    else if (perDay > 0) items.push({ tone: bal / perDay < 7 ? "bad" : "good", title: "HOW LONG IT LASTS", text: `At ${money(round2(perDay))} a day, your ${money(bal)} lasts about ${Math.max(1, Math.floor(bal / perDay))} more day${Math.floor(bal / perDay) === 1 ? "" : "s"}.` });
    if (range === "month") {
      const now = C.parseKey(b.end), daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
      items.push({ tone: "info", title: "MONTH PACE", text: `At this rate you will spend about ${money(Math.round(perDay * daysInMonth))} this month.` });
    }
    const list = h("ul", "am-insights");
    items.forEach(i => { const li = h("li", "am-insight " + i.tone); li.append(h("strong", "", i.title), h("span", "", i.text)); list.appendChild(li); });
    box.appendChild(list);
  }

  function renderHistory() {
    const box = $("fnHistory"); box.replaceChildren();
    if (!tx.length) { box.appendChild(h("p", "am-empty", "Nothing logged yet. Set your balance, then add what you spend.")); return; }
    const list = [...tx].sort((a, b) => b.date.localeCompare(a.date) || String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
    list.slice(0, shown).forEach(t => {
      const row = h("div", "record-row"), details = h("div", "record-details");
      const amount = h("strong", t.kind === "in" ? "am-money-in" : "am-money-out", (t.kind === "in" ? "+" : "−") + money(t.amount).replace("−", ""));
      details.append(amount, h("p", "", `${t.date} · ${t.category}${t.note ? " · " + t.note : ""}`));
      const del = h("button", "record-delete", "DELETE"); del.type = "button"; del.dataset.del = t.id;
      row.append(details, del); box.appendChild(row);
    });
    if (list.length > shown) { const more = h("button", "secondary am-more", `SHOW MORE (${list.length - shown} older)`); more.type = "button"; more.dataset.more = "1"; box.appendChild(more); }
  }

  function renderFinance() {
    if (!$("fnStats")) return;
    load();
    renderBalance(); renderAnalysis(); renderHistory();
  }

  function init() {
    const root = $("financeRoot");
    if (!root) return;
    buildShell(root);
    renderFinance();
    if (window.ApexDate && ApexDate.onDayChange)
      ApexDate.onDayChange(() => { const d = $("fnDate"); if (d) d.value = C.today(); renderFinance(); });
  }
  window.renderFinance = renderFinance;
  if (window.ApexBoot) ApexBoot.step("finance-page", init); else init();
})();
