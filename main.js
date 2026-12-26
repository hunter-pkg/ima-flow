// ima-flow v1.0.2 (ES5 for IMA / Orpheon Rhino runtime)
var EXT_VER = 'v102';
var FLAC_TIMEOUT_MS = 2200;
var FAST_TIMEOUT_MS = 1800;
var COOLDOWN_MS = 15 * 60 * 1000;
var CACHE_TTL_MS = 10 * 60 * 1000;
var RETRY_WINDOW_MS = 45 * 1000;
var DURATION_TOLERANCE_MS = 15000;
var MOBILE_UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36';
var YTM_VR_UA = 'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L)';

function logMsg(msg) {
  try {
    if (typeof console !== 'undefined' && console.log) console.log('[ima-flow] ' + msg);
  } catch (e) {}
}

function getSetting(key, fallback) {
  try {
    if (myspoti.settings && typeof myspoti.settings.get === 'function') {
      var v = myspoti.settings.get(key);
      if (v !== null && v !== undefined && v !== '') return v;
    }
  } catch (e) {}
  return fallback;
}

function getBool(key, fallback) {
  var v = getSetting(key, fallback);
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string') return v.toLowerCase() === 'true';
  return !!v;
}

function trimSlash(u) {
  return String(u || '').replace(/\/+$/, '');
}

function storageGet(key) {
  try { return myspoti.storage ? myspoti.storage.get(key) : null; }
  catch (e) { return null; }
}

function storageSet(key, val) {
  try { if (myspoti.storage) myspoti.storage.set(key, String(val)); }
  catch (e) {}
}

function cacheGen() {
  return storageGet('cg_' + EXT_VER) || EXT_VER;
}

function clearAllState() {
  storageSet('cd_' + EXT_VER + '_mono', '0');
  storageSet('fl_' + EXT_VER + '_mono', '0');
  storageSet('cg_' + EXT_VER, String(Date.now()));
  logMsg('cache and cooldowns cleared');
}

function isOnCooldown(hostKey) {
  return Number(storageGet('cd_' + EXT_VER + '_' + hostKey) || '0') > Date.now();
}

function markSuccess(hostKey) {
  storageSet('fl_' + EXT_VER + '_' + hostKey, '0');
}

function markFailure(hostKey) {
  var k = EXT_VER + '_' + hostKey;
  var fails = Number(storageGet('fl_' + k) || '0') + 1;
  if (fails >= 2) {
    storageSet('cd_' + k, String(Date.now() + COOLDOWN_MS));
    storageSet('fl_' + k, '0');
  } else {
    storageSet('fl_' + k, String(fails));
  }
}

function b64Decode(input) {
  var c = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  var s = String(input || '').replace(/-/g, '+').replace(/_/g, '/').replace(/[^A-Za-z0-9+/=]/g, '');
  var out = '';
  var i = 0;
  while (i < s.length) {
    var e1 = c.indexOf(s.charAt(i++));
    var e2 = c.indexOf(s.charAt(i++));
    var c3 = s.charAt(i++);
    var c4 = s.charAt(i++);
    var e3 = c3 === '=' ? 64 : c.indexOf(c3);
    var e4 = c4 === '=' ? 64 : c.indexOf(c4);
    if (e1 < 0 || e2 < 0) break;
    out += String.fromCharCode((e1 << 2) | (e2 >> 4));
    if (e3 !== 64 && e3 >= 0) out += String.fromCharCode(((e2 & 15) << 4) | (e3 >> 2));
    if (e4 !== 64 && e4 >= 0) out += String.fromCharCode(((e3 & 3) << 6) | e4);
  }
  return out;
}

function safeJson(text) {
  if (!text || typeof text !== 'string') return null;
  var t = text.replace(/^\s+/, '');
  if (t.charAt(0) !== '{' && t.charAt(0) !== '[') return null;
  try { return JSON.parse(t); } catch (e) { return null; }
}

function primaryArtist(track) {
  if (!track) return '';
  if (track.artist && typeof track.artist === 'string') return track.artist;
  if (track.artists && track.artists.length) {
    var f = track.artists[0];
    return typeof f === 'string' ? f : (f.name || '');
  }
  return '';
}

