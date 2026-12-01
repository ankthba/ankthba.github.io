// A Cloudflare Worker that tells the site what's playing on Spotify right
// now, and the last few plays, without the site ever holding a Spotify
// key. It keeps the refresh token as a Worker secret and returns only
// what the page shows: no device, no account, no token.
//
// Spotify is asked by one thing only: a single Durable Object, the same
// instance however many copies of the Worker are running around the
// world. It is the account's one gate, and it holds three limits:
//
//   - what's playing is asked for at most every 30 seconds, and only
//     while someone is looking (no visitors, no calls); the recent plays
//     the page shows are the sweep's (below), read back from storage,
//     never asked for on their own;
//   - BUDGET calls in any 24 hours, counted by the hour in storage so a
//     restart doesn't reset it, and paced rather than spent: the fewer
//     are left, the less often what's playing is asked for, so the page
//     slows down instead of ever going off the air for the budget, and a
//     page left open all day settles near two thirds of it. The sweep
//     (below) keeps SWEEP_RESERVE of them for itself. (It was 2500 a UTC
//     day until 2026-10-20: the pacing spent what the day had left as
//     midnight came, a new day's began at once, and Spotify, which keeps
//     no such day, banned the app for three hours, then for fourteen.)
//   - after a 429, nothing at all until Spotify's Retry-After has passed,
//     also kept in storage, with an alarm for the moment it has: that
//     sweeps (below) straight away, since the plays made meanwhile are
//     only in Spotify's last fifty, and a long wait can be most of them.
//
// Whenever it can't ask, it hands out the last good answer instead (with
// "playing" switched off once that answer is more than two minutes old),
// or, if it has none, a 503 with Retry-After. Each Worker copy also keeps
// the Object's answer for five seconds, so polling pages cost it little.
//
// (An earlier version cached with the Cache API, which does nothing on a
// workers.dev address; every page's poll went to Spotify, and the account
// was rate-limited for most of a day.)
//
// It also makes sure every play is kept. Spotify only ever reports the
// last fifty, and GitHub's schedule for the listening Action is best
// effort (in practice it ran every four to six hours), long enough for
// plays to fall out of those fifty unrecorded. So the Worker itself asks
// Spotify for the last fifty (the sweep) and keeps every play in the
// Object's storage for KEEP_DAYS, then starts a run of the Action, which
// reads them back from /plays (with LOG_KEY) along with Spotify's own
// fifty. However late or often GitHub fails, nothing is lost as long as
// a run comes within KEEP_DAYS.
//
// How fresh the log is only matters while someone is looking, so that
// is when the sweep is spent. The cron (wrangler.toml) looks in every
// five minutes, but the sweep only goes when it is due: every
// SWEEP_LOOK while someone has a page open and the music has moved
// since the last one (and at once when they open it), and otherwise
// every SWEEP_SOON in the hours after a play and every SWEEP_IDLE once
// it has been quiet for longer: often enough that no play falls out of
// Spotify's fifty unseen, and each finds what the Action needs. Until
// 2026-10-21 it went every fifteen minutes round the clock, 96 calls a
// day, mostly while nothing played and no one looked; it now spends no
// more than that (SWEEPS) and fewer on most days.
//
// Deployed by .github/workflows/worker.yml on every change here, or from
// this folder with `npx wrangler deploy`. Secrets:
//   SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET, SPOTIFY_REFRESH_TOKEN
//     set by .github/listening/auth.mjs;
//   GITHUB_TOKEN  a fine-grained token for this repository with Actions
//     read and write and nothing else;
//   LOG_KEY       any long random string, the same as the repository's
//     LISTENING_BUFFER_KEY secret, so only the Action can read /plays.

const ORIGINS = ['https://aniketh.net', 'https://www.aniketh.net', 'http://localhost:4599'];

