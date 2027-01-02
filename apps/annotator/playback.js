const validId = /^[A-Za-z0-9_-]{11}$/;
export function videoId(input) {
  let url;
  try { url = new URL(input); } catch { return null; }
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.searchParams.has("list")) return null;
  let id;
  if (url.hostname === "youtu.be") id = url.pathname.slice(1);
  else if (["youtube.com", "www.youtube.com", "m.youtube.com"].includes(url.hostname)) {
    if (url.pathname === "/watch" && url.searchParams.getAll("v").length === 1) id = url.searchParams.get("v");
    else id = /^\/(?:shorts|embed)\/([^/]+)\/?$/.exec(url.pathname)?.[1];
  }
  return id && validId.test(id) ? id : null;
}

export function blankTranscript(id, durationMs) {
  if (!validId.test(id)) throw new Error("Invalid video ID");
  const duration = Number.isSafeInteger(durationMs) && durationMs > 0 ? ' duration-ms="' + durationMs + '"' : "";
  return `<transcript version="0.2" id="take-${id}">
  <source id="video-${id}" uri="https://www.youtube.com/watch?v=${id}" edition="youtube:${id}"${duration}/>
</transcript>`;
}

function duration(seconds) {
  return Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * 1000) : null;
}

export function localSource(media, file, update, fail) {
  const url = URL.createObjectURL(file);
  const controller = new AbortController();
  const source = {
    get seeking() { return media.seeking; },
    get ready() { return media.readyState >= 1; },
    get state() { return media.ended ? "ended" : media.paused ? "paused" : media.readyState < 3 ? "buffering" : "playing"; },
    get durationMs() { return duration(media.duration); },
    get currentTimeMs() { return Math.round(media.currentTime * 1000); },
    play: () => media.play(),
    pause: () => media.pause(),
    seek(ms) { media.currentTime = ms / 1000; },
    dispose() {
      controller.abort();
      media.pause();
      media.removeAttribute("src");
      media.load();
      URL.revokeObjectURL(url);
    }
  };
  for (const event of ["loadedmetadata", "timeupdate", "seeked", "durationchange"]) {
    media.addEventListener(event, () => update(source), { signal: controller.signal });
  }
  media.addEventListener("error", () => fail("Browser could not decode this media file."), { signal: controller.signal });
  media.src = url;
  return source;
}

let sdk;
function loadApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  return sdk ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const timeout = setTimeout(failed, 15000);
    function cleanup() {
      clearTimeout(timeout);
      script.onerror = null;
      delete window.onYouTubeIframeAPIReady;
    }
    function failed() {
      cleanup();
      script.remove();
      sdk = null;
      reject(new Error("YouTube API unavailable. Check network and content blockers, then retry."));
    }
    window.onYouTubeIframeAPIReady = () => {
      if (!window.YT?.Player) return failed();
      cleanup();
      resolve(window.YT);
    };
    script.onerror = failed;
    script.src = "https://www.youtube.com/iframe_api";
    document.head.append(script);
  });
}

const errors = {
  2: "Invalid video. Check the URL.",
  5: "Playback failed. Try another browser.",
  100: "Video removed or private. Choose another video.",
  101: "Embedding disabled. Choose another video.",
  150: "Embedding disabled. Choose another video.",
  153: "Missing player identification. Serve over HTTP(S) and allow the referrer."
};

export function youtubeSource(container, id, update, fail, api = loadApi, timeoutMs = 15000) {
  let player, poll, timeout, pending, disposed = false;
  const source = {
    id, ready: false, state: "loading",
    get seeking() { return Boolean(pending); },
    get durationMs() { return this.ready ? duration(player.getDuration()) : null; },
    get currentTimeMs() { return this.ready ? Math.round(player.getCurrentTime() * 1000) : 0; },
    play() { if (this.ready) player.playVideo(); },
    pause() { if (this.ready) player.pauseVideo(); },
    seek(ms) {
      if (!this.ready) return;
      pending = { ms, until: performance.now() + 1500 };
      player.seekTo(ms / 1000, true);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      this.ready = false;
      clearTimeout(timeout);
      clearInterval(poll);
      player?.destroy();
      container.replaceChildren();
    }
  };
  function stop(message) {
    if (disposed) return;
    source.state = "error";
    source.dispose();
    fail(message);
  }
  function tick() {
    if (!source.ready) return;
    if (pending && performance.now() < pending.until && Math.abs(source.currentTimeMs - pending.ms) > 250) return;
    pending = null;
    update(source);
  }
  api().then(YT => {
    if (disposed) return;
    const mount = document.createElement("div");
    container.replaceChildren(mount);
    timeout = setTimeout(() => stop("Player timed out. Check embedding restrictions and retry."), timeoutMs);
    player = new YT.Player(mount, {
      videoId: id, width: "100%", height: "100%",
      playerVars: { autoplay: 0, controls: 1, playsinline: 1, origin: location.origin },
      events: {
        onReady() {
          if (disposed || source.ready) return;
          clearTimeout(timeout);
          source.ready = true;
          source.state = "ready";
          poll = setInterval(tick, 100);
          tick();
        },
        onStateChange({ data }) {
          if (disposed) return;
          source.state = ({ 0: "ended", 1: "playing", 2: "paused", 3: "buffering", 5: "cued" })[data] || "ready";
          tick();
        },
        onAutoplayBlocked() {
          if (disposed) return;
          source.state = "press Play in the player";
          tick();
        },
        onError({ data }) { stop(errors[data] || "YouTube failed. Retry or choose another video."); }
      }
    });
  }).catch(error => stop(error.message));
  return source;
}
