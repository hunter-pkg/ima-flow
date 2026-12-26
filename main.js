// Ima-Flow v1.0.4 (ES5 for IMA / Revera / Orpheon Rhino runtime)
var EXT_VER = 'v108';
var FLAC_TIMEOUT_MS = 2200;
var FAST_TIMEOUT_MS = 2000;
var COOLDOWN_MS = 10 * 60 * 1000;
var CACHE_TTL_MS = 20 * 60 * 1000;
var DURATION_TOLERANCE_MS = 15000;
var MOBILE_UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36';
var YTM_VR_UA = 'com.google.android.apps.youtube.vr.oculus/1.61.48 (Linux; U; Android 12L)';

function logMsg(msg) {
  try {
    if (typeof console !== 'undefined' && console.log) console.log('[Ima-Flow] ' + msg);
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
  try {
    if (typeof myspoti.notify === 'function') {
      myspoti.notify('Ima-Flow cache and mirror cooldowns cleared');
    }
  } catch (e) {}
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
  if (fails >= 3) {
    storageSet('cd_' + k, String(Date.now() + COOLDOWN_MS));
    storageSet('fl_' + k, '0');
  } else {
    storageSet('fl_' + k, String(fails));
  }
}

function safeJson(text) {
  if (!text || typeof text !== 'string') return null;
  var t = text.replace(/^\s+/, '');
  if (t.charAt(0) !== '{' && t.charAt(0) !== '[') return null;
  try {
    // Preserve 64 bit numeric track IDs (15+ digits) as strings before JSON.parse
    var safe = t.replace(/("(?:id|track_id|trackId)"\s*:\s*)(\d{15,})/g, '$1"$2"');
    return JSON.parse(safe);
  } catch (e) { return null; }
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
    .replace(/\s*[-–—]\s*From\s+["'][^"']+["'].*$/ig, '')
    .replace(/\s*[-–—]\s*From\s+.*$/ig, '')
    .replace(/\s*\((?:feat\.\vert{}ft\.\vert{}with)\s+[^)]+\)/ig, '')
    .replace(/\s*\[[^\]]+\]/g, '')
    .replace(/\s*[-–—]\s*(?:Remastered|Single Version|Radio Edit|Original Motion Picture Soundtrack).*$/ig, '')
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