function cleanTitle(title) {
  return String(title || '')
    .replace(/\s*\(From\s+"[^"]+"\)/ig, '')
    .replace(/\s*\(From\s+'[^']+'\)/ig, '')
    .replace(/\s*\((?:feat\.|ft\.|with)\s+[^)]+\)/ig, '')
    .replace(/\s*\[[^\]]+\]/g, '')
    .replace(/\s*-\s*(?:Remastered|Single Version|Radio Edit|Original Motion Picture Soundtrack).*$/ig, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeStr(s) {
  return String(s || '')
    .replace(/&[a-z0-9#]+;/ig, ' ')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function durationMatches(targetMs, candidateMs) {
  if (!targetMs || !candidateMs) return true;
  return Math.abs(targetMs - candidateMs) <= DURATION_TOLERANCE_MS;
}

function getCached(trackId) {
  if (!trackId) return null;
  var obj = safeJson(storageGet('c_' + cacheGen() + '_' + trackId));
  if (!obj || !obj.expires || obj.expires < Date.now() || !obj.entry) return null;
  return obj.entry;
}

function setCached(trackId, entry) {
  if (!trackId || !entry || (!entry.url && !entry.manifest)) return;
  try {
    storageSet('c_' + cacheGen() + '_' + trackId, JSON.stringify({
      expires: Date.now() + CACHE_TTL_MS,
      entry: entry
    }));
  } catch (e) {}
}

function clearTrackCache(trackId) {
  if (trackId) storageSet('c_' + cacheGen() + '_' + trackId, '');
}

function httpGetJson(url, timeoutMs, headers) {
  try {
    var r = myspoti.http.get(url, { timeout: timeoutMs, headers: headers || {} });
    if (!r || r.status !== 200) return null;
    return safeJson(r.body);
  } catch (e) { return null; }
}

function resolveMonochromeStream(baseUrl, item, wantHiRes) {
  var id = item && (item.id || item.trackId);
  if (!id) return null;
  var q = wantHiRes ? 'HI_RES_LOSSLESS' : 'LOSSLESS';
  var data = httpGetJson(
    baseUrl + '/track/?id=' + encodeURIComponent(String(id)) + '&quality=' + q,
    FLAC_TIMEOUT_MS,
    { 'Accept': 'application/json', 'Origin': 'https://monochrome.st', 'Referer': 'https://monochrome.st/' }
  );
  if (!data) return null;

  var inner = data.data || data;
  var directUrl = inner.OriginalTrackUrl || inner.originalTrackUrl || inner.url || null;
  var bitDepth = Number(inner.bitDepth || (wantHiRes ? 24 : 16));
  var sampleRate = Number(inner.sampleRate || 44100);
  var durMs = item.duration ? Number(item.duration) * 1000 : undefined;

  if (directUrl && directUrl.indexOf('http') === 0) {
    return {
      url: directUrl, mimeType: 'audio/flac', format: 'flac', codec: 'flac',
      bitDepth: bitDepth, sampleRate: sampleRate, durationMs: durMs,
      sourceKey: 'mono', label: 'Monochrome FLAC'
    };
  }

  if (inner.manifest && typeof inner.manifest === 'string') {
    var decoded = b64Decode(inner.manifest);
    var jm = safeJson(decoded);
    if (jm && jm.urls && jm.urls.length) {
      var m = jm.mimeType || 'audio/flac';
      var isFlac = m.indexOf('flac') !== -1;
      return {
        url: jm.urls[0], mimeType: m,
        format: isFlac ? 'flac' : 'm4a', codec: isFlac ? 'flac' : 'aac',
        bitDepth: isFlac ? bitDepth : undefined, sampleRate: sampleRate,
        durationMs: durMs, sourceKey: 'mono', label: isFlac ? 'Monochrome FLAC' : 'Monochrome AAC'
      };
    }
    if (decoded.indexOf('<MPD') !== -1) {
      return {
        manifest: inner.manifest, mimeType: 'application/dash+xml', format: 'dash-flac',
        codec: 'flac', bitDepth: bitDepth, sampleRate: sampleRate,
        durationMs: durMs, sourceKey: 'mono', label: 'Monochrome DASH FLAC'
      };
    }
  }
  return null;
}

function pickMonochromeCandidate(body, track) {
  var data = safeJson(body);
  if (!data) return null;
  var items = (data.data && data.data.items) || data.items || data.tracks || [];
  if (!items.length) return null;

  var targetIsrc = track.isrc ? String(track.isrc).toUpperCase() : '';
  var targetDur = track.durationMs || 0;
  var targetTitle = normalizeStr(cleanTitle(track.title || track.name));

  for (var i = 0; i < items.length; i++) {
    if (targetIsrc && items[i].isrc && String(items[i].isrc).toUpperCase() === targetIsrc) {
      return items[i];
    }
  }
  for (var j = 0; j < items.length; j++) {
    var cand = items[j];
    var candDur = cand.duration ? Number(cand.duration) * 1000 : 0;
    if (!durationMatches(targetDur, candDur)) continue;
    var ct = normalizeStr(cand.title || cand.name || '');
    if (ct && (ct.indexOf(targetTitle) !== -1 || targetTitle.indexOf(ct) !== -1)) return cand;
  }
  return null;
}

function toDirectSaavnUrl(authUrl) {
  var base = String(authUrl || '').split('?')[0];
  return base.replace(/^https?:\/\/[^\/]+(?:\/jiosaavn\.cdn\.jio\.com)?\//i, 'https://aac.saavncdn.com/');
}

function pickJioSaavnStream(body, track) {
  var data = safeJson(body);
  if (!data) return null;
  var results = data.results || (data.data && data.data.results) || [];
  if (!results.length) return null;

  var targetDur = track.durationMs || 0;
  var targetTitle = normalizeStr(cleanTitle(track.title || track.name));
  var best = null;

  for (var i = 0; i < results.length; i++) {
    var s = results[i];
    var mi = s.more_info || {};
    var enc = mi.encrypted_media_url || s.encrypted_media_url;
    if (!enc) continue;
    var durMs = Number(mi.duration || s.duration || 0) * 1000;
    if (!durationMatches(targetDur, durMs)) continue;
    var sn = normalizeStr(s.title || s.song || s.name || '');
    if (sn === targetTitle || sn.indexOf(targetTitle) !== -1 || targetTitle.indexOf(sn) !== -1) {
      best = s; break;
    }
    if (!best) best = s;
  }
  if (!best) return null;

  var bmi = best.more_info || {};
  var encUrl = bmi.encrypted_media_url || best.encrypted_media_url;
  var isLow = String(bmi['320kbps']) === 'false' || String(best['320kbps']) === 'false';
  var br = isLow ? '160' : '320';
  var authUrl = 'https://www.jiosaavn.com/api.php?__call=song.generateAuthToken'
    + '&url=' + encodeURIComponent(encUrl)
    + '&bitrate=' + br + '&api_version=4&_format=json&ctx=web6dot0&_marker=0';

  var auth = httpGetJson(authUrl, FAST_TIMEOUT_MS, { 'Accept': 'application/json', 'User-Agent': MOBILE_UA });
  var rawUrl = auth && auth.auth_url;
  if (!rawUrl || rawUrl.indexOf('http') !== 0) return null;

  var directUrl = toDirectSaavnUrl(rawUrl);
  var bDur = Number(bmi.duration || best.duration || 0) * 1000;
  return {
    url: directUrl, mimeType: 'audio/mp4', format: 'm4a', codec: 'aac',
    bitrate: Number(br), sampleRate: 44100, durationMs: bDur || undefined,
    headers: { 'User-Agent': MOBILE_UA },
    sourceKey: 'jio', label: 'JioSaavn AAC ' + br + 'k'
  };
}

function pickYtmStream(body) {
  if (!body || typeof body !== 'string') return null;
  var match = body.match(/"videoId"\s*:\s*"([a-zA-Z0-9_-]{11})"/);
  if (!match || !match[1]) return null;

  try {
    var payload = JSON.stringify({
      videoId: match[1],
      context: { client: { clientName: 'ANDROID_VR', clientVersion: '1.60.19', hl: 'en', gl: 'IN' } }
    });
    var pRes = myspoti.http.post(
      'https://music.youtube.com/youtubei/v1/player?prettyPrint=false',
      payload,
      {
        timeout: FAST_TIMEOUT_MS,
        headers: { 'Content-Type': 'application/json', 'User-Agent': YTM_VR_UA }
      }
    );
    if (!pRes || pRes.status !== 200) return null;
    var pJson = safeJson(pRes.body);
    var formats = pJson && pJson.streamingData && pJson.streamingData.adaptiveFormats;
    if (!formats || !formats.length) return null;

    var bestMp4 = null, bestAny = null;
    for (var i = 0; i < formats.length; i++) {
      var f = formats[i];
      if (!f || !f.url || !f.mimeType || f.mimeType.indexOf('audio/') !== 0) continue;
      if (f.mimeType.indexOf('audio/mp4') === 0) {
        if (!bestMp4 || (f.bitrate || 0) > (bestMp4.bitrate || 0)) bestMp4 = f;
      }
      if (!bestAny || (f.bitrate || 0) > (bestAny.bitrate || 0)) bestAny = f;
    }
    var best = bestMp4 || bestAny;
    if (!best) return null;
    var isMp4 = best.mimeType.indexOf('audio/mp4') === 0;
    return {
      url: best.url, mimeType: isMp4 ? 'audio/mp4' : 'audio/webm',
      format: isMp4 ? 'm4a' : 'opus', codec: isMp4 ? 'aac' : 'opus',
      bitrate: best.bitrate ? Math.round(best.bitrate / 1000) : 128,
      sampleRate: Number(best.audioSampleRate || 44100),
      durationMs: best.approxDurationMs ? Number(best.approxDurationMs) : undefined,
      headers: { 'User-Agent': YTM_VR_UA },
      sourceKey: 'ytm', label: 'YT Music'
    };
  } catch (e) { return null; }
}

function runParallel(requests) {
  if (myspoti.http && typeof myspoti.http.all === 'function') {
    try { return myspoti.http.all(requests) || []; } catch (e) {}
  }
  var out = [];
  for (var i = 0; i < requests.length; i++) {
    var req = requests[i];
    try {
      if (req.method === 'POST') {
        out.push(myspoti.http.post(req.url, req.body || '', { headers: req.headers, timeout: req.timeout }));
      } else {
        out.push(myspoti.http.get(req.url, { headers: req.headers, timeout: req.timeout }));
      }
    } catch (err) { out.push(null); }
  }
  return out;
}

function resolveTrack(track) {
  if (!track) return null;
  var trackId = track.id || track.uri || '';
  var query = (cleanTitle(track.title || track.name || '') + ' ' + primaryArtist(track)).trim();
  if (!query) return null;

  var skipSource = '';
  var cached = getCached(trackId);
  var lastSrv = Number(storageGet('srv_' + trackId) || '0');
  if (cached) {
    if (Date.now() - lastSrv < RETRY_WINDOW_MS) {
      skipSource = cached.sourceKey || '';
      clearTrackCache(trackId);
      logMsg('retry detected for ' + query + ', skipping ' + skipSource);
    } else {
      storageSet('srv_' + trackId, String(Date.now()));
      return cached;
    }
  }

  var qChoice = getSetting('quality', 'CD Lossless FLAC');
  var wantFlac = qChoice !== 'Fast 320k AAC';
  var wantHiRes = qChoice === 'Hi Res FLAC';
  var monoBase = trimSlash(getSetting('monochrome_url', 'https://eu-central.monochrome.tf'));

  var reqs = [], tags = [];

  if (wantFlac && skipSource !== 'mono' && getBool('enable_monochrome', true) && !isOnCooldown('mono')) {
    reqs.push({
      url: monoBase + '/search/?s=' + encodeURIComponent(query),
      method: 'GET', timeout: FLAC_TIMEOUT_MS,
      headers: { 'Accept': 'application/json', 'Origin': 'https://monochrome.st', 'Referer': 'https://monochrome.st/' }
    });
    tags.push('mono');
  }
  if (skipSource !== 'jio' && getBool('enable_jiosaavn', true)) {
    reqs.push({
      url: 'https://www.jiosaavn.com/api.php?__call=search.getResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&q=' + encodeURIComponent(query) + '&n=5',
      method: 'GET', timeout: FAST_TIMEOUT_MS,
      headers: { 'Accept': 'application/json', 'User-Agent': MOBILE_UA }
    });
    tags.push('jio');
  }
  if (skipSource !== 'ytm' && getBool('enable_ytm', true)) {
    reqs.push({
      url: 'https://music.youtube.com/youtubei/v1/search?prettyPrint=false',
      method: 'POST', timeout: FAST_TIMEOUT_MS,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: query,
        params: 'EgWKAQIIAWoKEAoQAxAEEAkQBQ==',
        context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20261201.01.00', hl: 'en', gl: 'IN' } }
      })
    });
    tags.push('ytm');
  }
  if (!reqs.length) return null;

  var resps = runParallel(reqs);
  var monoBody = null, jioBody = null, ytmBody = null, stat = [];
  for (var i = 0; i < resps.length; i++) {
    var tag = tags[i], res = resps[i];
    stat.push(tag + '=' + (res ? res.status : 'ERR'));
    var ok = res && res.status === 200 && res.body;
    if (tag === 'mono') {
      if (ok && safeJson(res.body)) { monoBody = res.body; markSuccess('mono'); }
      else markFailure('mono');
    } else if (tag === 'jio' && ok) jioBody = res.body;
    else if (tag === 'ytm' && ok) ytmBody = res.body;
  }

  var entry = null;
  if (monoBody) {
    var item = pickMonochromeCandidate(monoBody, track);
    if (item) entry = resolveMonochromeStream(monoBase, item, wantHiRes);
  }
  if (!entry && jioBody) entry = pickJioSaavnStream(jioBody, track);
  if (!entry && ytmBody) entry = pickYtmStream(ytmBody);

  logMsg(query + ' [' + stat.join(' ') + '] -> ' + (entry ? entry.label : 'miss'));
  if (entry) {
    setCached(trackId, entry);
    storageSet('srv_' + trackId, String(Date.now()));
  }
  return entry;
}

function toAudioAnswer(e) {
  if (!e) return null;
  var o = { mimeType: e.mimeType, codec: e.codec, sampleRate: e.sampleRate };
  if (e.manifest) o.manifest = e.manifest; else o.url = e.url;
  if (e.bitDepth) o.bitDepth = e.bitDepth;
  if (e.bitrate) o.bitrate = e.bitrate;
  if (e.durationMs) o.durationMs = e.durationMs;
  if (e.headers) o.headers = e.headers;
  return o;
}

function toDownloadAnswer(e) {
  if (!e) return null;
  var o = { format: e.format || 'm4a', sampleRate: e.sampleRate };
  if (e.manifest) o.manifest = e.manifest; else o.url = e.url;
  if (e.bitDepth) o.bitDepth = e.bitDepth;
  if (e.headers) o.headers = e.headers;
  return o;
}

myspoti.provide('audio-source', function (t) { return toAudioAnswer(resolveTrack(t)); });
myspoti.provide('download-source', function (t) { return toDownloadAnswer(resolveTrack(t)); });
myspoti.provide('status', function () {
  var a = [];
  if (getBool('enable_monochrome', true) && !isOnCooldown('mono')) a.push('Monochrome FLAC');
  if (getBool('enable_jiosaavn', true)) a.push('JioSaavn 320k');
  if (getBool('enable_ytm', true)) a.push('YT Music');
  return { live: a.length > 0, detail: a.join(' · ') };
});
if (typeof myspoti.on === 'function') {
  myspoti.on('setting', function (ev) { if (ev && ev.key === 'reset_cache') clearAllState(); });
}
