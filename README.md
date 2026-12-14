# Home Screen War

iPhone vs Android, one shared rope, pulled from your Home Screen: every widget in the world shows the same score, and every tap pulls for your side.

![The iPhone widget in its four sizes](preview/iphone.png)

![The Android widget in its four sizes](preview/android.png)

Dark mode: [iPhone](preview/iphone-dark.png), [Android](preview/android-dark.png). These pictures are the widget checker's renderings with sample numbers, not live scores and not photos of a phone.

**Scoreboard:** https://home-screen-war.vercel.app/

## Get it

**[Open in Claude with the prompt ready](https://claude.ai/new?q=Make%20me%20a%20Home%20Screen%20widget%20called%20%22Home%20Screen%20War%22.%0A%0AIt%20is%20a%20global%20tug-of-war%20between%20iPhone%20and%20Android%3A%20one%20shared%20rope%2C%20and%20every%20widget%20in%20the%20world%20shows%20the%20same%20live%20score.%0A%0AScore%3A%20GET%20https%3A%2F%2Fhome-screen-war.vercel.app%2Fapi%2Fscore%20returns%20JSON%20in%20this%20shape%20%28the%20numbers%20are%20only%20an%20example%29%3A%0A%7B%22ios%22%3A120%2C%22android%22%3A95%2C%22total%22%3A215%2C%22leader%22%3A%22ios%22%2C%22lead%22%3A25%2C%22today%22%3A%7B%22ios%22%3A40%2C%22android%22%3A31%7D%2C%22history%22%3A%5B-3%2C4%2C25%5D%2C%22ts%22%3A1797280000000%7D%0A%22leader%22%20is%20%22ios%22%2C%20%22android%22%20or%20%22tie%22.%20%22history%22%20holds%20up%20to%2024%20hourly%20values%20of%20ios%20minus%20android%2C%20oldest%20first.%20%22today%22%20counts%20the%20pulls%20since%20midnight%20UTC.%0A%0APull%3A%20POST%20https%3A%2F%2Fhome-screen-war.vercel.app%2Fapi%2Fpull%20with%20the%20JSON%20body%20%7B%22team%22%3A%22ios%22%7D%20or%20%7B%22team%22%3A%22android%22%7D%20adds%20one%20pull%20and%20returns%20the%20same%20JSON%20plus%20%22ok%22%3Atrue.%20My%20team%20is%20fixed%20by%20my%20device%3A%20%22ios%22%20on%20an%20iPhone%20or%20iPad%2C%20%22android%22%20on%20an%20Android%20phone.%20No%20setting%20for%20it.%0A%0AEnergy%3A%20I%20hold%2020%20pulls%20and%20get%20one%20back%20every%203%20minutes.%20Keep%20that%20on%20my%20device.%20A%20tap%20on%20Pull%20sends%20one%20POST%20and%20spends%20one%20pull.%20With%20none%20left%20the%20button%20cannot%20pull%2C%20and%20the%20widget%20counts%20down%20live%20to%20my%20next%20pull.%20If%20the%20server%20answers%20429%20%28%7B%22ok%22%3Afalse%2C%22error%22%3A%22slow_down%22%7D%20with%20the%20score%29%20or%20the%20request%20fails%2C%20do%20not%20spend%20my%20pull%2C%20and%20still%20show%20the%20score.%0A%0AShow%3A%0A-%20smallest%20size%3A%20who%20leads%20and%20by%20how%20much%2C%20and%20the%20Pull%20button%0A-%20medium%20or%20wide%20size%3A%20the%20rope%20as%20a%20two-color%20bar%20with%20each%20side%27s%20share%2C%20both%20totals%2C%20who%20leads%20and%20by%20how%20much%2C%20Pull%2C%20and%20my%20pulls%20left%0A-%20large%20size%3A%20all%20of%20that%2C%20plus%20a%20chart%20of%20the%20lead%20over%20the%20last%2024%20hours%20and%20today%27s%20pulls%20for%20each%20side%0A%0AA%20tap%20on%20the%20score%20opens%20the%20public%20scoreboard%2C%20https%3A%2F%2Fhome-screen-war.vercel.app%2F%20.%20Refresh%20the%20score%20every%2015%20minutes.%0A%0ALook%3A%20bold%20and%20clean%2C%20striking%20at%20a%20glance.%20Two%20clearly%20different%20colors%2C%20one%20for%20each%20side.%20Only%20the%20plain%20words%20%22iPhone%22%20and%20%22Android%22%3A%20no%20logos%20and%20no%20brand%20marks.)** – one tap opens a new chat with the prompt filled in. Send it, then add the widget from the card Claude returns.

You need:

- Claude Pro, Max or Ultra
- an iPhone or iPad on iOS 26.4 or later, or an Android phone on Android 12 or later
- the newest Claude app

Or paste this prompt into the Claude app on your phone (it is also in [PROMPT.md](PROMPT.md)):

```text
Make me a Home Screen widget called "Home Screen War".

It is a global tug-of-war between iPhone and Android: one shared rope, and every widget in the world shows the same live score.

Score: GET https://home-screen-war.vercel.app/api/score returns JSON in this shape (the numbers are only an example):
{"ios":120,"android":95,"total":215,"leader":"ios","lead":25,"today":{"ios":40,"android":31},"history":[-3,4,25],"ts":1797280000000}
"leader" is "ios", "android" or "tie". "history" holds up to 24 hourly values of ios minus android, oldest first. "today" counts the pulls since midnight UTC.

Pull: POST https://home-screen-war.vercel.app/api/pull with the JSON body {"team":"ios"} or {"team":"android"} adds one pull and returns the same JSON plus "ok":true. My team is fixed by my device: "ios" on an iPhone or iPad, "android" on an Android phone. No setting for it.

Energy: I hold 20 pulls and get one back every 3 minutes. Keep that on my device. A tap on Pull sends one POST and spends one pull. With none left the button cannot pull, and the widget counts down live to my next pull. If the server answers 429 ({"ok":false,"error":"slow_down"} with the score) or the request fails, do not spend my pull, and still show the score.

Show:
- smallest size: who leads and by how much, and the Pull button
- medium or wide size: the rope as a two-color bar with each side's share, both totals, who leads and by how much, Pull, and my pulls left
- large size: all of that, plus a chart of the lead over the last 24 hours and today's pulls for each side

A tap on the score opens the public scoreboard, https://home-screen-war.vercel.app/ . Refresh the score every 15 minutes.

Look: bold and clean, striking at a glance. Two clearly different colors, one for each side. Only the plain words "iPhone" and "Android": no logos and no brand marks.
```

Claude builds its own widget from the prompt, so yours can look a little different from the two in this repo. They are here as a reference: `ios/` and `android/` hold the code that made the pictures above.

## What each size shows

iPhone and iPad (`ios/`), coral pulls for iPhone:

| Size | Shows |
|---|---|
| Small | Both names, the lead as one number in the leader's color, the rope, and Pull with your pulls left |
| Medium | Who leads and by how much, Pull, refresh, your pulls left, the rope split by share, both totals |
| Large | Medium, plus the lead over the last 24 hours as a chart, today's pulls for each side, and yours |
| Extra large (iPad) | Large, plus your own pulls over the last 7 days |

Android (`android/`), blue pulls for Android:

| Size | Shows |
|---|---|
| Small | Who leads, the lead on digit tiles, the rope as a two-color strip, and Pull with your pulls left |
| Wide | Who leads and by how much, Pull, refresh, and two plates with each side's total and share, as long as the shares |
| Tall | The lead, the two plates one over the other, the 24-hour chart where it fits, and Pull |
| Large | Wide, plus the 24-hour chart and today's pulls; from 480 dp high also your last 7 days |

With no pulls left, the Pull button turns into a live countdown to the next one. A tap on the score opens the scoreboard (not in the small sizes, where the checker allows one control).

## How it works

One small serverless function on Vercel (`vercel/lib/war.js`, Node 22, no dependencies) keeps two counters in a Redis store, which it reaches over Upstash's REST API.

- `GET /api/score` returns `{"ios":n,"android":n,"total":n,"leader":"ios"|"android"|"tie","lead":n,"today":{"ios":n,"android":n},"history":[...],"ts":ms}`. `history` is the lead (ios minus android) at the end of each of the last 24 hours, `today` the pulls since midnight UTC.
- `POST /api/pull` with `{"team":"ios"}` or `{"team":"android"}` adds one and returns the same JSON plus `"ok":true`. Anything else is a 400, a body over 1 KB a 413.
- Rate limit: each address may send 60 pulls at once, then one more every 20 seconds (IPv6 counts by /64). Over that the answer is 429 with `"error":"slow_down"`, a `Retry-After` header and the score, and nothing is counted.
- Energy lives in the widget, not on the server: 20 pulls, one back every 3 minutes. A pull that the server refuses, or that fails, is not spent.
- The widgets read the score every 15 minutes and after each pull. The scoreboard page reads it every 5 seconds while it is open.
- A request is one script call to the store, and the script runs as a unit: no pull is lost or counted twice. The rate-limit buckets live in the same store.
- `GET /api/score` may be up to 3 seconds old: Vercel's edge keeps the answer that long, so many readers cost one call to the store. The answer to a pull is always fresh.
- If the store is not connected or does not answer, the API answers 503 (`store_not_ready` or `store_error`) and counts nothing.

`GET /` is the scoreboard, `GET /enlist` redirects to the Claude link above, `GET /healthz` answers `ok`.

## Honest limits

- It is a game, not a census. The server only rate-limits by address, and a widget's team is whatever it reports. Anyone can post for either side with curl.
- Energy is a rule of the widget. It slows a thumb, not a script.
- A widget is a snapshot: it shows the score of its last read, up to 15 minutes old, until you tap.
- Both widgets passed Claude's widget checker, which works the layout out. Nothing here was measured on a real phone.

## Run it yourself

Tests (they start a private `redis-server` on a spare local port, so Redis must be installed; nothing leaves your machine):

```sh
cd vercel
node test/test.mjs
```

To host your own war: make a Vercel project from the `vercel/` folder, add an Upstash Redis store to it from the Vercel Marketplace (it sets `KV_REST_API_URL` and `KV_REST_API_TOKEN`; `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` work too), then

```sh
cd vercel
npx vercel deploy --prod
```

and put your own host in the prompt (`vercel/lib/prompt.txt`, `PROMPT.md`) and in both `widget.json` files.

## Layout

```
PROMPT.md   the prompt, ready to paste
vercel/     the score function, the scoreboard page, vercel.json, tests
ios/        the iPhone and iPad widget: widget.js, widget.json, look.json
android/    the Android widget: widget.js, widget.json, look.json
preview/    the pictures above
```

## License

MIT, see [LICENSE](LICENSE). An independent fan project, not affiliated with Apple, Google or Anthropic. iPhone and Android are trademarks of their owners.