function toDurMs(val) {
  var n = Number(val || 0);
  if (!n || isNaN(n)) return 0;
  return n < 10000 ? n * 1000 : n;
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

function httpGetJson(url, timeoutMs, headers) {
  try {
    var r = myspoti.http.get(url, { timeout: timeoutMs, headers: headers || {} });
    if (!r || r.status !== 200) return null;
    return safeJson(r.body);
  } catch (e) { return null; }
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

function isDirectMonochromeHost(baseUrl) {
  var u = String(baseUrl || '').toLowerCase();
  return u.indexOf('monochrome.st') !== -1;
}

function extractMonoItems(data) {
  if (!data) return [];
  if (Array.isArray(data)) return data;
  if (Array.isArray(data.tracks)) return data.tracks;
  if (Array.isArray(data.items)) return data.items;
  if (Array.isArray(data.results)) return data.results;
  if (data.data) {
    if (Array.isArray(data.data)) return data.data;
    if (Array.isArray(data.data.tracks)) return data.data.tracks;
    if (Array.isArray(data.data.items)) return data.data.items;
  }
  return [];
}

function monoArtistText(item) {
  if (!item) return '';
  if (typeof item.artist === 'string') return item.artist;
  if (item.artist && item.artist.name) return item.artist.name;
  if (Array.isArray(item.artists) && item.artists.length) {
    var parts = [];
    for (var i = 0; i < item.artists.length; i++) {
      var a = item.artists[i];
      parts.push(typeof a === 'string' ? a : (a.name || ''));
    }
    return parts.join(' ');
  }
  return '';
}


function verifyStreamUrl(url, headers) {
  try {
    var h = {};
    if (headers) {
      for (var k in headers) {
        if (headers.hasOwnProperty(k)) h[k] = headers[k];
      }
    }
    h["Range"] = "bytes=0-1";
    var r = myspoti.http.get(url, { timeout: 1500, headers: h });
    if (r && (r.status === 200 || r.status === 206)) return true;
    logMsg("probe refused status=" + (r ? (r.status || r.error || "ERR") : "NULL"));
    return false;
  } catch (e) {
    return false;
  }
}

function monoHeaders() {
  var h = {
    "Accept": "application/json",
    "Origin": "https://monochrome.st",
    "Referer": "https://monochrome.st/",
    "User-Agent": MOBILE_UA
  };
  var tok = String(getSetting("monochrome_token", "") || "").trim();
  if (tok) h["Authorization"] = tok.indexOf("Bearer ") === 0 ? tok : ("Bearer " + tok);
  return h;
}

function pickDirectMonochromeFlac(baseUrl, body, track) {
  var data = safeJson(body);
  var items = extractMonoItems(data);
  if (!items.length) return null;

  var targetIsrc = track.isrc ? String(track.isrc).toUpperCase() : '';
  var targetDur = track.durationMs || 0;
  var targetTitle = normalizeStr(cleanTitle(track.title || track.name));
  var targetArtist = normalizeStr(primaryArtist(track));

  var best = null;
  var bestScore = -1;

  for (var i = 0; i < items.length; i++) {
    var it = items[i];
    if (!it) continue;
    var id = it.id || it.track_id || it.trackId;
    if (!id) continue;
    if (it.has_file === false || it.hasFile === false || it.available === false || it.playable === false) continue;

    var candIsrc = it.isrc ? String(it.isrc).toUpperCase() : '';
    var candDur = toDurMs(it.duration_ms || it.durationMs || it.duration);
    var candTitle = normalizeStr(cleanTitle(it.title || it.name || ''));
    var candArtist = normalizeStr(monoArtistText(it));

    if (targetIsrc && candIsrc && candIsrc === targetIsrc) {
      best = it;
      bestScore = 100;
      break;
    }

    if (!durationMatches(targetDur, candDur)) continue;
    var score = 0;
    if (candTitle === targetTitle) score += 50;
    else if (candTitle && targetTitle && (candTitle.indexOf(targetTitle) !== -1 || targetTitle.indexOf(candTitle) !== -1)) score += 30;
    else continue;

    if (targetArtist && candArtist && (candArtist.indexOf(targetArtist) !== -1 || targetArtist.indexOf(candArtist) !== -1)) {
      score += 30;
    }
    if (it.has_file === true || it.hasFile === true) score += 10;
    if (score > bestScore) {
      bestScore = score;
      best = it;
    }
  }

  if (!best) return null;
  var bestId = String(best.id || best.track_id || best.trackId);
  var streamUrl = best.stream_url || best.streamUrl || (baseUrl + '/track/' + encodeURIComponent(bestId));
  var bitDepth = Number(best.bit_depth || best.bitDepth || 16);
  var sampleRate = Number(best.sample_rate || best.sampleRate || 44100);
  var durMs = toDurMs(best.duration_ms || best.durationMs || best.duration);

  return {
    url: streamUrl,
    mimeType: 'audio/flac',
    format: 'flac',
    codec: 'flac',
    bitDepth: bitDepth,
    sampleRate: sampleRate,
    durationMs: durMs || undefined,
    headers: monoHeaders(),
    label: 'Monochrome FLAC ' + bitDepth + 'bit/' + (sampleRate / 1000) + 'kHz'
  };
}

function resolveCustomHifiStream(baseUrl, body, track) {
  var data = safeJson(body);
  var items = extractMonoItems(data);
  if (!items.length) return null;
  var targetIsrc = track.isrc ? String(track.isrc).toUpperCase() : '';
  var targetTitle = normalizeStr(cleanTitle(track.title || track.name));
  var targetDur = track.durationMs || 0;
  var picked = null;

  for (var i = 0; i < items.length; i++) {
    if (targetIsrc && items[i].isrc && String(items[i].isrc).toUpperCase() === targetIsrc) {
      picked = items[i]; break;
    }
  }
  if (!picked) {
    for (var j = 0; j < items.length; j++) {
      var c = items[j];
      if (!durationMatches(targetDur, toDurMs(c.duration_ms || c.duration))) continue;
      var ct = normalizeStr(c.title || c.name || '');
      if (ct && (ct.indexOf(targetTitle) !== -1 || targetTitle.indexOf(ct) !== -1)) { picked = c; break; }
    }
  }
  if (!picked || !picked.id) return null;

  var r = httpGetJson(
    baseUrl + '/track/?id=' + encodeURIComponent(String(picked.id)) + '&quality=LOSSLESS',
    FLAC_TIMEOUT_MS,
    { 'Accept': 'application/json' }
  );
  if (!r) return null;
  var inner = r.data || r;
  var directUrl = inner.OriginalTrackUrl || inner.originalTrackUrl || inner.url || null;
  var bitDepth = Number(inner.bitDepth || 16);
  var sampleRate = Number(inner.sampleRate || 44100);
  var durMs = toDurMs(picked.duration_ms || picked.duration);

  if (directUrl && directUrl.indexOf('http') === 0) {
    return {
      url: directUrl, mimeType: 'audio/flac', format: 'flac', codec: 'flac',
      bitDepth: bitDepth, sampleRate: sampleRate, durationMs: durMs || undefined,
      label: 'HiFi FLAC'
    };
  }
  if (inner.manifest && typeof inner.manifest === 'string') {
    var dec = b64Decode(inner.manifest);
    var jm = safeJson(dec);
    if (jm && jm.urls && jm.urls.length) {
      var m = jm.mimeType || 'audio/flac';
      var isFlac = m.indexOf('flac') !== -1;
      return {
        url: jm.urls[0], mimeType: m, format: isFlac ? 'flac' : 'm4a', codec: isFlac ? 'flac' : 'aac',
        bitDepth: isFlac ? bitDepth : undefined, sampleRate: sampleRate,
        durationMs: durMs || undefined, label: isFlac ? 'HiFi FLAC' : 'HiFi AAC'
      };
    }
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
    var durMs = toDurMs(mi.duration || s.duration);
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

  var bDur = toDurMs(bmi.duration || best.duration);
  return {
    url: toDirectSaavnUrl(rawUrl), mimeType: 'audio/mp4', format: 'm4a', codec: 'aac',
    bitrate: Number(br), sampleRate: 44100, durationMs: bDur || undefined,
    headers: { 'User-Agent': MOBILE_UA },
    label: 'JioSaavn AAC ' + br + 'k'
  };
}

function pickYtmStream(body) {
  if (!body || typeof body !== 'string') return null;
  var match = body.match(/"videoId"\s*:\s*"([a-zA-Z0-9_-]{11})"/);
  if (!match || !match[1]) return null;

  try {
    var payload = JSON.stringify({
      videoId: match[1],
      contentCheckOk: true,
      racyCheckOk: true,
      context: { client: { clientName: 'ANDROID_VR', clientVersion: '1.61.48', hl: 'en', gl: 'IN' } }
    });
    var pRes = myspoti.http.post(
      'https://www.youtube.com/youtubei/v1/player?prettyPrint=false',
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
      label: 'YT Music'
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
  var cached = getCached(trackId);
  if (cached) return cached;

  var query = (cleanTitle(track.title || track.name || '') + ' ' + primaryArtist(track)).trim();
  if (!query) return null;

  var qChoice = getSetting('quality', 'Lossless FLAC (Best)');
  var wantFlac = qChoice !== 'Fast 320k AAC';
  var monoBase = trimSlash(getSetting('monochrome_url', 'https://apiv2.monochrome.st/default'));
  if (!monoBase || monoBase.indexOf('monochrome.tf') !== -1 || monoBase.indexOf('tracks.monochrome.st') !== -1) {
    monoBase = 'https://apiv2.monochrome.st/default';
  }
  var directMono = isDirectMonochromeHost(monoBase);

  var reqs = [], tags = [];

  if (wantFlac && getBool('enable_monochrome', true) && !isOnCooldown('mono')) {
    var monoUrl = directMono
      ? (monoBase + '/search/tracks?q=' + encodeURIComponent(query) + '&limit=10')
      : (monoBase + '/search/?s=' + encodeURIComponent(query));
    reqs.push({
      url: monoUrl,
      method: 'GET',
      timeout: FLAC_TIMEOUT_MS,
      headers: {
        'Accept': 'application/json',
        'Origin': 'https://monochrome.st',
        'Referer': 'https://monochrome.st/',
        'User-Agent': MOBILE_UA
      }
    });
    tags.push('mono');
  }
  if (getBool('enable_jiosaavn', true)) {
    reqs.push({
      url: 'https://www.jiosaavn.com/api.php?__call=search.getResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&q=' + encodeURIComponent(query) + '&n=5',
      method: 'GET',
      timeout: FAST_TIMEOUT_MS,
      headers: { 'Accept': 'application/json', 'User-Agent': MOBILE_UA }
    });
    tags.push('jio');
  }
  if (getBool('enable_ytm', true)) {
    reqs.push({
      url: 'https://music.youtube.com/youtubei/v1/search?prettyPrint=false',
      method: 'POST',
      timeout: FAST_TIMEOUT_MS,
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
    var code = res ? (res.status || res.error || 'ERR') : 'NULL';
    stat.push(tag + '=' + code);
    var ok = res && res.status === 200 && res.body;
    if (tag === 'mono') {
      if (ok && safeJson(res.body)) { monoBody = res.body; markSuccess('mono'); }
      else markFailure('mono');
    } else if (tag === 'jio' && ok) jioBody = res.body;
    else if (tag === 'ytm' && ok) ytmBody = res.body;
  }

  var entry = null;
  if (monoBody) {
    var cand = directMono
      ? pickDirectMonochromeFlac(monoBase, monoBody, track)
      : resolveCustomHifiStream(monoBase, monoBody, track);
    if (cand && cand.url) {
      if (verifyStreamUrl(cand.url, cand.headers)) {
        entry = cand;
      } else {
        storageSet("cd_" + EXT_VER + "_mono", String(Date.now() + COOLDOWN_MS));
        logMsg("Monochrome stream blocked (401/403), switching to JioSaavn 320k");
      }
    } else if (cand && cand.manifest) {
      entry = cand;
    }
  }
  if (!entry && jioBody) entry = pickJioSaavnStream(jioBody, track);
  if (!entry && ytmBody) entry = pickYtmStream(ytmBody);

  logMsg(query + ' [' + stat.join(' ') + '] -> ' + (entry ? entry.label : 'miss'));
  if (entry) setCached(trackId, entry);
  return entry;
}

function toAudioAnswer(e) {
  if (!e) return null;
  var codecOut = e.codec;
  if (codecOut !== 'flac' && getBool('force_lossless_label', false)) {
    codecOut = 'lossless';
  }
  var o = { mimeType: e.mimeType, codec: codecOut, sampleRate: e.sampleRate };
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
