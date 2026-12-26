// Ima-Flow v1.0.9 (ES5 for IMA / Revera Rhino runtime)
var EXT_VER = 'v110';
var FLAC_TIMEOUT_MS = 2200;
var FAST_TIMEOUT_MS = 2000;
var PROBE_TIMEOUT_MS = 1500;
var COOLDOWN_MS = 10 * 60 * 1000;
var CACHE_TTL_MS = 20 * 60 * 1000;
var DURATION_TOLERANCE_MS = 6000;
var MOBILE_UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36';
var YTM_IOS_UA = 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X)';
var STRICT_MODS = ['remix', 'live', 'acoustic', 'unplugged', 'instrumental', 'karaoke', 'mashup', 'lofi', 'slowed', 'sped'];
var BLOCK_MODS = ['remix', 'live', 'acoustic', 'unplugged', 'instrumental', 'karaoke', 'mashup', 'lofi', 'slowed', 'sped', 'cover', 'ringtone', 'bgm', 'dialogue', '8d'];

function logMsg(msg) {
  try { if (typeof console !== 'undefined' && console.log) console.log('[Ima-Flow] ' + msg); } catch (e) {}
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
function trimSlash(u) { return String(u || '').replace(/\/+$/, ''); }
function storageGet(k) { try { return myspoti.storage ? myspoti.storage.get(k) : null; } catch (e) { return null; } }
function storageSet(k, v) { try { if (myspoti.storage) myspoti.storage.set(k, String(v)); } catch (e) {} }
function cacheGen() { return storageGet('cg_' + EXT_VER) || EXT_VER; }
function clearAllState() {
  storageSet('cd_' + EXT_VER + '_mono', '0');
  storageSet('fl_' + EXT_VER + '_mono', '0');
  storageSet('cg_' + EXT_VER, String(Date.now()));
  logMsg('cache and cooldowns cleared');
  try { if (typeof myspoti.notify === 'function') myspoti.notify('Ima-Flow cache and mirror cooldowns cleared'); } catch (e) {}
}
function isOnCooldown(k) { return Number(storageGet('cd_' + EXT_VER + '_' + k) || '0') > Date.now(); }
function markSuccess(k) { storageSet('fl_' + EXT_VER + '_' + k, '0'); }
function markFailure(h) {
  var k = EXT_VER + '_' + h;
  var f = Number(storageGet('fl_' + k) || '0') + 1;
  if (f >= 3) { storageSet('cd_' + k, String(Date.now() + COOLDOWN_MS)); storageSet('fl_' + k, '0'); }
  else storageSet('fl_' + k, String(f));
}
function safeJson(text) {
  if (!text || typeof text !== 'string') return null;
  var t = text.replace(/^\s+/, '');
  if (t.charAt(0) !== '{' && t.charAt(0) !== '[') return null;
  try {
    return JSON.parse(t.replace(/("(?:id|track_id|trackId)"\s*:\s*)(\d{15,})/g, '$1"$2"'));
  } catch (e) { return null; }
}
function allArtists(track) {
  var out = [];
  if (!track) return out;
  if (track.artists && track.artists.length) {
    for (var i = 0; i < track.artists.length; i++) {
      var a = track.artists[i];
      var n = typeof a === 'string' ? a : (a && a.name ? a.name : '');
      if (n) out.push(n);
    }
  }
  if (track.artist && typeof track.artist === 'string') {
    var parts = track.artist.split(/,|&|\band\b/i);
    for (var j = 0; j < parts.length; j++) {
      var p = parts[j].trim();
      if (p && out.indexOf(p) === -1) out.push(p);
    }
  }
  return out;
}
function primaryArtist(t) { var l = allArtists(t); return l.length ? l[0] : ''; }
function decodeHtml(s) {
  return String(s || '').replace(/&quot;/ig, '"').replace(/&#039;|&apos;/ig, "'").replace(/&amp;/ig, '&').replace(/&[a-z0-9#]+;/ig, ' ');
}
function cleanTitle(title) {
  return decodeHtml(title)
    .replace(/\s*\(From\s+"[^"]+"\)/ig, "")
    .replace(/\s*\(From\s+'[^']+'\)/ig, "")
    .replace(/\s*\(From\s+[^)]+\)/ig, "")
    .replace(/\s*[-–—]\s*From\s+.*$/ig, "")
    .replace(/\s*\(feat\.?\s+[^)]+\)/ig, "")
    .replace(/\s*\(ft\.?\s+[^)]+\)/ig, "")
    .replace(/\s*\(with\s+[^)]+\)/ig, "")
    .replace(/\s*\(Original\s+Motion\s+Picture\s+Soundtrack[^)]*\)/ig, "")
    .replace(/\s*\(Motion\s+Picture\s+Soundtrack[^)]*\)/ig, "")
    .replace(/\s*\(Soundtrack[^)]*\)/ig, "")
    .replace(/\s*\(OST\)/ig, "")
    .replace(/\s*\(Remastered[^)]*\)/ig, "")
    .replace(/\s*\(Radio\s+Edit\)/ig, "")
    .replace(/\s*\(Single\s+Version\)/ig, "")
    .replace(/\s*\[[^\]]+\]/g, "")
    .replace(/\s*[-–—]\s*Remastered.*$/ig, "")
    .replace(/\s*[-–—]\s*Single Version.*$/ig, "")
    .replace(/\s*[-–—]\s*Radio Edit.*$/ig, "")
    .replace(/\s*[-–—]\s*Original Motion Picture Soundtrack.*$/ig, "")
    .replace(/\s*[-–—]\s*Version,?\s*\d+$/ig, "")
    .replace(/\s+/g, " ").trim();
}
function normalizeStr(s) {
  return decodeHtml(s).toLowerCase().replace(/lo[\s-]+fi/g, 'lofi').replace(/sped[\s-]+up/g, 'sped').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}
