// 背景の光を WebGPU で描く。
// 対応していないブラウザや失敗したときは、背面の静止画(assets/bg)がそのまま表示される。
(() => {
  "use strict";

  const canvases = [...document.querySelectorAll("canvas[data-scene]")];
  const shader = window.Matomarun && window.Matomarun.voiceShader;
  if (!canvases.length || !shader || !navigator.gpu) return;

  const FPS = 30;
  const MAX_PIXELS = 3_200_000; // 大きな画面で重くなりすぎないための上限
  const phone = matchMedia("(max-width: 760px)");
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");

  // Figmaで画面ごとに指定していた値
  const SCENES = {
    hero: { textShade: 1, fadeTop: 0, fadeBottom: 1, colorful: 0.18, phase: 12 },
    product: {
      core: false, topics: false, textShade: 0, fadeTop: 1, fadeBottom: 1,
      aurora: 0.8, intensity: 0.9, colorful: 0.1, phase: 4, center: { x: 50, y: 55 },
    },
    cta: {
      core: false, topics: false, textShade: 0, fadeTop: 1, aurora: 0.75, intensity: 1.05,
      branches: 0.95, centerShade: 0.9, colorful: 0.05, phase: 20, center: { x: 50, y: 55 },
    },
  };

  // トップ画面の中心(録音の球)の位置と半径。Figmaの座標で指定する
  const HERO_CORE = {
    desk: { width: 1440, x: 720, y: 368.6, radius: 74.9 },
    phone: { width: 390, x: 195, y: 305.3, radius: 49.9 },
  };

  /** 画面の大きさに合わせて、シェーダーに渡す値を作る */
  function layoutParams(scene) {
    const { canvas, name } = scene;
    const params = { ...SCENES[name], portrait: phone.matches };
    if (name !== "hero") return params;

    const stage = canvas.parentElement.querySelector("[data-stage]");
    const box = canvas.getBoundingClientRect();
    const area = stage.getBoundingClientRect();
    const design = phone.matches ? HERO_CORE.phone : HERO_CORE.desk;
    const unitsToCss = area.width / design.width;
    const cssToPixel = canvas.width / box.width;
    const left = area.left - box.left;
    const top = area.top - box.top;
    const unit = Math.min(canvas.width, canvas.height);

    params.stage = { x: left * cssToPixel, y: top * cssToPixel, width: area.width * cssToPixel };
    params.center = {
      x: ((left + design.x * unitsToCss) / box.width) * 100,
      y: ((top + design.y * unitsToCss) / box.height) * 100,
    };
    // シェーダー内の球の半径は unit × 係数 × coreSize。Figmaと同じ大きさになるよう逆算する
    const factor = phone.matches ? 0.128 : 0.083;
    params.coreSize = (design.radius * unitsToCss * cssToPixel) / (unit * factor);
    return params;
  }

  function resize(scene) {
    const { canvas } = scene;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) { scene.params = null; return; } // display:none の画面は描かない
    let ratio = Math.min(window.devicePixelRatio || 1, 1.5);
    if (w * h * ratio * ratio > MAX_PIXELS) ratio = Math.sqrt(MAX_PIXELS / (w * h));
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    scene.params = layoutParams(scene);
    scene.dirty = true;
  }

  async function start() {
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) return;
    const device = await adapter.requestDevice();
    const format = navigator.gpu.getPreferredCanvasFormat();

    const scenes = canvases.map((canvas) => {
      const context = canvas.getContext("webgpu");
      context.configure({ device, format, alphaMode: "opaque" });
      const state = {};
      shader.setup(device, { state });
      return { canvas, context, state, name: canvas.dataset.scene, params: null, visible: false, dirty: true, checked: false, failed: false };
    });

    const startedAt = performance.now();
    let last = 0;
    let frameId = 0;

    function draw(scene, time) {
      if (scene.checked === false) device.pushErrorScope("validation");
      shader.render(device, {
        output: scene.context.getCurrentTexture(),
        params: scene.params,
        state: scene.state,
        time,
      });
      scene.dirty = false;
      if (scene.checked === false) {
        scene.checked = "pending";
        device.popErrorScope().then((error) => {
          scene.checked = true;
          if (error) {
            scene.failed = true;
            scene.canvas.classList.remove("is-ready");
            console.warn("背景の光を表示できませんでした:", error.message);
          } else {
            scene.canvas.classList.add("is-ready");
          }
        });
      }
    }

    function tick(now) {
      frameId = 0;
      const active = scenes.filter((s) => s.visible && s.params && !s.failed);
      if (!active.length) return;
      const still = reduceMotion.matches;
      if (still) {
        active.filter((s) => s.dirty).forEach((s) => draw(s, 0));
        return;
      }
      if (now - last >= 1000 / FPS - 2) {
        last = now;
        active.forEach((s) => draw(s, now - startedAt));
      }
      request();
    }

    function request() {
      if (!frameId) frameId = requestAnimationFrame(tick);
    }

    const seen = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const scene = scenes.find((s) => s.canvas === entry.target);
        scene.visible = entry.isIntersecting;
        if (scene.visible) scene.dirty = true;
      }
      request();
    });

    const sized = new ResizeObserver((entries) => {
      for (const entry of entries) {
        scenes
          .filter((s) => s.canvas === entry.target || s.canvas.parentElement.contains(entry.target))
          .forEach(resize);
      }
      request();
    });

    scenes.forEach((scene) => {
      resize(scene);
      seen.observe(scene.canvas);
      sized.observe(scene.canvas);
      const stage = scene.canvas.parentElement.querySelector("[data-stage]");
      if (stage) sized.observe(stage);
    });

    // フォントの読み込みで配置がずれることがあるので、読み込み後に測り直す
    document.fonts?.ready.then(() => { scenes.forEach(resize); request(); });
    reduceMotion.addEventListener("change", () => { scenes.forEach((s) => (s.dirty = true)); request(); });

    device.lost.then(() => {
      cancelAnimationFrame(frameId);
      scenes.forEach((s) => { s.failed = true; s.canvas.classList.remove("is-ready"); });
    });

    request();
  }

  start().catch((error) => console.warn("背景の光を表示できませんでした:", error));
})();
