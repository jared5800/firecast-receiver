/* Firecast TV player (Cast Web Receiver). Plays media like Google's default player, but draws
 * subtitles itself so they can have a crisp outline, letter/line spacing and bundled fonts.
 * Style and sync changes arrive live over a custom message channel — no reload needed. */
(function () {
  "use strict";
  const NS = "urn:x-cast:com.jared.firecast";
  const context = cast.framework.CastReceiverContext.getInstance();
  const pm = context.getPlayerManager();
  // Use our own <video> so none of Google's player UI is drawn; Firecast draws the overlay itself.
  const videoEl = document.getElementById("video");
  if (videoEl) pm.setMediaElement(videoEl);
  const MT = cast.framework.messages.MessageType;

  const state = {
    tracks: [],        // text tracks from the LOAD request (ours are served by the phone's relay)
    activeId: null,
    ours: false,       // true when the active track is one we draw ourselves
    cues: [],
    style: Object.assign({}, FcSubs.DEFAULT_STYLE),
    offsetMs: 0,
    nativeStyle: null, // TextTrackStyle the phone sent, used for subtitle tracks that come inside the stream
    loadSeq: 0,
  };

  function log(level, msg) {
    try { context.sendCustomMessage(NS, undefined, { type: "log", level, msg: String(msg).slice(0, 1000) }); } catch (e) { /* no sender yet */ }
  }

  const isOurs = url => /:47811\/s\//.test(url || "");

  // Native rendering (Cast's own subtitle drawing) is made invisible while we draw our own.
  function hiddenStyle() {
    const s = new cast.framework.messages.TextTrackStyle();
    s.foregroundColor = "#00000000"; s.backgroundColor = "#00000000"; s.edgeColor = "#00000000";
    s.edgeType = cast.framework.messages.TextTrackEdgeType.NONE;
    s.windowType = cast.framework.messages.TextTrackWindowType.NONE;
    s.windowColor = "#00000000";
    return s;
  }
  function applyNativeStyle() {
    try {
      const ttm = pm.getTextTracksManager();
      if (state.ours) ttm.setTextTrackStyle(hiddenStyle());
      else if (state.nativeStyle) ttm.setTextTrackStyle(state.nativeStyle);
    } catch (e) { /* no media yet */ }
  }

  async function selectTrack() {
    const t = state.tracks.find(x => x.trackId === state.activeId);
    state.ours = !!(t && isOurs(t.trackContentId));
    state.cues = [];
    applyNativeStyle();
    render(true);
    if (!state.ours) { if (t) log("I", "subtitle track " + t.trackId + " comes from the stream; Cast draws it"); return; }
    const seq = ++state.loadSeq;
    try {
      // Ask the relay for the raw cues; timing offset and position are applied here, live.
      const url = t.trackContentId.replace(/([?&])o=-?\d+/, "$1o=0").replace(/([?&])r=\d+/, "$1r=0");
      const res = await fetch(url);
      const text = await res.text();
      if (seq !== state.loadSeq) return;
      state.cues = FcSubs.parseVtt(text);
      log("I", "drawing subtitle track " + t.trackId + " (" + state.cues.length + " cues) with the Firecast renderer");
    } catch (e) {
      log("E", "couldn't load subtitles for track " + t.trackId + ": " + e.message);
    }
    render(true);
  }

  // ---------- drawing ----------
  const host = document.getElementById("subs");
  let lastKey = "";
  function render(force) {
    if (!state.ours || !state.cues.length) { if (lastKey !== "") { host.innerHTML = ""; lastKey = ""; } return; }
    const t = pm.getCurrentTimeSec() * 1000 - state.offsetMs;
    const cues = FcSubs.activeCues(state.cues, t);
    const key = cues.map(c => c.start + ":" + c.end).join("|");
    if (!force && key === lastKey) return;
    lastKey = key;
    const c = FcSubs.css(state.style, window.innerHeight);
    host.style.bottom = c.bottomPct + "%";
    if (!cues.length) { host.innerHTML = ""; return; }
    const box = document.createElement("div");
    box.className = "box";
    Object.assign(box.style, c.box);
    for (const cue of cues) {
      for (const line of cue.text.split("\n")) {
        const row = document.createElement("div");
        const span = document.createElement("span");
        span.className = "line";
        span.innerHTML = FcSubs.cueHtml(line);
        Object.assign(span.style, c.text, c.line);
        row.appendChild(span);
        box.appendChild(row);
      }
    }
    host.innerHTML = "";
    host.appendChild(box);
  }
  setInterval(() => render(false), 80);
  window.addEventListener("resize", () => render(true));

  // ---------- Cast hooks ----------
  pm.setMessageInterceptor(MT.LOAD, req => {
    const fc = req.customData && req.customData.firecast;
    if (fc) {
      if (fc.style) state.style = Object.assign({}, FcSubs.DEFAULT_STYLE, fc.style);
      state.offsetMs = fc.offsetMs || 0;
    }
    state.nativeStyle = (req.media && req.media.textTrackStyle) || null;
    state.tracks = ((req.media && req.media.tracks) || []).filter(t => t.type === "TEXT");
    const ids = req.activeTrackIds || [];
    state.activeId = ids.find(id => state.tracks.some(t => t.trackId === id));
    if (state.activeId === undefined) state.activeId = null;
    log("I", "load: " + (req.media && req.media.contentType) + ", " + state.tracks.length + " subtitle tracks, active " + state.activeId);
    selectTrack();
    return req;
  });

  pm.setMessageInterceptor(MT.EDIT_TRACKS_INFO, req => {
    if (Array.isArray(req.activeTrackIds)) {
      const all = (pm.getMediaInformation() && pm.getMediaInformation().tracks) || state.tracks;
      const textIds = all.filter(t => t.type === "TEXT").map(t => t.trackId);
      const id = req.activeTrackIds.find(x => textIds.includes(x));
      state.activeId = id === undefined ? null : id;
      // Embedded stream tracks (not in our LOAD list) are drawn by Cast with the phone's style.
      if (!state.tracks.some(t => t.trackId === state.activeId)) state.tracks = state.tracks.concat(all.filter(t => t.trackId === state.activeId));
      selectTrack();
    }
    if (req.textTrackStyle) { if (state.ours) req.textTrackStyle = hiddenStyle(); else state.nativeStyle = req.textTrackStyle; }
    return req;
  });

  pm.addEventListener(cast.framework.events.EventType.PLAYER_LOAD_COMPLETE, () => { applyNativeStyle(); render(true); });

  // ---- Playback overlay (seek bar etc.) ----
  const $ = id => document.getElementById(id);
  const PLAY = "M8 5v14l11-7z", PAUSE = "M6 5h4v14H6zM14 5h4v14h-4z";
  let osdTimer = null, paused = false, seeking = false, buffering = false;
  const fmt = t => {
    if (!isFinite(t) || t < 0) t = 0;
    const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = Math.floor(t % 60);
    return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(s).padStart(2, "0");
  };
  function updateOsd() {
    const v = videoEl, dur = (pm.getDurationSec && pm.getDurationSec()) || (v && v.duration) || 0;
    const cur = (pm.getCurrentTimeSec && pm.getCurrentTimeSec()) || (v && v.currentTime) || 0;
    const pct = dur > 0 ? Math.min(100, cur / dur * 100) : 0;
    $("osdFill").style.width = pct + "%"; $("osdThumb").style.left = pct + "%";
    let bufEnd = 0;
    if (v && v.buffered) for (let i = 0; i < v.buffered.length; i++) if (v.buffered.start(i) <= cur + 1) bufEnd = Math.max(bufEnd, v.buffered.end(i));
    $("osdBuf").style.width = (dur > 0 ? Math.min(100, bufEnd / dur * 100) : 0) + "%";
    $("osdCur").textContent = fmt(cur); $("osdDur").textContent = fmt(dur);
    const mi = pm.getMediaInformation && pm.getMediaInformation();
    $("osdTitle").textContent = (mi && mi.metadata && mi.metadata.title) || "";
    $("stateIcon").setAttribute("d", paused ? PAUSE : PLAY);
  }
  function showOsd(ms) {
    updateOsd();
    document.body.classList.add("osd");
    clearTimeout(osdTimer);
    if (!paused && !seeking && !buffering) osdTimer = setTimeout(() => document.body.classList.remove("osd"), ms || 4000);
  }
  setInterval(() => { if (document.body.classList.contains("osd")) updateOsd(); }, 250);
  const E = cast.framework.events.EventType;
  pm.addEventListener(E.PAUSE, () => { paused = true; showOsd(); });
  pm.addEventListener(E.PLAYING, () => { paused = false; seeking = false; showOsd(3000); });
  pm.addEventListener(E.SEEKING, () => { seeking = true; showOsd(); });
  pm.addEventListener(E.SEEKED, () => { seeking = false; showOsd(3000); });
  pm.addEventListener(E.BUFFERING, e => { buffering = !!e.isBuffering; document.body.classList.toggle("buffering", buffering); if (buffering) showOsd(); else showOsd(2500); });
  pm.addEventListener(E.MEDIA_FINISHED, () => { document.body.classList.remove("osd", "buffering"); });

  // Start screen: shown when nothing is playing, fades out once the video actually plays.
  const brand = document.getElementById("brand");
  const brandStatus = brand && brand.querySelector(".status");
  function setBrand(show, text, loading) {
    if (!brand) return;
    brand.classList.toggle("hidden", !show);
    if (text && brandStatus) { brandStatus.textContent = text; brandStatus.classList.toggle("dots", !!loading); }
  }
  pm.addEventListener(cast.framework.events.EventType.REQUEST_LOAD, () => setBrand(true, "Loading", true));
  pm.addEventListener(cast.framework.events.EventType.PLAYING, () => setBrand(false));
  pm.addEventListener(cast.framework.events.EventType.MEDIA_FINISHED, () => setBrand(true, "Ready to cast"));
  pm.addEventListener(cast.framework.events.EventType.MEDIA_STATUS, e => {
    const st = e.mediaStatus && e.mediaStatus.playerState;
    if (st === "IDLE" && !(pm.getMediaInformation && pm.getMediaInformation())) setBrand(true, "Ready to cast");
  });
  pm.addEventListener(cast.framework.events.EventType.ERROR, e => {
    log("E", "player error " + (e.detailedErrorCode || "") + " " + (e.reason || "") + " " + (e.error ? JSON.stringify(e.error).slice(0, 300) : ""));
  });
  pm.addEventListener(cast.framework.events.EventType.BITRATE_CHANGED, e => log("I", "bitrate now " + Math.round((e.totalBitrate || 0) / 1000) + " kbps"));

  context.addCustomMessageListener(NS, ev => {
    const d = ev.data || {};
    if (d.type === "style" && d.style) { state.style = Object.assign({}, FcSubs.DEFAULT_STYLE, d.style); render(true); }
    else if (d.type === "offset") { state.offsetMs = +d.ms || 0; render(true); }
    else if (d.type === "ping") log("I", "Firecast TV player v" + document.documentElement.dataset.version + " ready");
  });

  context.start({ customNamespaces: { [NS]: cast.framework.system.MessageType.JSON } });
})();