const NOW_EVERY = 30;        // seconds between "what's playing" calls
const SWEEP_LOOK = 300;      // seconds between sweeps while someone looks and the music moves
const SWEEP_SPARING = 900;   // ... the same, once the 24 hours are down to SWEEP_SPARE
const SWEEP_SOON = 1800;     // ... otherwise, in the few hours after a play
const SWEEP_IDLE = 3600;     // ... once it has been quiet longer than that
const SOON = 3;              // hours after the last play that count as "after"
const RUSH = 25;             // new plays in one sweep that mean songs are flying by: SWEEP_LOOK next
const SWEEPS = 96;           // sweeps in any 24 hours, at most: the old fixed schedule's
const SWEEP_SPARE = 24;      // of those, never spent at the SWEEP_LOOK pace
const DISPATCH_EVERY = 1800; // seconds at most between runs of the Action, plays or not
const BUDGET = 1500;         // Spotify Web API calls in any 24 hours, at most
const SWEEP_RESERVE = 150;   // of those, kept for the fifteen-minute sweep
const BACKOFF = 300;         // seconds to wait after a 429 with no Retry-After
const STALE = 120;           // seconds after which "playing" isn't believed
const TURN = 4;              // seconds after a song should have ended before asking what's next
const TURN_GAP = 10;         // seconds at least between two of those asks
const TURN_SPARE = 100;      // calls the 24 hours must still have left for them, past the sweep's
const EDGE = 5;              // seconds each Worker copy reuses an answer

const KEEP_DAYS = 30;        // days every play is kept for the Action

const WORKFLOW = 'https://api.github.com/repos/ankthba/ankthba.github.io/actions/workflows/listening.yml/dispatches';