function tokenize(s) {
  var n = normalizeStr(s);
  if (!n) return [];
  var raw = n.split(' '), out = [];
  for (var i = 0; i < raw.length; i++) if (raw[i] && out.indexOf(raw[i]) === -1) out.push(raw[i]);
  return out;
}
function extractMods(rawTitle) {
  var toks = tokenize(rawTitle), found = {};
  for (var i = 0; i < BLOCK_MODS.length; i++) if (toks.indexOf(BLOCK_MODS[i]) !== -1) found[BLOCK_MODS[i]] = true;
  return found;
}
function modifiersCompatible(targetRaw, candRaw) {
  var tMods = extractMods(targetRaw), cMods = extractMods(candRaw);
  for (var i = 0; i < BLOCK_MODS.length; i++) if (cMods[BLOCK_MODS[i]] && !tMods[BLOCK_MODS[i]]) return false;
  for (var j = 0; j < STRICT_MODS.length; j++) if (tMods[STRICT_MODS[j]] && !cMods[STRICT_MODS[j]]) return false;
  return true;
}
function stripModTokens(tokens) {
  var out = [];
  for (var i = 0; i < tokens.length; i++) if (BLOCK_MODS.indexOf(tokens[i]) === -1) out.push(tokens[i]);
  return out.length ? out : tokens;
}
function titleScore(targetRaw, candRaw) {
  var tCore = stripModTokens(tokenize(cleanTitle(targetRaw)));
  var cCore = stripModTokens(tokenize(cleanTitle(candRaw)));
  if (!tCore.length || !cCore.length) return -1;
  var tStr = tCore.join(' '), cStr = cCore.join(' ');
  if (tStr === cStr) return 60;
  var hit = 0;
  for (var i = 0; i < tCore.length; i++) if (cCore.indexOf(tCore[i]) !== -1) hit++;
  var ratio = hit / tCore.length;
  if (tCore.length === 1) {
    if (hit !== 1 || cCore.length > 3) return -1;
    return cCore.length === 1 ? 60 : 42;
  }
  if (ratio < 0.75) return -1;
  if (cCore.length > tCore.length + 4 && cStr.indexOf(tStr) === -1) return -1;
  return Math.round(ratio * 50);
}
function artistMatches(targetArtists, candArtistStr) {
  if (!targetArtists || !targetArtists.length) return true;
  var cNorm = normalizeStr(candArtistStr);
  if (!cNorm) return false;
  var cToks = tokenize(cNorm);
  for (var i = 0; i < targetArtists.length; i++) {
    var aNorm = normalizeStr(targetArtists[i]);
    if (!aNorm) continue;
    if (cNorm.indexOf(aNorm) !== -1) return true;
    var aToks = tokenize(aNorm);
    for (var j = 0; j < aToks.length; j++) if (aToks[j].length >= 3 && cToks.indexOf(aToks[j]) !== -1) return true;
  }
  return false;
}
function toDurMs(val) { var n = Number(val || 0); return (!n || isNaN(n)) ? 0 : (n < 10000 ? n * 1000 : n); }
function parseClockMs(text) {
  var m = String(text || '').match(/(?:(\d+):)?(\d{1,2}):(\d{2})/);
  return m ? (((m[1] ? Number(m[1]) : 0) * 3600) + (Number(m[2]) * 60) + Number(m[3])) * 1000 : 0;
}
function durationMatches(targetMs, candMs) {
  if (!targetMs) return true;
  if (!candMs) return false;
  return Math.abs(targetMs - candMs) <= DURATION_TOLERANCE_MS;
}
function getCached(trackId) {
  if (!trackId) return null;
  var obj = safeJson(storageGet('c_' + cacheGen() + '_' + trackId));
  return (obj && obj.expires && obj.expires >= Date.now() && obj.entry) ? obj.entry : null;
}
function setCached(trackId, entry) {
  if (!trackId || !entry || (!entry.url && !entry.manifest)) return;
  try { storageSet('c_' + cacheGen() + '_' + trackId, JSON.stringify({ expires: Date.now() + CACHE_TTL_MS, entry: entry })); } catch (e) {}
}
function httpGetJson(url, timeoutMs, headers) {
  try {
    var r = myspoti.http.get(url, { timeout: timeoutMs, headers: headers || {} });
    return (r && r.status === 200) ? safeJson(r.body) : null;
  } catch (e) { return null; }
}
function verifyStreamUrl(url, headers) {
  if (!url || url.indexOf('http') !== 0) return false;
  try {
    var h = {};
    if (headers) for (var k in headers) if (headers.hasOwnProperty(k)) h[k] = headers[k];
    if (myspoti.http && typeof myspoti.http.head === 'function') {
      var hr = myspoti.http.head(url, { timeout: PROBE_TIMEOUT_MS, headers: h });
      if (hr && (hr.status === 200 || hr.status === 206)) return true;
      if (hr && hr.status && hr.status !== 405 && hr.status !== 501) { logMsg('probe refused status=' + hr.status); return false; }
    }
    h['Range'] = 'bytes=0-1';
    var r = myspoti.http.get(url, { timeout: PROBE_TIMEOUT_MS, headers: h });
    if (r && (r.status === 200 || r.status === 206)) return true;
    logMsg('probe refused status=' + (r ? (r.status || r.error || 'ERR') : 'NULL'));
    return false;
  } catch (e) { return false; }
}
function monoHeaders() {
  var h = { 'Accept': 'application/json', 'Origin': 'https://monochrome.st', 'Referer': 'https://monochrome.st/', 'User-Agent': MOBILE_UA };
  var tok = String(getSetting('monochrome_token', '') || '').trim();
  if (tok) h['Authorization'] = tok.indexOf('Bearer ') === 0 ? tok : ('Bearer ' + tok);
  return h;
}
function b64Decode(input) {
  var c = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  var s = String(input || '').replace(/-/g, '+').replace(/_/g, '/').replace(/[^A-Za-z0-9+/=]/g, '');
  var out = '', i = 0;
  while (i < s.length) {
    var e1 = c.indexOf(s.charAt(i++)), e2 = c.indexOf(s.charAt(i++));
    var c3 = s.charAt(i++), c4 = s.charAt(i++);
    var e3 = c3 === '=' ? 64 : c.indexOf(c3), e4 = c4 === '=' ? 64 : c.indexOf(c4);
    if (e1 < 0 || e2 < 0) break;
    out += String.fromCharCode((e1 << 2) | (e2 >> 4));
    if (e3 !== 64 && e3 >= 0) out += String.fromCharCode(((e2 & 15) << 4) | (e3 >> 2));
    if (e4 !== 64 && e4 >= 0) out += String.fromCharCode(((e3 & 3) << 6) | e4);
  }
  return out;
}
function isDirectMonochromeHost(u) { return String(u || '').toLowerCase().indexOf('monochrome.st') !== -1; }
function extractMonoItems(d) {
  if (!d) return [];
  if (Array.isArray(d)) return d;
  if (Array.isArray(d.tracks)) return d.tracks;
  if (Array.isArray(d.items)) return d.items;
  if (Array.isArray(d.results)) return d.results;
  if (d.data) {
    if (Array.isArray(d.data)) return d.data;
    if (Array.isArray(d.data.tracks)) return d.data.tracks;
    if (Array.isArray(d.data.items)) return d.data.items;
  }
  return [];
}
function monoArtistText(it) {
  if (!it) return '';
  if (typeof it.artist === 'string') return it.artist;
  if (it.artist && it.artist.name) return it.artist.name;
  if (Array.isArray(it.artists) && it.artists.length) {
    var p = [];
    for (var i = 0; i < it.artists.length; i++) p.push(typeof it.artists[i] === 'string' ? it.artists[i] : (it.artists[i].name || ''));
    return p.join(' ');
  }
  return '';
}
function pickDirectMonochromeFlac(baseUrl, body, track) {
  var items = extractMonoItems(safeJson(body));
  if (!items.length) return null;
  var tIsrc = track.isrc ? String(track.isrc).toUpperCase() : '', tDur = track.durationMs || 0;
  var tRaw = track.title || track.name || '', tArt = allArtists(track), best = null, bestScore = -1;
  for (var i = 0; i < items.length; i++) {
    var it = items[i];
    if (!it) continue;
    var id = it.id || it.track_id || it.trackId;
    if (!id || it.has_file === false || it.hasFile === false || it.available === false || it.playable === false) continue;
    var cDur = toDurMs(it.duration_ms || it.durationMs || it.duration);
    if (tIsrc && it.isrc && String(it.isrc).toUpperCase() === tIsrc && durationMatches(tDur, cDur)) { best = it; break; }
    if (!durationMatches(tDur, cDur) || !modifiersCompatible(tRaw, it.title || it.name || '')) continue;
    var ts = titleScore(tRaw, it.title || it.name || '');
    if (ts < 0 || !artistMatches(tArt, monoArtistText(it))) continue;
    var sc = ts + 30 + (it.has_file === true || it.hasFile === true ? 10 : 0);
    if (sc > bestScore) { bestScore = sc; best = it; }
  }
  if (!best) return null;
  var bid = String(best.id || best.track_id || best.trackId);
  var bd = Number(best.bit_depth || best.bitDepth || 16), sr = Number(best.sample_rate || best.sampleRate || 44100);
  return {
    url: best.stream_url || best.streamUrl || (baseUrl + '/track/' + encodeURIComponent(bid)),
    mimeType: 'audio/flac', format: 'flac', codec: 'flac', bitDepth: bd, sampleRate: sr,
    durationMs: toDurMs(best.duration_ms || best.durationMs || best.duration) || undefined,
    headers: monoHeaders(), source: (bd > 16 || sr > 48000) ? 'Hi-Res Lossless' : 'Lossless',
    label: 'Monochrome FLAC ' + bd + 'bit/' + (sr / 1000) + 'kHz'
  };
}
function resolveCustomHifiStream(baseUrl, body, track) {
  var items = extractMonoItems(safeJson(body));
  if (!items.length) return null;
  var tIsrc = track.isrc ? String(track.isrc).toUpperCase() : '', tDur = track.durationMs || 0;
  var tRaw = track.title || track.name || '', tArt = allArtists(track), picked = null, bestScore = -1;
  for (var i = 0; i < items.length; i++) {
    var c = items[i];
    if (!c || !c.id) continue;
    var cDur = toDurMs(c.duration_ms || c.duration);
    if (tIsrc && c.isrc && String(c.isrc).toUpperCase() === tIsrc && durationMatches(tDur, cDur)) { picked = c; break; }
    if (!durationMatches(tDur, cDur) || !modifiersCompatible(tRaw, c.title || c.name || '')) continue;
    var ts = titleScore(tRaw, c.title || c.name || '');
    if (ts >= 0 && artistMatches(tArt, monoArtistText(c)) && ts > bestScore) { bestScore = ts; picked = c; }
  }
  if (!picked) return null;
  var r = httpGetJson(baseUrl + '/track/?id=' + encodeURIComponent(String(picked.id)) + '&quality=LOSSLESS', FLAC_TIMEOUT_MS, monoHeaders());
  if (!r) return null;
  var inner = r.data || r, direct = inner.OriginalTrackUrl || inner.originalTrackUrl || inner.url || null;
  var bd = Number(inner.bitDepth || 16), sr = Number(inner.sampleRate || 44100), dur = toDurMs(picked.duration_ms || picked.duration) || undefined;
  if (direct && direct.indexOf('http') === 0) {
    return { url: direct, mimeType: 'audio/flac', format: 'flac', codec: 'flac', bitDepth: bd, sampleRate: sr, durationMs: dur, source: (bd > 16 || sr > 48000) ? 'Hi-Res Lossless' : 'Lossless', label: 'HiFi FLAC' };
  }
  if (inner.manifest && typeof inner.manifest === 'string') {
    var jm = safeJson(b64Decode(inner.manifest));
    if (jm && jm.urls && jm.urls.length) {
      var m = jm.mimeType || 'audio/flac', fl = m.indexOf('flac') !== -1;
      return { url: jm.urls[0], mimeType: m, format: fl ? 'flac' : 'm4a', codec: fl ? 'flac' : 'aac', bitDepth: fl ? bd : undefined, sampleRate: sr, durationMs: dur, source: fl ? ((bd > 16 || sr > 48000) ? 'Hi-Res Lossless' : 'Lossless') : 'Very High', label: fl ? 'HiFi FLAC' : 'HiFi AAC' };
    }
  }
  return null;
}
function toDirectSaavnUrl(u) {
  return String(u || '').split('?')[0].replace(/^https?:\/\/[^\/]+(?:\/jiosaavn\.cdn\.jio\.com)?\//i, 'https://aac.saavncdn.com/');
}
function jioArtistText(s) {
  var p = [], mi = s.more_info || {};
  if (s.subtitle) p.push(s.subtitle);
  if (mi.music) p.push(mi.music);
  if (mi.singers) p.push(mi.singers);
  if (mi.artistMap) {
    var g = [mi.artistMap.primary_artists, mi.artistMap.featured_artists, mi.artistMap.artists];
    for (var x = 0; x < g.length; x++) if (Array.isArray(g[x])) for (var y = 0; y < g[x].length; y++) if (g[x][y] && g[x][y].name) p.push(g[x][y].name);
  }
  return p.join(' ');
}
function pickJioSaavnStream(body, track) {
  var data = safeJson(body);
  var res = data && (data.results || (data.data && data.data.results)) || [];
  if (!res.length) return null;
  var tDur = track.durationMs || 0, tRaw = track.title || track.name || '', tArt = allArtists(track), cands = [];
  for (var i = 0; i < res.length; i++) {
    var s = res[i], mi = s && s.more_info || {};
    var enc = s && (mi.encrypted_media_url || s.encrypted_media_url);
    if (!enc) continue;
    var durMs = toDurMs(mi.duration || s.duration);
    if (!durationMatches(tDur, durMs)) continue;
    var ct = s.title || s.song || s.name || '';
    if (!modifiersCompatible(tRaw, ct)) continue;
    var ts = titleScore(tRaw, ct);
    if (ts < 0 || !artistMatches(tArt, jioArtistText(s))) continue;
    var pen = tDur && durMs ? Math.round(Math.abs(tDur - durMs) / 500) : 0;
    var is320 = String(mi['320kbps']) !== 'false' && String(s['320kbps']) !== 'false';
    cands.push({ enc: enc, durMs: durMs, br: is320 ? '320' : '160', score: ts + (is320 ? 15 : 0) - pen });
  }
  if (!cands.length) return null;
  cands.sort(function (a, b) { return b.score - a.score; });
  for (var t = 0; t < Math.min(cands.length, 2); t++) {
    var c = cands[t];
    var auth = httpGetJson('https://www.jiosaavn.com/api.php?__call=song.generateAuthToken&url=' + encodeURIComponent(c.enc) + '&bitrate=' + c.br + '&api_version=4&_format=json&ctx=web6dot0&_marker=0', FAST_TIMEOUT_MS, { 'Accept': 'application/json', 'User-Agent': MOBILE_UA });
    var rawUrl = auth && auth.auth_url;
    if (!rawUrl || rawUrl.indexOf('http') !== 0) continue;
    var dUrl = toDirectSaavnUrl(rawUrl), hdrs = { 'User-Agent': MOBILE_UA };
    var fUrl = verifyStreamUrl(dUrl, hdrs) ? dUrl : (rawUrl !== dUrl && verifyStreamUrl(rawUrl, hdrs) ? rawUrl : null);
    if (fUrl) return { url: fUrl, mimeType: 'audio/mp4', format: 'm4a', codec: 'aac', sampleRate: 44100, durationMs: c.durMs || undefined, headers: hdrs, source: c.br === '320' ? 'Very High' : 'Lossy', label: 'JioSaavn AAC ' + c.br + 'k' };
  }
  return null;
}
function collectYtmRows(obj, rows) {
  if (!obj || typeof obj !== 'object') return;
  if (obj.musicResponsiveListItemRenderer) {
    var r = obj.musicResponsiveListItemRenderer, vid = r.playlistItemData && r.playlistItemData.videoId;
    if (vid) {
      var cols = [], fc = r.flexColumns || [];
      for (var i = 0; i < fc.length; i++) {
        var runs = fc[i] && fc[i].musicResponsiveListItemFlexColumnRenderer && fc[i].musicResponsiveListItemFlexColumnRenderer.text && fc[i].musicResponsiveListItemFlexColumnRenderer.text.runs;
        var txt = '';
        if (Array.isArray(runs)) for (var j = 0; j < runs.length; j++) txt += (runs[j].text || '');
        cols.push(txt);
      }
      rows.push({ vid: vid, title: cols[0] || '', meta: cols[1] || '' });
    }
    return;
  }
  if (Array.isArray(obj)) { for (var a = 0; a < obj.length; a++) collectYtmRows(obj[a], rows); }
  else { for (var k in obj) if (obj.hasOwnProperty(k)) collectYtmRows(obj[k], rows); }
}
function pickYtmStream(body, track) {
  var sj = safeJson(body);
  if (!sj) return null;
  var rows = [];
  collectYtmRows(sj, rows);
  var tDur = track.durationMs || 0, tRaw = track.title || track.name || '', tArt = allArtists(track), vid = null, bestSc = -1;
  for (var i = 0; i < rows.length; i++) {
    var row = rows[i];
    if (!durationMatches(tDur, parseClockMs(row.meta)) || !modifiersCompatible(tRaw, row.title)) continue;
    var ts = titleScore(tRaw, row.title);
    if (ts >= 0 && artistMatches(tArt, row.meta) && ts > bestSc) { bestSc = ts; vid = row.vid; }
  }
  if (!vid) return null;
  try {
    var pRes = myspoti.http.post('https://www.youtube.com/youtubei/v1/player?prettyPrint=false',
      JSON.stringify({ videoId: vid, contentCheckOk: true, racyCheckOk: true, context: { client: { clientName: 'IOS', clientVersion: '20.10.4', deviceMake: 'Apple', deviceModel: 'iPhone16,2', hl: 'en', gl: 'IN' } } }),
      { timeout: FAST_TIMEOUT_MS, headers: { 'Content-Type': 'application/json', 'User-Agent': YTM_IOS_UA } });
    var pJson = pRes && pRes.status === 200 ? safeJson(pRes.body) : null;
    var fmts = pJson && pJson.streamingData && pJson.streamingData.adaptiveFormats || [];
    var best = null;
    for (var f = 0; f < fmts.length; f++) if (fmts[f] && fmts[f].url && fmts[f].mimeType && fmts[f].mimeType.indexOf('audio/') === 0 && (!best || (fmts[f].bitrate || 0) > (best.bitrate || 0))) best = fmts[f];
    if (!best) return null;
    var hdrs = { 'User-Agent': YTM_IOS_UA };
    if (!verifyStreamUrl(best.url, hdrs)) return null;
    var mp4 = best.mimeType.indexOf('audio/mp4') === 0, kbps = best.bitrate ? Math.round(best.bitrate / 1000) : 128;
    return { url: best.url, mimeType: mp4 ? 'audio/mp4' : 'audio/webm', format: mp4 ? 'm4a' : 'opus', codec: mp4 ? 'aac' : 'opus', sampleRate: Number(best.audioSampleRate || 44100), durationMs: best.approxDurationMs ? Number(best.approxDurationMs) : undefined, headers: hdrs, source: kbps >= 240 ? 'Very High' : 'Lossy', label: 'YT Music ' + kbps + 'k' };
  } catch (e) { return null; }
}
function runParallel(reqs) {
  if (myspoti.http && typeof myspoti.http.all === 'function') { try { return myspoti.http.all(reqs) || []; } catch (e) {} }
  var out = [];
  for (var i = 0; i < reqs.length; i++) {
    try { out.push(reqs[i].method === 'POST' ? myspoti.http.post(reqs[i].url, reqs[i].body || '', { headers: reqs[i].headers, timeout: reqs[i].timeout }) : myspoti.http.get(reqs[i].url, { headers: reqs[i].headers, timeout: reqs[i].timeout })); }
    catch (err) { out.push(null); }
  }
  return out;
}
function resolveTrack(track) {
  if (!track) return null;
  var trackId = track.id || track.uri || '', cached = getCached(trackId);
  if (cached) return cached;
  var query = (cleanTitle(track.title || track.name || '') + ' ' + primaryArtist(track)).trim();
  if (!query) return null;
  var wantFlac = getSetting('quality', 'Lossless FLAC (Best)') !== 'Fast 320k AAC';
  var monoBase = trimSlash(getSetting('monochrome_url', 'https://apiv2.monochrome.st/default'));
  if (!monoBase || monoBase.indexOf('monochrome.tf') !== -1 || monoBase.indexOf('tracks.monochrome.st') !== -1) monoBase = 'https://apiv2.monochrome.st/default';
  var directMono = isDirectMonochromeHost(monoBase), reqs = [], tags = [];
  var hasMonoTok = !!String(getSetting('monochrome_token', '') || '').trim();
  if (wantFlac && getBool('enable_monochrome', true) && (!directMono || hasMonoTok) && !isOnCooldown('mono')) {
    reqs.push({ url: directMono ? (monoBase + '/search/tracks?q=' + encodeURIComponent(query) + '&limit=10') : (monoBase + '/search/?s=' + encodeURIComponent(query)), method: 'GET', timeout: FLAC_TIMEOUT_MS, headers: monoHeaders() });
    tags.push('mono');
  }
  if (getBool('enable_jiosaavn', true)) {
    reqs.push({ url: 'https://www.jiosaavn.com/api.php?__call=search.getResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&q=' + encodeURIComponent(query) + '&n=10', method: 'GET', timeout: FAST_TIMEOUT_MS, headers: { 'Accept': 'application/json', 'User-Agent': MOBILE_UA } });
    tags.push('jio');
  }
  if (getBool('enable_ytm', false)) {
    reqs.push({ url: 'https://music.youtube.com/youtubei/v1/search?prettyPrint=false', method: 'POST', timeout: FAST_TIMEOUT_MS, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: query, params: 'EgWKAQIIAWoKEAoQAxAEEAkQBQ==', context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20261201.01.00', hl: 'en', gl: 'IN' } } }) });
    tags.push('ytm');
  }
  if (!reqs.length) return null;
  var resps = runParallel(reqs), monoBody = null, jioBody = null, ytmBody = null, stat = [];
  for (var i = 0; i < resps.length; i++) {
    var tag = tags[i], res = resps[i], ok = res && res.status === 200 && res.body;
    stat.push(tag + '=' + (res ? (res.status || res.error || 'ERR') : 'NULL'));
    if (tag === 'mono') { if (ok && safeJson(res.body)) { monoBody = res.body; markSuccess('mono'); } else markFailure('mono'); }
    else if (tag === 'jio' && ok) jioBody = res.body;
    else if (tag === 'ytm' && ok) ytmBody = res.body;
  }
  var entry = null;
  if (monoBody) {
    var cand = directMono ? pickDirectMonochromeFlac(monoBase, monoBody, track) : resolveCustomHifiStream(monoBase, monoBody, track);
    if (cand && cand.url) {
      if (verifyStreamUrl(cand.url, cand.headers)) entry = cand;
      else { storageSet('cd_' + EXT_VER + '_mono', String(Date.now() + COOLDOWN_MS)); logMsg('Monochrome stream blocked, using verified fallback'); }
    } else if (cand && cand.manifest) entry = cand;
  }
  if (!entry && jioBody) entry = pickJioSaavnStream(jioBody, track);
  if (!entry && ytmBody) entry = pickYtmStream(ytmBody, track);
  logMsg(query + ' [' + stat.join(' ') + '] -> ' + (entry ? entry.label : 'miss'));
  if (entry) setCached(trackId, entry);
  return entry;
}
function toAudioAnswer(e) {
  if (!e) return null;
  var o = { mimeType: e.mimeType, codec: e.codec, sampleRate: e.sampleRate };
  if (e.manifest) o.manifest = e.manifest; else o.url = e.url;
  if (e.bitDepth) o.bitDepth = e.bitDepth;
  if (e.durationMs) o.durationMs = e.durationMs;
  if (e.headers) o.headers = e.headers;
  if (e.source) o.source = e.source;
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
  var mBase = trimSlash(getSetting('monochrome_url', 'https://apiv2.monochrome.st/default'));
  if (getBool('enable_monochrome', true) && (!isDirectMonochromeHost(mBase) || String(getSetting('monochrome_token', '') || '').trim()) && !isOnCooldown('mono')) a.push('Lossless FLAC');
  if (getBool('enable_jiosaavn', true)) a.push('Very High 320k AAC');
  if (getBool('enable_ytm', false)) a.push('YT Music');
  return { live: a.length > 0, detail: a.join(' · ') };
});
if (typeof myspoti.on === 'function') myspoti.on('setting', function (ev) { if (ev && ev.key === 'reset_cache') clearAllState(); });
