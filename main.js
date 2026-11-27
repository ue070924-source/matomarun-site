// 画面の操作：ヘッダー、メニュー、デモの案内、図の拡大縮小、料金の切り替え、図の確定の体験
(() => {
  "use strict";

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const phone = matchMedia("(max-width: 760px)");

  /* ---------- ヘッダー ---------- */
  const header = $("[data-header]");
  const onScroll = () => header.classList.toggle("is-solid", window.scrollY > 40);
  addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  /* ---------- スマホ・タブレットのメニュー ---------- */
  const menuButton = $(".menu-btn");
  const menu = $("#menu");
  function setMenu(open) {
    menu.classList.toggle("is-open", open);
    menuButton.setAttribute("aria-expanded", String(open));
    document.body.classList.toggle("is-locked", open);
  }
  menuButton.addEventListener("click", () => setMenu(menuButton.getAttribute("aria-expanded") !== "true"));
  menu.addEventListener("click", (event) => { if (event.target.closest("a, button")) setMenu(false); });
  addEventListener("keydown", (event) => {
    if (event.key === "Escape" && menu.classList.contains("is-open")) { setMenu(false); menuButton.focus(); }
  });
  matchMedia("(min-width: 1101px)").addEventListener("change", (event) => { if (event.matches) setMenu(false); });

  /* ---------- 申し込みボタンなど：デモであることを案内する ---------- */
  const dialog = $("#demo-dialog");
  $$("[data-demo]").forEach((button) => button.addEventListener("click", (event) => {
    event.preventDefault();
    if (typeof dialog.showModal === "function") dialog.showModal();
  }));
  dialog.addEventListener("click", (event) => { if (event.target === dialog) dialog.close(); });

  /* ---------- トップの静止画を、話題の吹き出しの位置に合わせる ---------- */
  const hero = $(".hero");
  const still = $(".hero__still", hero);
  const stage = $("[data-stage]", hero);
  function placeStill() {
    // 静止画は左右に余白を持たせて書き出している(PC: 幅2200の中央1440 / スマホ: 幅460の中央390)
    const design = phone.matches ? { width: 390, full: 460 } : { width: 1440, full: 2200 };
    const outer = hero.getBoundingClientRect();
    const area = stage.getBoundingClientRect();
    const unit = area.width / design.width;
    Object.assign(still.style, {
      left: `${area.left - outer.left - ((design.full - design.width) / 2) * unit}px`,
      top: `${area.top - outer.top}px`,
      width: `${design.full * unit}px`,
      height: `${960 * unit}px`,
      transform: "none",
    });
  }
  const heroSize = new ResizeObserver(placeStill);
  heroSize.observe(hero);
  heroSize.observe(stage);

  /* ---------- 波形：data-wave の高さの並びから棒を作る ---------- */
  $$("[data-wave]").forEach((track) => {
    const played = Number(track.dataset.played || 0);
    track.append(...track.dataset.wave.split(",").map((height, index) => {
      const bar = document.createElement("b");
      bar.style.height = `${height}px`;
      if (index < played) bar.className = "is-played";
      return bar;
    }));
  });

  /* ---------- 座標で組んだ図：幅が足りないときは全体を縮小する ---------- */
  const narrow = matchMedia("(max-width: 1000px)");
  const fitted = $$("[data-fit]");
  function fit(el) {
    // data-fit-desktop はスマホでは別の組み方になるので縮小しない
    if (phone.matches && el.hasAttribute("data-fit-desktop")) { el.style.zoom = ""; return; }
    let design = Number(el.dataset.fit);
    if (phone.matches && el.dataset.fitSp) design = Number(el.dataset.fitSp);
    else if (narrow.matches && el.dataset.fitNarrow) design = Number(el.dataset.fitNarrow);
    const room = el.parentElement.clientWidth;
    if (room > 0) el.style.zoom = String(Math.min(1, room / design));
  }
  const fitObserver = new ResizeObserver((entries) => {
    entries.forEach((entry) => $$(":scope > [data-fit]", entry.target).forEach(fit));
  });
  fitted.forEach((el) => { fit(el); fitObserver.observe(el.parentElement); });
  [phone, narrow].forEach((query) => query.addEventListener("change", () => fitted.forEach(fit)));

  /* ---------- 料金：年払いと月払いの切り替え ---------- */
  const price = $("[data-price]");
  const billingButtons = $$("[data-billing]", price);
  billingButtons.forEach((button) => button.addEventListener("click", () => {
    const billing = button.dataset.billing;
    price.dataset.price = billing;
    billingButtons.forEach((other) => other.setAttribute("aria-pressed", String(other === button)));
    $$("[data-year][data-month]", price).forEach((el) => { el.textContent = el.dataset[billing]; });
  }));

  /* ---------- 会議中の画面：話題を押して確定する流れを試す ---------- */
  const demo = $("[data-demo-map]");
  const frame = demo.parentElement;
  const confirmBox = $("[data-confirm]", frame);
  const confirmText = $("[data-confirm-text]", confirmBox);
  const decided = $("[data-decided]", demo);
  const count = $("[data-count]", demo);
  const rest = $("[data-rest]", demo);
  const resetButton = $("[data-reset]");
  const results = {
    budget: "予算は上限10万円",
    price: "月額は3,000円",
    notice: "告知はInstagramとメールで",
    owner: "担当は田中さんと高橋さん",
    next: "次回は金曜に確認",
  };
  const initial = { list: decided.innerHTML, count: count.textContent, rest: rest.textContent };
  const done = new Set();
  let asking = null;
  let opener = null;

  function closeConfirm({ restoreFocus = false } = {}) {
    if (!asking) return;
    asking = null;
    confirmBox.hidden = true;
    $$(".is-asking", demo).forEach((node) => node.classList.remove("is-asking"));
    if (restoreFocus && opener) opener.focus({ preventScroll: true });
  }

  function openConfirm(node) {
    closeConfirm();
    asking = node.dataset.topic;
    opener = node;
    node.classList.add("is-asking");
    confirmText.textContent = results[asking];
    confirmBox.hidden = false;
    // 押した話題の下に出す。はみ出すときは上に出し、左右は枠の中に収める
    const outer = frame.getBoundingClientRect();
    const target = node.getBoundingClientRect();
    const width = confirmBox.offsetWidth;
    const height = confirmBox.offsetHeight;
    const left = Math.max(12, Math.min(target.left + target.width / 2 - outer.left - width / 2, outer.width - width - 12));
    let top = target.bottom - outer.top + 12;
    if (top + height > outer.height - 12) top = target.top - outer.top - height - 12;
    Object.assign(confirmBox.style, { left: `${left}px`, top: `${Math.max(12, top)}px` });
    $(".confirm__ok", confirmBox).focus({ preventScroll: true });
  }

  function decide(topic) {
    done.add(topic);
    $$(`[data-topic="${topic}"], [data-line="${topic}"], [data-leaf="${topic}"]`, demo).forEach((el) => {
      el.classList.add("is-done");
      el.classList.remove("node--active");
      if (el.matches("button")) el.disabled = true;
    });
    // 見本として消えかけている「公開日」は、1件目を確定したら消し切る
    $$("[data-release]", demo).forEach((el) => el.classList.add("is-gone"));
    const previous = $(".is-new", decided);
    if (previous) {
      previous.classList.remove("is-new", "is-adding");
      const meta = $("span", previous);
      if (meta.textContent.includes("たった今")) meta.textContent = "24:02　田中さんが確定";
    }
    const item = document.createElement("li");
    item.className = "is-new is-adding";
    const title = document.createElement("b");
    title.textContent = results[topic];
    const meta = document.createElement("span");
    meta.textContent = "24:02　たった今";
    item.append(title, meta);
    decided.prepend(item);
    count.textContent = String(Number(initial.count) + done.size);
    rest.textContent = String(Math.max(0, Number(initial.rest) - done.size));
    resetButton.hidden = false;
  }

  $$("button[data-topic]", demo).forEach((node) => node.addEventListener("click", () => openConfirm(node)));
  $(".confirm__ok", confirmBox).addEventListener("click", () => {
    const topic = asking;
    closeConfirm();
    decide(topic);
    resetButton.focus({ preventScroll: true });
  });
  $(".confirm__cancel", confirmBox).addEventListener("click", () => closeConfirm({ restoreFocus: true }));
  addEventListener("keydown", (event) => { if (event.key === "Escape") closeConfirm({ restoreFocus: true }); });
  document.addEventListener("click", (event) => {
    if (asking && !confirmBox.contains(event.target) && !event.target.closest("button[data-topic]")) closeConfirm();
  });
  let lastWidth = window.innerWidth;
  addEventListener("resize", () => { if (window.innerWidth !== lastWidth) { lastWidth = window.innerWidth; closeConfirm(); } });

  resetButton.addEventListener("click", () => {
    closeConfirm();
    done.clear();
    decided.innerHTML = initial.list;
    count.textContent = initial.count;
    rest.textContent = initial.rest;
    $$(".is-done, .is-gone", demo).forEach((el) => el.classList.remove("is-done", "is-gone"));
    $$("button[data-topic]", demo).forEach((node) => {
      node.disabled = false;
      node.classList.toggle("node--active", node.dataset.topic === "price");
    });
    resetButton.hidden = true;
  });

  /* ---------- 共有リンクのコピー ---------- */
  const copyButton = $("[data-copy]");
  let copyTimer;
  copyButton.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText($("[data-copy-text]").textContent.trim());
      copyButton.textContent = "コピーしました";
    } catch {
      copyButton.textContent = "コピー不可";
    }
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => { copyButton.textContent = "コピー"; }, 2000);
  });
})();