class SpotifyError extends Error {
  constructor(message, status, retryAfter) {
    super(message);
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

// The smallest image at least 300px wide, or the largest there is.
function image(images = []) {
  const bySize = [...images].sort((a, b) => (a.width || 0) - (b.width || 0));
  return (bySize.find((i) => (i.width || 0) >= 300) || bySize.at(-1) || {}).url || null;
}

// The largest image there is (640px for album art), for the big cover.
function largest(images = []) {
  return ([...images].sort((a, b) => (b.width || 0) - (a.width || 0))[0] || {}).url || null;
}

const song = (t) => ({
  name: t.name,
  artists: t.artists.map((a) => a.name).join(', '),
  url: t.external_urls?.spotify || null,
  image: image(t.album?.images),
  cover: largest(t.album?.images),
  duration_ms: t.duration_ms,
});

const today = () => new Date().toISOString().slice(0, 10);
const hour = (t = Date.now()) => new Date(t).toISOString().slice(0, 13);
const HOUR = 3600e3;

// Counts kept by UTC hour: the sum over this hour and the 23 before it,
// and one more for this hour, with anything older dropped.
function last24(hours) {
  const since = hour(Date.now() - 23 * HOUR);
  let n = 0;
  for (const [h, c] of Object.entries(hours)) if (h >= since) n += c;
  return n;
}
function count(hours) {
  const since = hour(Date.now() - 23 * HOUR);
  for (const h of Object.keys(hours)) if (h < since) delete hours[h];
  hours[hour()] = (hours[hour()] || 0) + 1;
}

/* ---------------------------------------------------------------------
   The gate: one instance, everywhere.
   --------------------------------------------------------------------- */

export class NowPlaying {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.loaded = false;
    this.data = null;        // the last good answer
    this.dataAt = 0;
    this.recent = null;      // the last ten plays, as Spotify gives them
    this.quietUntil = 0;
    this.pausedFor = null;   // 'rate-limit' or 'budget' while quiet for one
    this.calls = {};         // Spotify calls by UTC hour, the last 24 of them
    this.token = null;       // { value, expires }
    this.pending = null;
    // The sweep's own record: when it last went, the newest play it has
    // seen, when it last started the Action, and its sweeps by UTC hour.
    this.swept = { at: 0, play: 0, dispatched: 0, rush: false, hours: {} };
    this.sweeping = null;
    this.changedAt = 0;      // when Spotify says the playback last changed
  }

  async load() {
    if (this.loaded) return;
    const saved = await this.state.storage.get(['data', 'quietUntil', 'pausedFor', 'calls', 'budget', 'token', 'swept']);
    if (saved.get('swept')) this.swept = saved.get('swept');
    else {
      const [newest] = (await this.lastPlays()).items;
      if (newest) this.swept.play = Date.parse(newest.played_at);
    }
    if (saved.get('data')) ({ data: this.data, at: this.dataAt } = saved.get('data'));
    // Kept so a restarted Object doesn't ask for a new one: every ask
    // counts against the same rate limit as the rest.
    this.token = saved.get('token') || null;
    this.quietUntil = saved.get('quietUntil') || 0;
    this.pausedFor = saved.get('pausedFor') || null;
    // Counted by UTC day before: the day so far goes in this hour, which
    // can only overcount.
    const old = saved.get('budget');
    this.calls = saved.get('calls') || (old && old.day === today() ? { [hour()]: old.used } : {});
    // A budget pause from an older, smaller budget doesn't hold.
    if (this.pausedFor === 'budget' && this.used() < BUDGET) {
      this.quietUntil = 0;
      this.pausedFor = null;
      await this.state.storage.put({ quietUntil: 0, pausedFor: null });
    }
    this.loaded = true;
    await this.wake();
  }

  // While Spotify can't be asked, an alarm for the moment it can again
  // (alarm(), below).
  async wake() {
    if (!this.pause()) return;
    const at = this.quietUntil + 2000;
    if ((await this.state.storage.getAlarm()) !== at) await this.state.storage.setAlarm(at);
  }

  // The moment a 429's wait, or the budget's, is over: the last fifty
  // plays, and the Action after them, without waiting for the next cron.
  async alarm() {
    await this.load();
    await this.sweep(true);
  }

  // Calls made in the last 24 hours: this hour and the 23 before it.
  used() {
    return last24(this.calls);
  }

  // Seconds until the next hour, when the oldest of the 24 drops out.
  nextHour() {
    return Math.ceil((HOUR - (Date.now() % HOUR)) / 1000);
  }

  // Seconds between "what's playing" calls: NOW_EVERY while the last 24
  // hours have plenty to spare, longer as they run low. A page open all
  // day settles where the calls it makes match half of those left, about
  // one a minute and a half; it never reaches the end of them.
  interval() {
    const left = BUDGET - SWEEP_RESERVE - this.used();
    if (left <= 2) return this.nextHour();
    return Math.max(NOW_EVERY, Math.ceil(43200 / left));
  }

  // One more call to Spotify, if the last 24 hours allow it.
  async spend() {
    if (this.used() >= BUDGET) {
      throw new SpotifyError('24-hour budget spent', 'budget', 0);
    }
    count(this.calls);
    await this.state.storage.put('calls', this.calls);
  }

  async accessToken() {
    if (this.token && this.token.expires > Date.now() + 30000) return this.token.value;
    const env = this.env;
    const res = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        Authorization: 'Basic ' + btoa(env.SPOTIFY_CLIENT_ID + ':' + env.SPOTIFY_CLIENT_SECRET),
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: env.SPOTIFY_REFRESH_TOKEN }),
    });
    if (!res.ok) {
      throw new SpotifyError('token ' + res.status + ' ' + (await res.text()).slice(0, 200),
        res.status, Number(res.headers.get('Retry-After')) || 0);
    }
    const json = await res.json();
    this.token = { value: json.access_token, expires: Date.now() + json.expires_in * 1000 };
    await this.state.storage.put('token', this.token);
    return this.token.value;
  }

  async spotify(path) {
    const token = await this.accessToken();
    await this.spend();
    const res = await fetch('https://api.spotify.com/v1' + path, {
      headers: { Authorization: 'Bearer ' + token },
    });
    if (res.status === 204) return null; // nothing playing
    if (!res.ok) {
      throw new SpotifyError(path + ' ' + res.status + ' ' + (await res.text()).slice(0, 200),
        res.status, Number(res.headers.get('Retry-After')) || 0);
    }
    return res.json();
  }

  // The plays kept after a time, newest first, fifty at most, as the
  // answer gives them: for a page whose file from the Action is behind,
  // so its log has no hole. From storage only, never from Spotify.
  async since(after) {
    const from = new Date(Math.max(Date.parse(after) || 0, Date.now() - 2 * 864e5)).toISOString();
    const kept = await this.state.storage.list({ prefix: 'play:', start: 'play:' + from, reverse: true, limit: 400 });
    return [...kept.values()]
      .filter((p) => p.played_at > from && p.track)
      .map((p) => ({ ...song(p.track), played_at: p.played_at }));
  }

  // The last ten plays the sweep kept, newest first, read from storage
  // when this copy of the Object hasn't swept itself yet.
  async lastPlays() {
    if (!this.recent) {
      const kept = await this.state.storage.list({ prefix: 'play:', reverse: true, limit: 10 });
      this.recent = { items: [...kept.values()] };
    }
    return this.recent;
  }

  async build() {
    const [now, recent] = await Promise.all([
      this.spotify('/me/player/currently-playing'),
      this.lastPlays(),
    ]);

    // Paused or playing, when it last changed: a page opening on music
    // that stopped since the last sweep still sweeps (sweepEvery()).
    this.changedAt = now?.timestamp || 0;
    // Only songs are shown; a podcast or an ad counts as nothing playing.
    const track = now && now.currently_playing_type === 'track' && now.item ? now.item : null;
    // Spotify keeps reporting the last song as playing, parked at its very
    // end, when the device that is really playing (a private session, some
    // speakers) isn't telling it anything. A song at its last second, or a
    // report more than a song's length old, is not believed.
    const stale = track && (
      now.progress_ms >= track.duration_ms - 1500 ||
      (now.timestamp && Date.now() - now.timestamp > track.duration_ms + 60000)
    );
    return {
      at: new Date().toISOString(),
      playing: Boolean(track && now.is_playing && !stale),
      stale: Boolean(stale),
      progress_ms: track && !stale ? now.progress_ms : null,
      track: track && !stale ? song(track) : null,
      recent: (recent?.items || []).map((i) => ({ ...song(i.track), played_at: i.played_at })),
    };
  }

  // The last good answer, with "playing" withdrawn once it's too old to
  // be believed. While Spotify can't be asked, it says so, and until
  // when, so the music page can put up a notice.
  answer() {
    if (!this.data) return null;
    const paused = this.pause();
    const data = Date.now() - this.dataAt < Math.max(STALE, this.interval() * 2) * 1000 && !this.over()
      ? this.data
      : { ...this.data, playing: false, stale: true, progress_ms: null, track: null };
    return paused ? { ...data, ...paused, checked: new Date(this.dataAt).toISOString() } : data;
  }

  // Only a real stop (a 429, or the spent budget) counts as paused; the
  // few seconds' wait after any other hiccup doesn't.
  pause() {
    if (Date.now() >= this.quietUntil) return null;
    // A wait stored without a reason (from before reasons were kept) is
    // a rate limit if it's longer than any hiccup would be.
    const reason = this.pausedFor || (this.quietUntil - Date.now() > 60000 ? 'rate-limit' : null);
    return reason ? { paused: reason, resumes: new Date(this.quietUntil).toISOString() } : null;
  }

  async fetch(request) {
    const { pathname, searchParams } = new URL(request.url);
    if (pathname === '/sweep') {
      await this.load();
      return Response.json(await this.sweep());
    }
    if (pathname === '/plays') return this.plays(searchParams.get('after'));
    if (pathname === '/since') {
      await this.load();
      return Response.json(await this.since(searchParams.get('after')));
    }
    return this.now();
  }

  // What a 429 or a spent budget means: say nothing to Spotify until it
  // has passed. Any other failure waits only NOW_EVERY.
  async quieten(err) {
    let wait = NOW_EVERY;
    this.pausedFor = null;
    if (err.status === 429) {
      wait = err.retryAfter || BACKOFF;
      this.pausedFor = 'rate-limit';
    } else if (err.status === 'budget') {
      // Until the oldest hour drops out; the alarm asks again then.
      wait = this.nextHour() + 5;
      this.pausedFor = 'budget';
    }
    this.quietUntil = Date.now() + wait * 1000;
    await this.state.storage.put({ quietUntil: this.quietUntil, pausedFor: this.pausedFor });
    if (this.pausedFor) {
      console.error('quiet for ' + wait + 's (' + this.pausedFor + ') after '
        + this.used() + ' calls in 24 hours: ' + err.message);
    }
    await this.wake();
  }

  // Seconds between sweeps just now: SWEEP_LOOK while someone is
  // looking (the last answer is a few minutes old at most) and the music
  // is playing or has changed since the last sweep, or SWEEP_SPARING once
  // the 24 hours are down to their last SWEEP_SPARE; SWEEP_LOOK too after
  // a sweep that found so many new plays that Spotify's fifty could run
  // out before the next at a slower pace. Otherwise SWEEP_SOON or
  // SWEEP_IDLE, by how long ago the last play was. Replayed over the log
  // from 29 September to 21 October, this spent 38 to 64 sweeps a day
  // and never more than 95 in any 24 hours, with a page open twelve
  // hours a day; a page opened on music playing was a few seconds behind
  // Spotify, where the old schedule left it three minutes behind, and
  // eleven or more one time in ten.
  sweepEvery() {
    const now = Date.now();
    const looking = now - this.dataAt < 180e3 &&
      Boolean(this.data?.playing || this.changedAt > this.swept.at);
    if (this.swept.rush) return SWEEP_LOOK;
    if (looking) return last24(this.swept.hours) < SWEEPS - SWEEP_SPARE ? SWEEP_LOOK : SWEEP_SPARING;
    return now - this.swept.play < SOON * HOUR ? SWEEP_SOON : SWEEP_IDLE;
  }

  // With a minute's slack, since the cron runs a little early or late.
  sweepDue() {
    return Date.now() - this.swept.at >= this.sweepEvery() * 1000 - 60e3;
  }

  // One sweep at a time: the cron and a page can both find one due.
  sweep(force = false) {
    this.sweeping ??= this.sweepOnce(force).finally(() => { this.sweeping = null; });
    return this.sweeping;
  }

  // From the cron, when one is due, or at once (force) when a wait is
  // over: the last fifty plays, each kept under its time ("play:" +
  // played_at, so they list in order) in the shape Spotify gives them,
  // trimmed to what the Action reads. Then a run of the Action, if there
  // were new plays or it hasn't had one for DISPATCH_EVERY.
  async sweepOnce(force) {
    if (Date.now() < this.quietUntil) return { skipped: 'quiet' };
    if (!force && !this.sweepDue()) return { skipped: 'not due', every: this.sweepEvery() };
    // Counted as it is tried, so a failing sweep keeps the same pace.
    this.swept.at = Date.now();
    count(this.swept.hours);
    await this.state.storage.put('swept', this.swept);
    let recent;
    try {
      recent = await this.spotify('/me/player/recently-played?limit=50');
    } catch (err) {
      console.error('sweep:', err.message);
      await this.quieten(err);
      return { error: err.message };
    }
    const items = recent?.items || [];
    const plays = {};
    for (const { track, played_at, context } of items) {
      plays['play:' + played_at] = {
        played_at,
        context: context ? { type: context.type, uri: context.uri } : null,
        track: track && {
          id: track.id || null,
          name: track.name,
          duration_ms: track.duration_ms,
          external_urls: { spotify: track.external_urls?.spotify || null },
          artists: (track.artists || []).map((a) => ({
            id: a.id || null, name: a.name, external_urls: { spotify: a.external_urls?.spotify || null },
          })),
          album: track.album && { id: track.album.id || null, name: track.album.name, images: track.album.images || [] },
        },
      };
    }
    // put() takes at most 128 keys at once; fifty is well inside.
    if (items.length) await this.state.storage.put(plays);
    // These are the page's recent plays too, saving it a call.
    if (items.length) this.recent = { items: items.slice(0, 10) };

    // Forget what's older than KEEP_DAYS.
    const cutoff = 'play:' + new Date(Date.now() - KEEP_DAYS * 864e5).toISOString();
    const old = await this.state.storage.list({ prefix: 'play:', end: cutoff, limit: 128 });
    if (old.size) await this.state.storage.delete([...old.keys()]);

    const fresh = items.filter((i) => Date.parse(i.played_at) > this.swept.play).length;
    this.swept.rush = fresh >= RUSH;
    if (fresh) this.swept.play = Date.parse(items[0].played_at);
    const run = fresh || Date.now() - this.swept.dispatched >= DISPATCH_EVERY * 1000;
    if (run) this.swept.dispatched = Date.now();
    await this.state.storage.put('swept', this.swept);
    if (run) await dispatch(this.env);
    return { swept: items.length, fresh, dispatched: run };
  }

  // Every play kept after a time, oldest first, for the Action.
  async plays(after) {
    const start = 'play:' + (after || '');
    const out = [];
    let cursor = start;
    for (;;) {
      const page = await this.state.storage.list({ prefix: 'play:', start: cursor, limit: 500 });
      for (const [key, play] of page) if (key > start) out.push(play);
      if (page.size < 500) break;
      cursor = [...page.keys()].at(-1) + '\0';
    }
    return Response.json(out);
  }

  // Whether the song playing at the last answer has run out by now.
  over() {
    const d = this.data;
    if (!d || !d.playing || !d.track) return false;
    return Date.now() - this.dataAt > d.track.duration_ms - d.progress_ms + TURN * 1000;
  }

  // Spotify is otherwise asked less often as the 24 hours' calls run low,
  // and the page would go on showing a song that ended minutes ago; so
  // once one should have ended, what's next is asked for. It costs a
  // call a song at most, never two within TURN_GAP, and only while the
  // 24 hours have TURN_SPARE calls to spare, so the budget is never spent on
  // it and a 429 still silences everything (quietUntil).
  turned() {
    if (!this.over() || Date.now() - this.dataAt < TURN_GAP * 1000) return false;
    return BUDGET - SWEEP_RESERVE - this.used() > TURN_SPARE;
  }

  async now() {
    await this.load();
    const fresh = this.data && Date.now() - this.dataAt < this.interval() * 1000 && !this.turned();
    const quiet = Date.now() < this.quietUntil;

    if (!fresh && !quiet) {
      try {
        if (!this.pending) {
          this.pending = this.build().then(async (data) => {
            this.data = data;
            this.dataAt = Date.now();
            await this.state.storage.put('data', { data, at: this.dataAt });
          }).finally(() => { this.pending = null; });
        }
        await this.pending;
      } catch (err) {
        console.error('now-playing:', err.message);
        await this.quieten(err);
      }
    }

    // Someone is looking: a sweep that is due goes now rather than at the
    // next cron, so the log catches up as they open the page. It isn't
    // waited for; the next answer has its plays.
    if (this.sweepDue()) this.sweep().catch(() => {});

    const body = this.answer();
    if (body) return Response.json(body);
    const retry = Math.max(1, Math.ceil((this.quietUntil - Date.now()) / 1000));
    return Response.json({ error: 'unavailable', ...(this.pause() || {}) },
      { status: 503, headers: { 'Retry-After': String(retry) } });
  }
}

