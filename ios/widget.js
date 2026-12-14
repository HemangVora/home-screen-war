// Home Screen War, the iPhone and iPad build.
// One shared rope: every widget shows the same score, and this one pulls for iPhone.
const HOST = "home-screen-war.vercel.app", SITE = "https://" + HOST + "/", TEAM = "ios";
const MAX = 20, REFILL = 180000;   // 20 pulls, 1 back every 3 minutes

// from start.js, as it is
const FULL = { maxWidth: "infinity", maxHeight: "infinity" };
const system = ({ ground = { light: "#FFFFFF", dark: "#1F1F1F" }, well = { light: "#F4F4F4", dark: "#2C2C2C" }, ink = { light: "#1A1A1A", dark: "#EFEFEF" }, gray = { light: "#1A1A1AB3", dark: "#EFEFEFB3" }, accent = ink, muted = { light: "#1A1A1A9E", dark: "#EFEFEF8C" } } = {}) => {
  const t = (s, font, weight, o = {}) => Text(String(s), { font, weight, color: ink, lineLimit: 1, ...o });
  return { ground, well, ink, gray, accent, muted, t, second: (s, font = 15, o = {}) => t(s, font, "regular", { color: gray, ...o }),
    root: { containerBackground: { linear: [ground, ground] }, tint: accent, color: ink, lineGap: 3, padding: 4, ...FULL } }; };

