// Home Screen War, the Android build.
// One shared rope: every widget shows the same score, and this one pulls for Android.
const M = Modifier, P = ColorProvider, middle = Alignment.CenterVertically;
const SITE = "https://home-screen-war.vercel.app/", MAX = 20, REFILL = 180000;   // 20 pulls, 1 back every 3 minutes
// Coral for iPhone, blue for Android. Each side has a solid plate (it leads or ties), the ink on that, and a pale plate (it trails).
const K = { ground: P("#F4F5F8", "#10131C"), ink: P("#14161C", "#F2F3F5"), soft: P("#4A4F5A", "#B9BDC7"), line: P("#A9AFBC", "#555B6B"), box: P("#E4E7EE", "#232733"),
  ios: P("#CF3222", "#FF6B5C"), onIos: P("#FFFFFF", "#2B0B07"), iosPale: P("#F6CFCA", "#4D2427"),
  and: P("#2459E0", "#6E9BFF"), onAnd: P("#FFFFFF", "#081633"), andPale: P("#CFDBFA", "#23376B") };

// SYSTEM and DATES, from start.js, as they are
const edge = ctx => (ctx.width < 150 || ctx.height < 130 ? 16 : 20);
const say = (text, size, weight, color, m = M, more) => Text(String(text), m, { fontSize: size, fontWeight: weight, color, letterSpacing: 0, maxLines: 1, overflow: TextOverflow.Ellipsis, ...(more?.maxLines > 1 && size < 20 ? { lineHeight: size * 1.3 } : {}), ...more });
const heroSize = (value, room, most = 34) => [48, 34, 28].find(s => s <= most && [...String(value)].reduce((w, c) => w + (/[a-z .,:]/.test(c) ? 0.52 : c > '⹿' ? 1 : 0.6), 0) * s <= room * 0.92) ?? 20;
const digits = (K, text, size = 34) => CompositionLocalProvider(LocalLayoutDirection.provides(LayoutDirection.Ltr), Row(M.semantics({ contentDescription: String(text) }), { horizontalArrangement: Arrangement.spacedBy(3), verticalAlignment: Alignment.CenterVertically }, [...String(text)].map(c => (/\p{Nd}/u.test(c) ? Box(M.sizeIn({ minWidth: size * 0.9, minHeight: size * 1.4 }).background(K.paper, RoundedCornerShape(8)), { contentAlignment: Alignment.Center }, say(c, size, FontWeight.Bold, K.onMate)) : say(c, size, FontWeight.Bold, K.ink)))));
const share = (part, whole) => (!(whole > 0) || !(part > 0) ? 0 : part >= whole ? 100 : Math.min(Math.max(Math.round(part / whole * 100), 1), 99));   // the % for the words, rounded. 100 only when all is done, 0 only when nothing is. The bar takes part / whole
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
  initialState: { ios: 0, android: 0, today: [0, 0], history: [], at: 0, energy: MAX, since: 0, log: {}, miss: 0 },   // at: when the score was read. log: my pulls by UTC day, the last 7. miss: the last pull was not counted
  refreshMinutes: 15,
  async load(ctx) {
    const r = await fetch(SITE + "api/score");
    if (!r.ok) throw new Error("The score did not load (" + r.status + ")");
    if (!take(ctx.state, await r.json(), ctx.now)) throw new Error("The score came in a form that this widget does not know");
    ctx.state.miss = 0;
  },
  // Pictures ahead, so the button and the count are right with no reload: one when the next pull comes back (there the Chronometer ends),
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
        r = await fetch(SITE + "api/pull", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ team: "android" }) });
        j = await r.json();
      } catch (_) {}
      const scored = take(s, j, ctx.now);   // a refusal carries the score too
      if (!r || !r.ok || j?.ok === false) { s.miss = 1; return; }   // too fast, offline, server down: the pull is not spent
      if (!scored) {   // counted, but the reply had no score in it: add the pull here
        s.android += 1; s.today = [s.today[0], s.today[1] + 1];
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
    const W = ctx.width, H = ctx.height, f = ctx.size, s = ctx.state, E = edge(ctx), fs = ctx.fontScale, e = energy(s, ctx.now), flat = H < 160, slim = f === "small" || f === "tall", thin = W < 250;
    const all = s.ios + s.android, lead = Math.abs(s.ios - s.android), iosUp = s.ios > s.android, tone = !lead ? K.ink : iosUp ? K.ios : K.and, onTone = !lead ? K.ground : iosUp ? K.onIos : K.onAnd, tnum = { fontFeatureSettings: "tnum" };
    const num = (n, from = 1e5, sig = 4) => new Intl.NumberFormat(ctx.locale, n >= from ? { notation: "compact", maximumSignificantDigits: sig } : {}).format(n), short = n => num(n, 1e4, 3);

    // The head: who leads, and by how much. A tap on the number opens the scoreboard.
    const label = (m = M) => say(!lead ? "Tied at" : (iosUp ? "iPhone" : "Android") + (slim || flat ? " leads" : " leads by"), (f === "small" ? W >= 160 : !slim) && !flat ? 15 : 13, FontWeight.Normal, K.soft, m);
    const value = (lead && (slim || flat) ? "+" : "") + (f === "tall" && W < 170 ? num(lead || s.ios, 1000, 2) : short(lead || s.ios)), cap = flat ? 28 : W >= 170 && H >= (f === "wide" ? 190 : f === "large" ? 330 : 400) ? 48 : 34;   // the lead is the largest by far where there is room
    const hz = room => heroSize(value, room, cap), hero = (room, m = M) => say(value, hz(room), FontWeight.Bold, tone, m.sizeIn({ minWidth: 48, minHeight: 32 }).clickable(openUrl(SITE)), tnum);
    const again = IconButton(M.size(32), { onClick: action("refresh") }, Icon("arrowClockwise", M.size(20), { tint: K.soft, contentDescription: "Refresh" }));

    // The main control, w wide: Pull while pulls are left, with their count. With none it counts down to the next one, and a tap reads the score again.
    const main = (m, w) => (e.n > 0
      ? Button(m.height(40), { onClick: action("pull"), shape: CircleShape, colors: ButtonDefaults.buttonColors({ containerColor: K.and, contentColor: K.onAnd }), contentPadding: PaddingValues({ horizontal: 14 }) },
          say("Pull", 15, FontWeight.Bold), Spacer(M.weight(1)),
          w >= 108 ? [Icon(s.miss ? "warning" : "lightning", M.size(20), { bold: true, contentDescription: s.miss ? "Not counted" : "Energy" }), Spacer(M.width(4))] : null, say(e.n, 15, FontWeight.Bold, undefined, M, tnum))
      : OutlinedButton(m.height(40), { onClick: action("refresh"), shape: CircleShape, border: BorderStroke(1, K.line), colors: ButtonDefaults.outlinedButtonColors({ contentColor: K.ink }), contentPadding: PaddingValues({ horizontal: 14 }) },
          w >= 128 ? [Icon("timer", M.size(20), { contentDescription: "Next pull" }), Spacer(M.width(6))] : null, say("in", 15, FontWeight.Medium), Spacer(M.width(4)),
          Chronometer({ base: e.next, countDown: true, fontSize: 15, fontWeight: FontWeight.SemiBold, color: K.ink })));

    // A plate holds a side's name and its total, as on a scoreboard. The side that leads is solid, the other pale.
    const fill = ios => { const up = !lead || ios === iosUp; return ios ? (up ? K.ios : K.iosPale) : up ? K.and : K.andPale; }, pc = n => (all ? share(n, all) : 50);   // at 0 to 0 each side holds half of the rope
    const plate = (ios, m, z, room, pad, right) => { const up = !lead || ios === iosUp, ink = !up ? K.ink : ios ? K.onIos : K.onAnd, n = ios ? s.ios : s.android;
      return Column(m.background(fill(ios)).padding(pad), { horizontalAlignment: right ? Alignment.End : Alignment.Start, verticalArrangement: Arrangement.Center },
        say((ios ? "iPhone" : "Android") + (room >= 110 ? " · " + pc(n) + "%" : ""), 13, FontWeight.SemiBold, ink), say(room < 100 ? short(n) : num(n), z, FontWeight.Bold, ink, M.padding({ top: 2 }), tnum)); };
    // The rope is a band of the 2 plates from edge to edge. Each is as long as its side's share of all pulls (within limits, so both totals fit).
    const lim = W < 300 ? 0.4 : 0.3, wi = Math.min(1 - lim, Math.max(lim, all ? s.ios / all : 0.5));
    const band = m => { const least = Math.min(wi, 1 - wi) * (W - 4) - E - 12, z = least >= 104 ? 28 : 20;
      return Row(m, plate(true, M.weight(wi).fillMaxHeight(), z, least, { start: E, end: 8, top: 10, bottom: 8 }), Spacer(M.width(4)), plate(false, M.weight(1 - wi).fillMaxHeight(), z, least, { start: 8, end: E, top: 10, bottom: 8 }, true)); };

    // The layers of the larger sizes. The lead of the last 24 hours, hour by hour (up: iPhone led, down: Android led). Before there is a history: the rules.
    const charted = s.history.length > 1 && s.history.some(v => v !== 0), day = utcDay(ctx.now), mine = daysFrom(day - 6, 7).map(d => s.log[d] || 0), most = Math.max(1, ...mine);
    const story = (lines, k = 3, rich) => Column(M.fillMaxWidth().weight(1).padding({ start: E, end: E, top: 12 }), { verticalArrangement: Arrangement.spacedBy(6) }, charted
      ? [Row(M.fillMaxWidth(), say(thin ? "24-hour lead" : "Lead over 24 hours", 13, FontWeight.Normal, K.soft, M.weight(1)), W >= 170 ? say("now", 13, FontWeight.Normal, K.soft) : null),
         Chart(M.fillMaxWidth().weight(1).semantics({ contentDescription: "The lead at each of the last 24 hours" }), { type: "bar", data: s.history.map((v, i) => ({ x: "h" + i, y: v, color: v < 0 ? K.and : K.ios })), domain: [Math.min(0, ...s.history), Math.max(0, ...s.history)], xAxis: false, yAxis: false, barWidth: 0.7, barRadius: 2 })]
      : [say("How it works", 13, FontWeight.Normal, K.soft), ...[["globe", "One rope for every phone"], ["add", "A pull adds 1 for your side"], ["lightning", "20 pulls, 1 back every 3 min"]].slice(0, k).map(([icon, r]) => (rich
          ? Row({ verticalAlignment: middle, horizontalArrangement: Arrangement.spacedBy(12) }, Box(M.size(36).background(K.box, RoundedCornerShape(12)), { contentAlignment: Alignment.Center }, Icon(icon, M.size(20), { tint: K.ink })), say(r, 15, FontWeight.Medium, K.ink, M.weight(1)))
          : say(r, 13, FontWeight.Medium, K.ink, M, { maxLines: lines })))]);
    // Today's pulls of each side, and mine.
    const side = (name, color, n) => [say(name, 13, FontWeight.SemiBold, color), say(short(n), 13, FontWeight.SemiBold, K.ink, M.padding({ start: 4, end: 12 }), tnum)];
    const today = Column(M.padding({ start: E, end: E, top: 12 }), { verticalArrangement: Arrangement.spacedBy(4) }, say(thin ? "Today, UTC" : "Pulls today, UTC", 13, FontWeight.Normal, K.soft),
      W < 200 ? [["iPhone", K.ios, s.today[0]], ["Android", K.and, s.today[1]], ["Yours", K.ink, mine[6]]].map(([name, color, n]) => Row(M.fillMaxWidth(), say(name, 13, FontWeight.SemiBold, color, M.weight(1)), say(short(n), 13, FontWeight.SemiBold, K.ink, M, tnum)))
        : Row(M.fillMaxWidth(), { verticalAlignment: middle }, side("iPhone", K.ios, s.today[0]), side("Android", K.and, s.today[1]), Spacer(M.weight(1)), W >= 300 ? say("Yours " + short(mine[6]), 13, FontWeight.SemiBold, K.ink, M, tnum) : null));
    // My own pulls of the last 7 days, a column for each day, a dot where there was none.
    const week = Column(M.padding({ start: E, end: E, top: 16 }), { verticalArrangement: Arrangement.spacedBy(6) },
      Row(M.fillMaxWidth(), say(thin ? "Your 7 days" : "Your pulls, last 7 days", 13, FontWeight.Normal, K.soft, M.weight(1)), say(short(mine.reduce((a, b) => a + b, 0)), 13, FontWeight.SemiBold, K.ink, M, tnum)),
      Row(M.fillMaxWidth(), { verticalAlignment: Alignment.Bottom }, mine.map((v, i) => Column(M.weight(1), { horizontalAlignment: Alignment.CenterHorizontally, verticalArrangement: Arrangement.spacedBy(4) },
        Box(M.height(36), { contentAlignment: Alignment.BottomCenter }, Box(M.size(10, Math.max(10, (36 * v) / most)).background(v > 0 || i === 6 ? K.and : K.line, CircleShape))),
        say(sayDay(day - 6 + i, ctx.locale, { weekday: W < 230 ? "narrow" : "short" }), 13, FontWeight.Normal, K.soft)))));

    const root = c => Surface({ color: K.ground, contentColor: K.ink }, c);
    // Wide on its side: one row, the lead and the main control.
    if (flat) return root(Row(M.fillMaxSize().padding({ start: E, end: 16, top: 8, bottom: 8 }), { verticalAlignment: middle, horizontalArrangement: Arrangement.spacedBy(12) },
      Column(M.weight(1), label(), hero(W - E - 28 - 112)), main(M.width(112), 112)));

    // Small: the lead on tiles in the color of the side that leads, the rope as a strip of the 2 shares (each with its name where that fits), and Pull.
    if (f === "small") { const big = W >= 160 && H >= 190 * fs, ws = all ? Math.min(0.92, Math.max(0.08, s.ios / all)) : 0.5;
      const end = ios => Box(M.weight(ios ? ws : 1 - ws).fillMaxHeight().background(ios ? K.ios : K.and).padding({ horizontal: 8 }), { contentAlignment: ios ? Alignment.CenterStart : Alignment.CenterEnd },
        big && (ios ? ws : 1 - ws) * (W - 36) >= (ios ? 60 : 68) ? say(ios ? "iPhone" : "Android", 13, FontWeight.SemiBold, ios ? K.onIos : K.onAnd) : null);
      return root(Column(M.fillMaxSize(),
        Column(M.padding({ start: E, end: E, top: E }), { verticalArrangement: Arrangement.spacedBy(6) }, label(), digits({ paper: tone, onMate: onTone, ink: tone }, (lead ? "+" : "") + num(lead || s.ios, 1000, big ? 3 : 2), big ? 28 : 20)),
        Row(M.fillMaxWidth().weight(1).padding({ horizontal: 16, vertical: 10 }).clip(RoundedCornerShape(12)).semantics({ contentDescription: "iPhone " + pc(s.ios) + " percent of the rope, Android " + pc(s.android) + " percent" }), end(true), Spacer(M.width(4)), end(false)),
        main(M.padding({ start: 16, end: 16, bottom: 16 }).fillMaxWidth(), W - 32))); }

    // Tall: the lead, the 2 plates one over the other, then as the room allows the 24 hours, today and my week, and Pull at the foot.
    if (f === "tall") { const top = W >= 170, ph = z => 22 + (15.2 + z * 1.17) * fs, left = H - (top ? 44 : E + 4 + 15 * fs) - Math.max(32, hz(W - 2 * E) * 1.17 * fs) - 84, z = top && left >= 2 * ph(28) ? 28 : 20, more = left - 2 * ph(z);
      const tH = (W < 200 ? 84 : 46) * fs, told = charted ? more >= 88 : more >= 150, grow = told ? M : M.weight(1), pad = { horizontal: 12, vertical: more < 0 ? 6 : 10 }, R = RoundedCornerShape(12);
      return root(Column(M.fillMaxSize(),
        top ? Row(M.padding({ start: E, end: 12, top: 12 }).height(32), { verticalAlignment: middle }, label(M.weight(1)), again) : label(M.padding({ start: E, end: E, top: E, bottom: 4 })),
        hero(W - 2 * E, M.padding({ horizontal: E })),
        Column(grow.fillMaxWidth().padding({ start: 16, end: 16, top: 12 }), { verticalArrangement: Arrangement.spacedBy(4) }, plate(true, grow.fillMaxWidth().clip(R), z, W - 56, pad), plate(false, grow.fillMaxWidth().clip(R), z, W - 56, pad)),
        told ? story(2) : null, charted && more >= 88 + tH ? today : null, charted && more >= 88 + tH + 92 * fs ? week : null,
        main(M.padding({ start: 16, end: 16, top: 12, bottom: 16 }).fillMaxWidth(), W - 32))); }

    // Wide and large: the lead with Refresh and Pull at the top, then the band of plates.
    const pw = W >= 300 ? 132 : 112;
    const head = Column(M.padding({ start: E, end: 12, top: 12 }),
      Row(M.height(32), { verticalAlignment: middle }, label(M.weight(1)), again),
      Row(M.padding({ end: 4 }).heightIn({ min: 40 }), { verticalAlignment: middle }, hero(W - E - 24 - pw, M.weight(1)), main(M.width(pw), pw)));
    if (f === "wide") return root(Column(M.fillMaxSize(), head, band(M.fillMaxWidth().weight(1).padding({ top: 10 }))));

    // Large adds the 24 hours and today's pulls, and from 480 high my own week.
    const room = H - 72 - Math.max(40, hz(W - E - 24 - pw) * 1.17 * fs) - 101 * fs - (H >= 330 ? 50 * fs : 0) - (H >= 480 ? 96 * fs : 0);   // for the rules, under their caption
    return root(Column(M.fillMaxSize().padding({ bottom: 16 }), head, band(M.fillMaxWidth().padding({ top: 10 }).height(IntrinsicSize.Min)), story(1, Math.max(1, Math.floor(room / (22 * fs))), W >= 330 && room >= 126 * fs), H >= 330 ? today : null, H >= 480 ? week : null));
  },
};