/* ---------------------------------------------------------------------
   The Worker: CORS, and a few seconds' memory in front of the gate.
   --------------------------------------------------------------------- */

let edge = null; // { status, body, retry, at }, per copy of the Worker

// Two strings compared in constant time, for the key.
async function same(a, b) {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([a, b].map((s) => crypto.subtle.digest('SHA-256', enc.encode(s))));
  return crypto.subtle.timingSafeEqual(x, y);
}

function headers(origin, extra = {}) {
  return {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': ORIGINS.includes(origin) ? origin : ORIGINS[0],
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    Vary: 'Origin',
    ...extra,
  };
}

// Starts a run of the listening Action. A failure is only logged: the
// next cron is fifteen minutes away, and GitHub's own schedule is still
// there.
async function dispatch(env) {
  if (!env.GITHUB_TOKEN) {
    console.error('listening: GITHUB_TOKEN is not set');
    return;
  }
  const res = await fetch(WORKFLOW, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + env.GITHUB_TOKEN,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'aniketh-now',
    },
    body: JSON.stringify({ ref: 'main' }),
  });
  if (!res.ok) {
    // The token's shape, never the token, to tell a bad paste from a bad scope.
    const t = env.GITHUB_TOKEN;
    const shape = {
      prefix: (t.match(/^[a-z]+_(pat_)?/) || ['?'])[0],
      length: t.length,
      whitespace: /\s/.test(t),
      nonAscii: /[^\x20-\x7e]/.test(t),
    };
    console.error('listening: dispatch ' + res.status + ' ' + (await res.text()).slice(0, 200)
      + ' ' + JSON.stringify(shape)
      + ' server=' + res.headers.get('server') + ' id=' + res.headers.get('x-github-request-id'));
  }
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: headers(origin) });
    if (request.method !== 'GET') return new Response('Method not allowed', { status: 405 });

    // Every play kept, for the listening Action only.
    const url = new URL(request.url);
    if (url.pathname === '/plays') {
      if (!env.LOG_KEY || !(await same(request.headers.get('Authorization') || '', 'Bearer ' + env.LOG_KEY))) {
        return new Response('Not found', { status: 404 });
      }
      const gate = env.NOW.get(env.NOW.idFromName('spotify'));
      const res = await gate.fetch('https://gate/plays?after=' + encodeURIComponent(url.searchParams.get('after') || ''));
      return new Response(res.body, { status: res.status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    }

    // The plays after a time, for a page whose file is behind (since()).
    if (url.pathname === '/since') {
      const gate = env.NOW.get(env.NOW.idFromName('spotify'));
      const res = await gate.fetch('https://gate/since?after=' + encodeURIComponent(url.searchParams.get('after') || ''));
      return new Response(res.body, { status: res.status, headers: headers(origin) });
    }

    if (!edge || Date.now() - edge.at > EDGE * 1000) {
      const gate = env.NOW.get(env.NOW.idFromName('spotify'));
      const res = await gate.fetch('https://gate/now');
      edge = {
        status: res.status,
        body: await res.text(),
        retry: res.headers.get('Retry-After'),
        at: Date.now(),
      };
    }
    const extra = edge.retry ? { 'Retry-After': edge.retry } : {};
    return new Response(edge.body, { status: edge.status, headers: headers(origin, extra) });
  },

  // Every five minutes: a sweep, if one is due, and the listening Action
  // after it (both decided by the gate). A failed sweep is only logged,
  // like a failed dispatch.
  async scheduled(event, env) {
    const gate = env.NOW.get(env.NOW.idFromName('spotify'));
    const swept = await (await gate.fetch('https://gate/sweep')).json();
    if (swept.error) console.error('sweep: ' + swept.error.slice(0, 200));
  },
};
