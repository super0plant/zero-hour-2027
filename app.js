/* ==========================================================================
   ZERO HOUR / 2027 — interaction, sharing UI, poster, countdown
   ========================================================================== */

(function () {
  "use strict";

  const ZH = window.ZeroHour;
  const AudioEngine = window.ZeroHourAudio;
  if (!ZH || !AudioEngine) return;

  const { clamp, PALETTES } = ZH;
  const $ = (selector, root) => (root || document).querySelector(selector);
  const $$ = (selector, root) => Array.prototype.slice.call((root || document).querySelectorAll(selector));

  /* 2027-01-01 00:00:00 Asia/Shanghai (UTC+8) */
  const TARGET_2027 = Date.UTC(2026, 11, 31, 16, 0, 0);
  const query = new URLSearchParams(window.location.search);
  const AUTO_START = query.get("auto") === "1";
  const reducedMotion = !!(
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );

  const els = {
    canvas: $("#sky"),
    body: document.body,
    soundToggle: $("#soundToggle"),
    soundLabel: $("#soundLabel"),
    shareOpen: $("#shareOpen"),
    ignite: $("#ignite"),
    igniteLabel: $("#igniteLabel"),
    igniteSub: $("#igniteSub"),
    igniteHint: $("#igniteHint"),
    countdown: $("#countdown"),
    countdownLabel: $("#countdownLabel"),
    liveStatus: $("#liveStatus"),
    windTelemetry: $("#windTelemetry"),
    embersTelemetry: $("#embersTelemetry"),
    fpsTelemetry: $("#fpsTelemetry"),
    arrivalMeta: $("#arrivalMeta"),
    reticle: $("#reticle"),
    reticleLabel: $("#reticleLabel"),
    deckOpen: $("#deckOpen"),
    deckDialog: $("#deckDialog"),
    deckFps: $("#deckFps"),
    deckParticles: $("#deckParticles"),
    deckShells: $("#deckShells"),
    gravity: $("#gravity"),
    gravityOut: $("#gravityOut"),
    wind: $("#wind"),
    windOut: $("#windOut"),
    timescale: $("#timescale"),
    timescaleOut: $("#timescaleOut"),
    load: $("#load"),
    loadOut: $("#loadOut"),
    glow: $("#glow"),
    glowOut: $("#glowOut"),
    replayBtn: $("#replayBtn"),
    clearBtn: $("#clearBtn"),
    shareDialog: $("#shareDialog"),
    shareThumb: $("#shareThumb"),
    shareThumbFallback: $("#shareThumbFallback"),
    posterPreview: $("#posterPreview"),
    posterEmpty: $("#posterEmpty"),
    posterGenerate: $("#posterGenerate"),
    posterDownload: $("#posterDownload"),
    posterHint: $("#posterHint"),
    copyLink: $("#copyLink"),
    copyCaption: $("#copyCaption"),
    toast: $("#toast"),
    themeMeta: $('meta[name="theme-color"]')
  };

  const audio = new AudioEngine();
  let renderer;
  let engine;
  let showState = "idle";
  let currentPhase = "idle";
  let soundPref = null; // null = not chosen yet, true = on, false = muted
  let charge = null;
  let toastTimer = 0;
  let lastFrame = 0;
  let fps = 60;
  let lastUi = 0;
  let lastQualityCheck = 0;
  let autoCrossed = Date.now() >= TARGET_2027;
  let heroFrame = null;
  let heroPoint = { u: 0.5, v: 0.43 };
  let posterUrl = null;
  let posterDirty = true;
  let posterGenerating = false;

  /* ------------------------------------------------------------------------
     Boot
     ------------------------------------------------------------------------ */

  function boot() {
    try {
      renderer = new ZH.WebGLRenderer(els.canvas);
    } catch (err) {
      console.warn("[ZERO HOUR] WebGL2 unavailable, using Canvas2D fallback.", err);
      try {
        renderer = new ZH.CanvasRenderer(els.canvas);
      } catch (err2) {
        console.error("[ZERO HOUR] No canvas renderer available.", err2);
        showFatal();
        return;
      }
    }

    engine = new ZH.FireworkEngine(renderer, {
      audio,
      reducedMotion,
      onPhase: handlePhase,
      onCapture: captureHeroFrame,
      onDone: handleDone
    });

    applyPalette("signal");
    readDeck();
    resize();
    bindEvents();

    /* The glyph sampler needs Bebas Neue. Fonts are local; re-sample once ready. */
    if (document.fonts && document.fonts.ready) {
      Promise.race([
        Promise.all([
          document.fonts.load('400 390px "Bebas Neue"'),
          document.fonts.load('900 64px "Noto Serif SC"')
        ]),
        new Promise((resolve) => setTimeout(resolve, 1800))
      ])
        .then(() => document.fonts.ready)
        .then(() => {
          engine.glyphShape = ZH.sampleGlyphShape("2027");
        })
        .catch(() => {});
    }

    updateSoundUI();
    updateCountdown(Date.now());
    updateTelemetry(true);
    lastFrame = performance.now();
    requestAnimationFrame(frame);

    if (AUTO_START) {
      window.setTimeout(() => {
        startShow(engine.layout.centerX, 1);
      }, 700);
    }

    /* Small, explicit debug surface for local QA; harmless in production. */
    window.__ZERO_HOUR__ = {
      engine,
      audio,
      startShow,
      launchSolo: (chargeValue, x) => {
        engine.launchSolo(chargeValue == null ? 0.75 : chargeValue, x == null ? engine.layout.centerX : x);
      },
      setPalette: applyPalette,
      openDeck,
      openShare,
      generatePoster,
      clear: clearSkyAndUI,
      getState: () => ({
        showState,
        phase: currentPhase,
        renderer: renderer.kind,
        particles: engine.particles.length,
        rockets: engine.rockets.length,
        shots: engine.shotCount,
        fps,
        sound: audio.enabled,
        heroFrame: !!heroFrame,
        posterReady: !!posterUrl
      })
    };
  }

  function showFatal() {
    const box = document.createElement("div");
    box.className = "noscript";
    box.innerHTML =
      "<p>ZERO HOUR / 2027</p><h1>把最后一秒，打成第一束光。</h1><p>当前浏览器无法启动 Canvas 渲染。请换用新版 Chrome、Safari 或 Edge 再打开。</p>";
    document.body.appendChild(box);
  }

  /* ------------------------------------------------------------------------
     Resize & render loop
     ------------------------------------------------------------------------ */

  function resize() {
    const w = Math.max(320, window.innerWidth);
    const h = Math.max(320, window.innerHeight);
    const rawDpr = window.devicePixelRatio || 1;
    const pixelBudget = 3000000;
    let dpr = Math.min(rawDpr, 2, Math.sqrt(pixelBudget / (w * h)));
    dpr = Math.max(0.8, dpr);
    if (engine) engine.resize(w, h, dpr);
  }

  function frame(ts) {
    requestAnimationFrame(frame);
    let rawDt = (ts - lastFrame) / 1000;
    lastFrame = ts;
    if (rawDt <= 0) rawDt = 0.016;
    if (rawDt < 0.25) {
      const instantFps = 1 / Math.max(rawDt, 0.004);
      fps += (instantFps - fps) * 0.06;
    }
    const dt = clamp(rawDt, 0.001, 0.05);

    if (charge) updateChargeUI(performance.now());
    engine.tick(dt, ts / 1000);

    if (ts - lastUi > 180) {
      updateTelemetry(false);
      updateDeckLive();
      lastUi = ts;
    }

    if (ts - lastQualityCheck > 2600) {
      lastQualityCheck = ts;
      if (fps < 40 && engine.autoLoad > 0.58) {
        engine.setAutoLoad(engine.autoLoad - 0.12);
      } else if (fps > 55 && engine.autoLoad < 1) {
        engine.setAutoLoad(Math.min(1, engine.autoLoad + 0.03));
      }
    }
  }

  /* ------------------------------------------------------------------------
     Show state / phases
     ------------------------------------------------------------------------ */

  function handlePhase(phase, label) {
    currentPhase = phase;
    els.body.dataset.phase = phase;
    if (label) els.liveStatus.textContent = label;
    if (phase === "writing" || phase === "lock") haptic(phase === "lock" ? [12, 26, 16] : 10);
  }

  function handleDone() {
    setShowState("done");
    currentPhase = "done";
    els.body.dataset.phase = "done";
    els.liveStatus.textContent = "COMPLETE / 2027 已抵达";
    els.arrivalMeta.innerHTML =
      "LAUNCH SEQUENCE 001 <i>/</i> " +
      engine.shotCount +
      " SHELLS <i>/</i> " +
      engine.activeCount() +
      " EMBERS";
    haptic([14, 28, 14, 28, 24]);
  }

  function setShowState(state) {
    showState = state;
    els.body.dataset.show = state;
    updateIgniteCopy();
    if (state === "idle") {
      els.liveStatus.textContent = "STANDBY / 待命";
      currentPhase = "idle";
      els.body.dataset.phase = "idle";
    }
  }

  function updateIgniteCopy() {
    if (showState === "idle") {
      els.igniteLabel.textContent = "点火";
      els.igniteSub.textContent = "IGNITE";
    } else if (showState === "playing") {
      els.igniteLabel.textContent = "加放";
      els.igniteSub.textContent = "ONE MORE";
    } else {
      els.igniteLabel.textContent = "再放";
      els.igniteSub.textContent = "FIRE AGAIN";
    }
  }

  function startShow(firstX, triggerCharge) {
    cancelCharge();
    heroFrame = null;
    posterDirty = true;
    posterGenerating = false;
    hidePosterPreview();
    currentPhase = "signal";
    els.body.dataset.phase = "signal";
    setShowState("playing");
    engine.beginShow(firstX == null ? engine.layout.centerX : firstX);
    haptic(16);
  }

  function clearSkyAndUI() {
    cancelCharge();
    engine.clearSky();
    setShowState("idle");
    updateIgniteCopy();
    updateTelemetry(true);
  }

  /* ------------------------------------------------------------------------
     Sound
     ------------------------------------------------------------------------ */

  function updateSoundUI() {
    const on = audio.enabled;
    els.soundToggle.setAttribute("aria-pressed", on ? "true" : "false");
    els.soundToggle.setAttribute("aria-label", on ? "关闭声音" : "开启声音");
    els.soundLabel.textContent = on ? "ON" : "OFF";
  }

  async function toggleSound() {
    if (audio.enabled) {
      audio.disable();
      soundPref = false;
      updateSoundUI();
      return;
    }
    const ok = await audio.enable();
    soundPref = ok ? true : false;
    updateSoundUI();
    if (ok) {
      audio.blip(true);
      haptic(8);
    } else {
      showToast("当前浏览器未能启用声音");
    }
  }

  function maybeEnableSoundFromGesture() {
    if (soundPref === false) return;
    if (soundPref === null) soundPref = true;
    audio.enable().then((ok) => {
      if (!ok) {
        soundPref = soundPref === true ? null : soundPref;
      }
      updateSoundUI();
    });
  }

  function haptic(pattern) {
    if (!navigator.vibrate) return;
    try {
      navigator.vibrate(pattern);
    } catch (err) {
      /* haptics are a garnish, never a requirement */
    }
  }

  /* ------------------------------------------------------------------------
     Charge / ignite interaction
     ------------------------------------------------------------------------ */

  function worldXFromClient(clientX) {
    const nx = clientX / Math.max(1, window.innerWidth);
    return clamp((nx * 2 - 1) * engine.aspect, -engine.aspect * 0.85, engine.aspect * 0.85);
  }

  function beginCharge(e, source) {
    if (charge) return;
    if (els.deckDialog.open || els.shareDialog.open) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;

    let worldX = engine.layout.centerX;
    let clientX = window.innerWidth / 2;
    let clientY = window.innerHeight * 0.45;
    if (source === "canvas") {
      worldX = worldXFromClient(e.clientX);
      clientX = e.clientX;
      clientY = e.clientY;
    }

    charge = {
      id: e.pointerId,
      source,
      startTime: performance.now(),
      worldX,
      lastX: clientX,
      lastY: clientY,
      value: 0.36
    };

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch (err) {
      /* pointer capture is nice to have, not required */
    }

    els.ignite.classList.add("is-charging");
    els.ignite.style.setProperty("--charge", "0.36");
    if (source === "canvas") {
      els.reticle.style.transform =
        "translate3d(" + clientX.toFixed(1) + "px," + clientY.toFixed(1) + "px,0)";
      els.reticle.classList.add("is-visible");
    }
    if (e.cancelable) e.preventDefault();
    updateChargeUI(performance.now());
  }

  function updateChargeUI(now) {
    if (!charge) return;
    const held = Math.max(0, (now - charge.startTime) / 1000);
    const value = clamp(0.36 + held * 0.95, 0.36, 1);
    charge.value = value;
    els.ignite.style.setProperty("--charge", value.toFixed(3));
    els.igniteSub.textContent = Math.round(value * 100) + "%";
    if (charge.source === "canvas") {
      els.reticle.style.setProperty("--charge", value.toFixed(3));
      const sign = charge.worldX >= 0 ? "+" : "−";
      els.reticleLabel.textContent =
        "TGT " +
        sign +
        Math.abs(charge.worldX).toFixed(2) +
        " / CHG " +
        String(Math.round(value * 100)).padStart(2, "0") +
        "%";
    }
  }

  function cancelCharge() {
    if (!charge) return;
    charge = null;
    els.ignite.classList.remove("is-charging");
    els.ignite.style.setProperty("--charge", "0");
    els.reticle.classList.remove("is-visible");
    els.igniteSub.textContent =
      showState === "idle" ? "IGNITE" : showState === "playing" ? "ONE MORE" : "FIRE AGAIN";
  }

  function finishCharge(cancelled) {
    if (!charge) return;
    const c = charge;
    charge = null;
    els.ignite.classList.remove("is-charging");
    els.ignite.style.setProperty("--charge", "0");
    els.reticle.classList.remove("is-visible");
    els.igniteSub.textContent =
      showState === "idle" ? "IGNITE" : showState === "playing" ? "ONE MORE" : "FIRE AGAIN";
    if (cancelled) return;

    const value = clamp(c.value, 0.36, 1);
    if (showState === "idle") {
      maybeEnableSoundFromGesture();
      startShow(c.worldX, value);
    } else {
      maybeEnableSoundFromGesture();
      engine.launchSolo(value, c.worldX);
      haptic(value > 0.75 ? [12, 26, 14] : 12);
    }
  }

  function bindPointerEvents() {
    els.canvas.addEventListener("pointerdown", (e) => beginCharge(e, "canvas"));
    els.ignite.addEventListener("pointerdown", (e) => beginCharge(e, "button"));

    window.addEventListener(
      "pointermove",
      (e) => {
        if (!charge || e.pointerId !== charge.id || charge.source !== "canvas") return;
        charge.worldX = worldXFromClient(e.clientX);
        charge.lastX = e.clientX;
        charge.lastY = e.clientY;
        els.reticle.style.transform =
          "translate3d(" + e.clientX.toFixed(1) + "px," + e.clientY.toFixed(1) + "px,0)";
        updateChargeUI(performance.now());
      },
      { passive: true }
    );

    const release = (e) => {
      if (!charge || e.pointerId !== charge.id) return;
      finishCharge(false);
    };
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", (e) => {
      if (!charge || e.pointerId !== charge.id) return;
      finishCharge(true);
    });
    window.addEventListener("blur", cancelCharge);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) cancelCharge();
      lastFrame = performance.now();
    });
    els.canvas.addEventListener("contextmenu", (e) => e.preventDefault());

    /* Keyboard activation generates a click with detail === 0. */
    els.ignite.addEventListener("click", (e) => {
      if (e.detail !== 0 || charge) return;
      maybeEnableSoundFromGesture();
      if (showState === "idle") {
        startShow(engine.layout.centerX, 0.72);
      } else {
        engine.launchSolo(0.78, engine.layout.centerX);
        haptic(14);
      }
    });
  }

  /* ------------------------------------------------------------------------
     Telemetry + countdown
     ------------------------------------------------------------------------ */

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function updateCountdown(now) {
    const diff = TARGET_2027 - now;
    const abs = Math.abs(diff);
    const days = Math.floor(abs / 86400000);
    const hours = Math.floor((abs % 86400000) / 3600000);
    const minutes = Math.floor((abs % 3600000) / 60000);
    const seconds = Math.floor((abs % 60000) / 1000);
    els.countdownLabel.textContent = diff >= 0 ? "T-MINUS" : "T-PLUS";
    els.countdown.textContent =
      String(days).padStart(2, "0") +
      "D " +
      pad2(hours) +
      ":" +
      pad2(minutes) +
      ":" +
      pad2(seconds);

    if (diff <= 0 && !autoCrossed) {
      autoCrossed = true;
      if (document.visibilityState === "visible" && showState !== "playing") {
        startShow(engine.layout.centerX, 1);
      }
    }
  }

  function windText(v) {
    return (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(2);
  }

  function updateTelemetry(force) {
    updateCountdown(Date.now());
    if (!engine) return;
    els.windTelemetry.textContent = windText(engine.params.wind);
    const active = engine.activeCount();
    els.embersTelemetry.textContent = String(active).padStart(4, "0");
    els.fpsTelemetry.textContent = String(Math.max(1, Math.round(fps)));
    if (force) lastUi = 0;
  }

  function updateDeckLive() {
    if (!els.deckDialog.open || !engine) return;
    els.deckFps.textContent = String(Math.max(1, Math.round(fps)));
    els.deckParticles.textContent = engine.activeCount().toLocaleString("en-US");
    els.deckShells.textContent = String(engine.shotCount);
  }

  /* ------------------------------------------------------------------------
     Deck controls
     ------------------------------------------------------------------------ */

  const DECK = [
    ["gravity", "gravityOut", (v) => v.toFixed(2)],
    ["wind", "windOut", (v) => windText(v)],
    ["timescale", "timescaleOut", (v) => v.toFixed(2) + "×"],
    ["load", "loadOut", (v) => Math.round(v * 100) + "%"],
    ["glow", "glowOut", (v) => v.toFixed(2) + "×"]
  ];

  function readDeck() {
    if (!engine) return;
    engine.params.gravity = parseFloat(els.gravity.value);
    engine.params.wind = parseFloat(els.wind.value);
    engine.params.timeScale = parseFloat(els.timescale.value);
    engine.params.load = parseFloat(els.load.value);
    engine.params.glow = parseFloat(els.glow.value);
    for (const [key, outId, fmt] of DECK) {
      els[outId].textContent = fmt(parseFloat(els[key].value));
    }
    els.windTelemetry.textContent = windText(engine.params.wind);
  }

  function bindDeck() {
    for (const [key] of DECK) {
      els[key].addEventListener("input", readDeck);
    }
    $$(".swatch").forEach((button) => {
      button.addEventListener("click", () => applyPalette(button.dataset.palette));
    });

    els.replayBtn.addEventListener("click", () => {
      closeDialog(els.deckDialog);
      maybeEnableSoundFromGesture();
      startShow(engine.layout.centerX, 1);
    });
    els.clearBtn.addEventListener("click", () => {
      closeDialog(els.deckDialog);
      clearSkyAndUI();
      showToast("天空已清空 / SKY CLEARED");
    });
  }

  function applyPalette(key) {
    const pal = PALETTES[key];
    if (!pal) return;
    if (engine) engine.setPalette(key);
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty("--accent", pal.css.accent);
    rootStyle.setProperty("--accent-rgb", pal.css.rgb);
    rootStyle.setProperty("--accent-soft", pal.css.soft);
    if (els.themeMeta) els.themeMeta.setAttribute("content", "#050505");
    els.body.dataset.palette = key;
    $$(".swatch").forEach((button) => {
      const on = button.dataset.palette === key;
      button.classList.toggle("is-active", on);
      button.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }

  /* ------------------------------------------------------------------------
     Dialogs
     ------------------------------------------------------------------------ */

  function openDialog(dialog) {
    if (dialog.open) return;
    try {
      dialog.showModal();
    } catch (err) {
      dialog.setAttribute("open", "");
    }
  }

  function closeDialog(dialog) {
    if (!dialog.open) return;
    try {
      dialog.close();
    } catch (err) {
      dialog.removeAttribute("open");
    }
  }

  function openDeck() {
    cancelCharge();
    openDialog(els.deckDialog);
    updateDeckLive();
  }

  function openShare() {
    cancelCharge();
    refreshShareUI();
    openDialog(els.shareDialog);
    if (heroFrame && posterDirty && !posterGenerating) generatePoster();
  }

  function bindDialogs() {
    els.deckOpen.addEventListener("click", openDeck);
    els.shareOpen.addEventListener("click", openShare);

    [els.deckDialog, els.shareDialog].forEach((dialog) => {
      $$("[data-close]", dialog).forEach((button) => {
        button.addEventListener("click", () => closeDialog(dialog));
      });
      dialog.addEventListener("click", (e) => {
        if (e.target === dialog) closeDialog(dialog);
      });
      dialog.addEventListener("cancel", () => {
        /* native Esc closes the dialog; nothing else to clean up */
      });
    });
  }

  /* ------------------------------------------------------------------------
     Sharing / poster
     ------------------------------------------------------------------------ */

  function shareUrl() {
    try {
      const u = new URL(window.location.href);
      u.searchParams.delete("auto");
      u.searchParams.delete("debug");
      return u.href;
    } catch (err) {
      return window.location.href;
    }
  }

  function shareCaption() {
    return "2027，第一束光已升空。\n零点发射场：点一下夜空，自己放一发。\n" + shareUrl();
  }

  function captureHeroFrame() {
    if (!engine) return;
    try {
      heroFrame = renderer.capture();
      heroPoint = {
        u: clamp(0.5 + engine.layout.centerX / (2 * engine.aspect), 0, 1),
        v: clamp(0.5 - engine.layout.centerY / 2, 0, 1)
      };
      posterDirty = true;
      if (els.shareDialog.open) {
        refreshShareUI();
        if (!posterGenerating) generatePoster();
      }
    } catch (err) {
      console.warn("[ZERO HOUR] could not capture hero frame", err);
    }
  }

  function hidePosterPreview() {
    els.posterPreview.hidden = true;
    els.posterEmpty.hidden = false;
    els.posterDownload.hidden = true;
  }

  function refreshShareUI() {
    const hasFrame = !!heroFrame;
    if (hasFrame) {
      els.shareThumb.src = heroFrame;
      els.shareThumb.hidden = false;
      els.shareThumbFallback.hidden = true;
    } else {
      els.shareThumb.hidden = true;
      els.shareThumbFallback.hidden = false;
    }

    const posterReady = hasFrame && !posterDirty && !!posterUrl;
    if (posterReady) {
      els.posterPreview.src = posterUrl;
      els.posterPreview.hidden = false;
      els.posterEmpty.hidden = true;
      els.posterDownload.href = posterUrl;
      els.posterDownload.hidden = false;
      els.posterGenerate.hidden = true;
      els.posterHint.textContent =
        "海报已生成。微信内请长按海报保存；也可以点“保存海报”下载。";
    } else {
      els.posterPreview.hidden = true;
      els.posterEmpty.hidden = false;
      els.posterDownload.hidden = true;
      els.posterGenerate.hidden = false;
      els.posterGenerate.disabled = !hasFrame || posterGenerating;
      els.posterGenerate.textContent = posterGenerating ? "正在生成…" : "生成发射海报";
      els.posterHint.textContent = hasFrame
        ? "把刚才那帧粒子写成 2027 的瞬间，做成一张可保存的海报。"
        : "完成一次点火后，这里会生成你的发射海报。微信内请长按海报保存。";
    }
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("image load failed"));
      img.src = src;
    });
  }

  function drawPosterNoise(ctx, w, h) {
    /* Tiny deterministic-ish grain so the JPEG doesn't look like flat vector art. */
    let seed = 20270101;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    ctx.save();
    for (let i = 0; i < 5200; i++) {
      const x = rnd() * w;
      const y = rnd() * h;
      const a = 0.012 + rnd() * 0.04;
      const light = rnd() > 0.5;
      ctx.fillStyle = light ? "rgba(255,245,225," + a + ")" : "rgba(0,0,0," + (a * 2.2) + ")";
      const s = rnd() > 0.8 ? 2 : 1;
      ctx.fillRect(x, y, s, s);
    }
    ctx.restore();
  }

  async function buildPosterBlob(frameData) {
    if (document.fonts && document.fonts.ready) {
      try {
        await document.fonts.ready;
      } catch (err) {
        /* noop */
      }
    }
    const img = await loadImage(frameData);
    const W = 1080;
    const H = 1440;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    const pal = engine.palette();
    const accent = pal.css.accent;
    const ink = "#f4efe4";
    const muted = "rgba(244,239,228,0.64)";
    const dim = "rgba(244,239,228,0.4)";
    const line = "rgba(244,239,228,0.2)";
    const mono = '"IBM Plex Mono", "Courier New", monospace';
    const serif = '"Noto Serif SC", "Songti SC", "STSong", serif';
    const sans = '"PingFang SC", "Microsoft YaHei", sans-serif';

    ctx.fillStyle = "#060606";
    ctx.fillRect(0, 0, W, H);

    /* Frame: cover-fit the live capture, anchored on the 2027 ember glyph. */
    const sw = img.naturalWidth || img.width;
    const sh = img.naturalHeight || img.height;
    const scale = Math.max(W / sw, H / sh);
    const dw = sw * scale;
    const dh = sh * scale;
    let dx = 540 - heroPoint.u * dw;
    let dy = 640 - heroPoint.v * dh;
    dx = clamp(dx, W - dw, 0);
    dy = clamp(dy, H - dh, 0);
    ctx.drawImage(img, dx, dy, dw, dh);

    /* Cinematic grade: darker edges, readable type bed at the bottom. */
    const topShade = ctx.createLinearGradient(0, 0, 0, 220);
    topShade.addColorStop(0, "rgba(5,5,5,0.72)");
    topShade.addColorStop(1, "rgba(5,5,5,0)");
    ctx.fillStyle = topShade;
    ctx.fillRect(0, 0, W, 220);

    const bottomShade = ctx.createLinearGradient(0, 760, 0, H);
    bottomShade.addColorStop(0, "rgba(5,5,5,0)");
    bottomShade.addColorStop(0.48, "rgba(5,5,5,0.72)");
    bottomShade.addColorStop(0.7, "rgba(5,5,5,0.9)");
    bottomShade.addColorStop(1, "rgba(5,5,5,0.985)");
    ctx.fillStyle = bottomShade;
    ctx.fillRect(0, 760, W, H - 760);

    const vignette = ctx.createRadialGradient(W / 2, H * 0.45, 180, W / 2, H * 0.45, 820);
    vignette.addColorStop(0, "rgba(0,0,0,0)");
    vignette.addColorStop(1, "rgba(0,0,0,0.34)");
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, W, H);

    drawPosterNoise(ctx, W, H);

    /* Top masthead */
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(92, 92, 21, 0, Math.PI * 2);
    ctx.moveTo(92, 62);
    ctx.lineTo(92, 122);
    ctx.moveTo(62, 92);
    ctx.lineTo(122, 92);
    ctx.stroke();

    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
    ctx.fillStyle = ink;
    ctx.font = "500 28px " + mono;
    ctx.fillText("ZERO HOUR", 146, 88);
    ctx.fillStyle = muted;
    ctx.font = "400 22px " + mono;
    ctx.fillText("/ 2027", 146, 120);

    ctx.textAlign = "right";
    ctx.fillStyle = ink;
    ctx.font = "500 22px " + mono;
    ctx.fillText("TRANSMISSION 001", 1010, 88);
    ctx.fillStyle = muted;
    ctx.font = "400 20px " + mono;
    ctx.fillText("2027.01.01 / 00:00 CST", 1010, 120);

    ctx.strokeStyle = line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(72, 154);
    ctx.lineTo(1010, 154);
    ctx.stroke();

    /* Lower editorial block */
    ctx.textAlign = "left";
    ctx.fillStyle = accent;
    ctx.fillRect(72, 972, 44, 4);
    ctx.font = "500 23px " + mono;
    ctx.fillText("A NEW YEAR TRANSMISSION / 2027", 132, 981);

    ctx.fillStyle = ink;
    ctx.font = "900 94px " + serif;
    ctx.fillText("把最后一秒", 68, 1116);
    ctx.fillStyle = accent;
    ctx.fillText("打成第一束光", 68, 1232);

    ctx.fillStyle = muted;
    ctx.font = "400 26px " + sans;
    ctx.fillText("第一束光已经升空。接下来的三百六十五天，轮到你发光。", 72, 1296);

    /* Vermilion seal */
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    ctx.strokeRect(884, 1014, 118, 118);
    ctx.fillStyle = accent;
    ctx.textAlign = "center";
    ctx.font = "900 82px " + serif;
    ctx.fillText("柒", 943, 1108);

    /* Footer */
    ctx.strokeStyle = line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(72, 1344);
    ctx.lineTo(1010, 1344);
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = muted;
    ctx.font = "500 20px " + mono;
    ctx.fillText("ZERO HOUR / 2027", 72, 1386);

    ctx.textAlign = "right";
    ctx.fillStyle = dim;
    ctx.font = "400 17px " + mono;
    ctx.fillText("CREATIVE INTERACTION · NOT AN OFFICIAL EVENT", 1010, 1386);

    return new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error("poster blob failed"));
        },
        "image/jpeg",
        0.92
      );
    });
  }

  async function generatePoster() {
    if (!heroFrame || posterGenerating) return;
    posterGenerating = true;
    refreshShareUI();
    try {
      const blob = await buildPosterBlob(heroFrame);
      if (posterUrl) URL.revokeObjectURL(posterUrl);
      posterUrl = URL.createObjectURL(blob);
      posterDirty = false;
      posterGenerating = false;
      refreshShareUI();
    } catch (err) {
      console.error("[ZERO HOUR] poster failed", err);
      posterGenerating = false;
      refreshShareUI();
      els.posterHint.textContent = "海报生成失败，请再试一次。";
    }
  }

  function fallbackCopy(text) {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.left = "-9999px";
    area.style.top = "0";
    document.body.appendChild(area);
    area.select();
    area.setSelectionRange(0, area.value.length);
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch (err) {
      ok = false;
    }
    area.remove();
    return ok;
  }

  async function copyToClipboard(text) {
    let ok = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch (err) {
      ok = false;
    }
    if (!ok) ok = fallbackCopy(text);
    return ok;
  }

  function flashButtonLabel(button, label) {
    if (!button.dataset.label) button.dataset.label = button.textContent;
    button.textContent = label;
    window.clearTimeout(button._flashTimer);
    button._flashTimer = window.setTimeout(() => {
      button.textContent = button.dataset.label;
    }, 1600);
  }

  function bindShare() {
    els.posterGenerate.addEventListener("click", generatePoster);
    els.copyLink.addEventListener("click", async () => {
      const ok = await copyToClipboard(shareUrl());
      flashButtonLabel(els.copyLink, ok ? "已复制 ✓" : "复制失败");
    });
    els.copyCaption.addEventListener("click", async () => {
      const ok = await copyToClipboard(shareCaption());
      flashButtonLabel(els.copyCaption, ok ? "已复制 ✓" : "复制失败");
    });
  }

  let toastToken = 0;
  function showToast(message) {
    toastToken++;
    const token = toastToken;
    els.toast.textContent = message;
    els.toast.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      if (token === toastToken) els.toast.classList.remove("is-visible");
    }, 2800);
  }

  /* ------------------------------------------------------------------------
     Events
     ------------------------------------------------------------------------ */

  function bindEvents() {
    bindPointerEvents();
    bindDeck();
    bindDialogs();
    bindShare();
    els.soundToggle.addEventListener("click", toggleSound);

    let resizeTimer = 0;
    const scheduleResize = () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(resize, 100);
    };
    window.addEventListener("resize", scheduleResize);
    window.addEventListener("orientationchange", scheduleResize);
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", scheduleResize);
    }

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && charge) {
        finishCharge(true);
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})();