const DAY = 86400000;
const dayAt = (year, month, day) => Date.UTC(year, month - 1, day) / DAY;                                           // month: 1 to 12. dayAt(2026, 11, 31) is Dec 1
const FORMATS = new Map(), formatOf = (locale, options) => { const key = locale + JSON.stringify(options); if (!FORMATS.has(key)) FORMATS.set(key, new Intl.DateTimeFormat(locale, options)); return FORMATS.get(key); };   // each format is made 1 time: to make one is slow
const dayOf = (when, zone) => {   // NaN when there is no date: null, "", a text that is no date. Guard it, and show a dash
  if (typeof when === "string" && /^\d{4}-\d{2}-\d{2}([T ][\d:.]+)?$/.test(when)) return dayAt(+when.slice(0, 4), +when.slice(5, 7), +when.slice(8, 10));
  if (typeof when === "number" && Math.abs(when) < 1e7) return when;   // a day already
  const date = new Date(typeof when === "number" && when >= 1e9 && when < 4e9 ? when * 1000 : when ?? NaN), p = {};   // 1e9 to 4e9 are the seconds of 2001 to 2096. As ms they would be 5 weeks of 1970
  if (isNaN(date)) return NaN;
  for (const { type, value } of formatOf("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(date)) p[type] = +value;
  return dayAt(p.year, p.month, p.day);
};
const sayDay = (day, locale, options = { weekday: "short", month: "short", day: "numeric" }) => formatOf(locale, { ...options, timeZone: "UTC" }).format(new Date(day * DAY));   // the weekday and the date from 1 number: "Sat, Nov 14"
const daysFrom = (first, n) => Array.from({ length: n }, (_, i) => first + i);                                      // a forecast: daysFrom(dayOf(now, zone), 5)

const P = (light, dark) => ({ light, dark });
const IOS = P("#D43425", "#FF6B5C"), AND = P("#2459E0", "#6E9BFF"), ON = P("#FFFFFF", "#2B0B07");   // coral for iPhone, blue for Android, the ink on the button
const { t, second, ground, well, ink, gray, root: base } = system({ ground: P("#FFFFFF", "#0D0F14"), well: P("#E6E9EF", "#23262F"), ink: P("#14161C", "#F2F3F5"), gray: P("#14161CB3", "#F2F3F5B3"), accent: IOS });

// The pulls that are left now, the start of the 3 minutes that run, and when the next pull comes (0: full).
const energy = (s, now) => {
  const since = Math.min(s.since, now), got = s.energy >= MAX ? 0 : Math.floor((now - since) / REFILL), n = Math.min(MAX, s.energy + got);
  return { n, base: since + got * REFILL, next: n >= MAX ? 0 : since + (got + 1) * REFILL };
};
const utcDay = now => dayOf(now, "UTC");   // the server counts "today" by the UTC day, so my own pulls do too
const whole = v => (Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
// Takes the score of a reply. False if the reply has none.
const take = (s, j, now) => {
  if (!j || typeof j.ios !== "number" || typeof j.android !== "number") return false;
  s.ios = whole(j.ios); s.android = whole(j.android); s.today = [whole(j.today?.ios), whole(j.today?.android)];
  s.history = (Array.isArray(j.history) ? j.history : []).filter(Number.isFinite).slice(-24); s.at = now;
  return true;
};

widget = {
  layout: 2,
  initialState: { ios: 0, android: 0, today: [0, 0], history: [], at: 0, energy: MAX, since: 0, log: {}, miss: 0 },   // at: when the score was read. log: my pulls by UTC day, the last 7. miss: the last pull was not counted
  refreshMinutes: 15,
  async load(ctx) {
    const r = await fetch(SITE + "api/score");
    if (!r.ok) throw new Error("The score did not load (" + r.status + ")");
    if (!take(ctx.state, await r.json(), ctx.now)) throw new Error("The score came in a form that this widget does not know");
    ctx.state.miss = 0;
  },
  // Pictures ahead, so the button and the count are right with no reload: one when the next pull comes back,
  // then one at every second pull (6 minutes: each picture costs memory), and one when all 20 are back.
  timeline(ctx) {
    const e = energy(ctx.state, ctx.now), out = [];
    for (let n = e.n + 1, at = e.next; at && n <= MAX; n += 2, at += 2 * REFILL) out.push({ at: at + 500, state: {} });
    if (e.next && (MAX - e.n) % 2 === 0) out.push({ at: e.next + (MAX - e.n - 1) * REFILL + 500, state: {} });
    return out;
  },
  actions: {
    async pull(ctx) {
      const s = ctx.state, e = energy(s, ctx.now);
      if (e.n < 1) return widget.load(ctx);   // nothing to spend
      let r = null, j = null;
      try {
        r = await fetch(SITE + "api/pull", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ team: TEAM }) });
        j = await r.json();
      } catch (_) {}
      const scored = take(s, j, ctx.now);   // a refusal carries the score too
      if (!r || !r.ok || j?.ok === false) { s.miss = 1; return; }   // too fast, offline, server down: the pull is not spent
      if (!scored) {   // counted, but the reply had no score in it: add the pull here
        s.ios += 1; s.today = [s.today[0] + 1, s.today[1]];
        if (s.history.length) s.history = [...s.history.slice(0, -1), s.ios - s.android];
      }
      const day = utcDay(ctx.now), log = { [day]: (s.log[day] || 0) + 1 };
      for (const d of daysFrom(day - 6, 6)) if (s.log[d]) log[d] = s.log[d];
      s.since = e.n >= MAX ? ctx.now : e.base; s.energy = e.n - 1; s.log = log; s.miss = 0;
    },
    async refresh(ctx) { await widget.load(ctx); },
  },
  leftOut: { small: ["refresh"] },
  render(ctx) {
    const s = ctx.state, f = ctx.family, W = ctx.width, e = energy(s, ctx.now), all = s.ios + s.android;
    const lead = Math.abs(s.ios - s.android), ahead = s.ios > s.android ? "iPhone" : "Android", tone = !lead ? ink : s.ios > s.android ? IOS : AND;
    const num = (n, short) => new Intl.NumberFormat(ctx.locale, n >= (short ? 1e4 : 1e5) ? { notation: "compact", maximumSignificantDigits: short ? 3 : 4 } : {}).format(n);
    const live = { monospacedDigit: true, contentTransition: "numericText" }, name = (color, font = 15) => ({ font, weight: "semibold", color, lineLimit: 1 });

    // The score: who leads, and by how much. A tap opens the scoreboard.
    const score = font => VStack({ align: "leading", spacing: 0, maxWidth: "infinity", frameAlign: "leading" },
      second(lead ? ahead + " leads by" : "Tied at", 15, { height: 18, minScale: 0.87 }),
      t(num(lead || s.ios, true), font, "bold", { color: tone, height: Math.round(font * 1.2), minScale: 0.6, contentTransition: "numericText", accentable: true }));

    // The rope runs from edge to edge. Coral is iPhone's share of all pulls, blue is Android's, the knot is where they meet.
    const rope = (h, thick) => {
      const x = Math.max(20, Math.min(W - 20, all ? (W * s.ios) / all : W / 2)), pct = all ? Math.round((100 * s.ios) / all) : 50;
      return ZStack({ align: "leading", width: W, height: h, label: "iPhone " + pct + " percent, Android " + (100 - pct) + " percent" },
        HStack({ spacing: 0 }, Rectangle({ fill: IOS, width: x, height: thick }), Rectangle({ fill: AND, width: W - x, height: thick })),
        Circle({ fill: ground, width: h, height: h, offset: { x: x - h / 2 } }),
        Circle({ fill: ink, width: h - 6, height: h - 6, offset: { x: x - h / 2 + 3 } }));
    };

    // The main control: Pull while pulls are left. With none it counts down to the next one, and a tap reads the score again.
    const main = (w, h, count) => (e.n > 0
      ? Button({ action: "pull" }, HStack({ spacing: 4, width: w, height: h, padding: { horizontal: 14 }, background: IOS, clip: "capsule" },
          Text("Pull", { font: 15, weight: "bold", color: ON }),
          count ? [Spacer({ minLength: 0 }), Icon(s.miss ? "warning-circle" : "lightning", { font: 17, style: "fill", color: ON, label: s.miss ? "Not counted" : "Energy" }), t(e.n, 15, "bold", { color: ON, ...live })] : null))
      : Button({ action: "refresh" }, HStack({ spacing: 4, width: w, height: h, padding: { horizontal: 14 }, background: well, clip: "capsule" },
          count ? Text("Next", { font: 15, weight: "semibold", color: gray, lineLimit: 1 }) : Icon("hourglass-medium", { font: 17, color: gray, label: "Next pull in" }), Spacer({ minLength: 0 }),
          Text({ timerInterval: [e.next - REFILL, e.next], countsDown: true, font: 15, weight: "semibold", monospacedDigit: true, color: ink, width: 44, textAlign: "trailing" }))));

    const root = { ...base, design: "rounded", fullBleed: true, padding: 0, spacing: 0 };
    // Small: both names over their ends of the rope, and the lead on the side that leads.
    if (f === "small") return VStack(root,
      VStack({ spacing: 2, padding: { top: 20, horizontal: 20 }, height: 79 },
        HStack({ spacing: 0, height: 16 }, Text("iPhone", name(IOS, 13)), Spacer({ minLength: 4 }), Text("Android", name(AND, 13))),
        t(lead ? "+" + num(lead, true) : "Tied", lead ? 34 : 28, "bold", { color: tone, height: 41, maxWidth: "infinity", frameAlign: !lead ? "center" : s.ios > s.android ? "leading" : "trailing", minScale: 0.6, contentTransition: "numericText", accentable: true })),
      VStack({ spacing: 0, height: 31 }, Spacer({ minLength: 0 }), rope(16, 8), Spacer({ minLength: 0 })),
      main(W - 32, 36, true),
      Spacer({ minLength: 16 }));

    // Medium and large: the score at the left, Pull with the pulls that are left at the right, the rope with both totals under them.
    const note = second(s.miss ? "Not counted · " + e.n + " left" : e.n + " of " + MAX + " pulls", 13, { height: 16, padding: { trailing: 4 }, ...live });
    const top = font => HStack({ align: "top", spacing: 8, padding: { top: 20, leading: 20, trailing: 16 }, height: 20 + 18 + Math.round(font * 1.2) }, Link(SITE, score(font)),
      VStack({ align: "trailing", spacing: 3 },
        HStack({ spacing: 8 }, main(104, 40), Button({ action: "refresh" }, Icon("arrow-clockwise", { label: "Refresh", font: 17, color: gray, width: 32, height: 32 }))), note));
    const tall = f !== "medium", totals = VStack({ spacing: 0 }, rope(tall ? 24 : 22, tall ? 14 : 12),
      HStack({ spacing: 6, height: 18, margin: { top: tall ? 8 : 9 }, padding: { horizontal: 20 } },
        Text("iPhone", name(IOS)), t(num(s.ios), 15, "semibold", live), Spacer({ minLength: 8 }), t(num(s.android), 15, "semibold", live), Text("Android", name(AND))));
    if (!tall) return VStack(root, top(34), Spacer({ minLength: 0 }), totals, Spacer({ minLength: 20 }));

    // Large adds the lead of the last 24 hours, hour by hour (up: iPhone led, down: Android led), and today's pulls. Before there is a history: the rules.
    const charted = s.history.length > 1 && s.history.some(v => v !== 0), line = { font: 15, color: ink, lineLimit: 1 };
    const xl = f === "extraLarge", day = utcDay(ctx.now);
    const story = VStack({ align: "leading", spacing: 6, height: xl && charted ? 158 : 110, padding: { horizontal: 20 }, maxWidth: "infinity", frameAlign: "leading" }, charted
      ? [HStack({ spacing: 0, height: 16 }, Text("Lead over 24 hours", { font: 13, color: gray }), Spacer({ minLength: 8 }), Text("now", { font: 13, color: gray })),
         Chart({ type: "bar", data: s.history.map((v, i) => ({ x: "h" + i, y: v, color: v < 0 ? AND : IOS })), xAxis: false, yAxis: false, barWidth: 0.7, barRadius: 2, height: xl ? 136 : 88, maxWidth: "infinity", label: "The lead at each of the last 24 hours" })]
      : [Text("How it works", { font: 13, color: gray, height: 16 }), Text("One rope, shared by every phone", line), Text("Each pull adds 1 for your side", line), Text("20 pulls, 1 back every 3 minutes", line), Spacer({ minLength: 0 })]);
    const today = HStack({ align: "bottom", spacing: 8, height: 36, padding: { horizontal: 20 } },
      VStack({ align: "leading", spacing: 2 }, Text("Pulls today, UTC", { font: 13, color: gray }),
        HStack({ spacing: 6, height: 18 }, Text("iPhone", name(IOS)), t(num(s.today[0], true), 15, "semibold", live), Text("Android", { ...name(AND), padding: { leading: 8 } }), t(num(s.today[1], true), 15, "semibold", live))),
      Spacer({ minLength: 8 }),
      VStack({ align: "trailing", spacing: 2 }, Text("Yours", { font: 13, color: gray }), t(num(s.log[day] || 0), 15, "semibold", { height: 18, ...live })));
    if (!xl) return VStack(root, top(48), Spacer({ minLength: 0 }), totals, Spacer({ minLength: 0 }), story, Spacer({ minLength: 0 }), today, Spacer({ minLength: 20 }));

    // Extra large adds my own pulls of the last 7 days: a column for each day, a dot where there was none.
    const mine = daysFrom(day - 6, 7).map(d => s.log[d] || 0), most = Math.max(1, ...mine);
    const week = VStack({ align: "leading", spacing: 8, height: 88, padding: { horizontal: 20 } },
      HStack({ spacing: 8, height: 16 }, Text("Your pulls, last 7 days", { font: 13, color: gray }), Spacer({ minLength: 8 }), t(num(mine.reduce((a, b) => a + b, 0)), 13, "semibold", live)),
      HStack({ align: "bottom", spacing: 8 }, mine.map((v, i) => VStack({ spacing: 4, maxWidth: "infinity" },
        ZStack({ align: "bottom", height: 44 }, Capsule({ fill: v > 0 || i === 6 ? IOS : { color: ink, opacity: 0.25 }, width: 12, height: Math.max(12, (44 * v) / most) })),
        second(sayDay(day - 6 + i, ctx.locale, { weekday: "short" }), 13, { height: 16 })))));
    return VStack(root, top(48), Spacer({ minLength: 0 }), totals, Spacer({ minLength: 0 }), story, Spacer({ minLength: 0 }), today, Spacer({ minLength: 0 }), week, Spacer({ minLength: 20 }));
  },
};
