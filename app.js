import { generateQrSvg } from "./qr.js";

const STORAGE_KEY = "snabbkassan_sortiment_v1";
const SALES_STORAGE_KEY = "snabbkassan_forsaljning_v1";

// GoatCounter event tracking (silent, no cookies, no product/price/hash data)
const TRACKING_HOSTS = new Set(["snabbkassan.se", "www.snabbkassan.se"]);
const SESSION_EVENT_PREFIX = "snabbkassan_gc_";
const sessionEventFallback = new Set();

const INITIAL_REFERRER = (() => {
  try {
    return document.referrer || "";
  } catch (e) {
    return "";
  }
})();

const INITIAL_SRC = (() => {
  try {
    return new URLSearchParams(window.location.search).get("src");
  } catch (e) {
    return null;
  }
})();

function canTrack() {
  try {
    return navigator.onLine === true && TRACKING_HOSTS.has(window.location.hostname);
  } catch (e) {
    return false;
  }
}

function hasSentSessionEvent(name) {
  const key = SESSION_EVENT_PREFIX + name;
  try {
    if (window.sessionStorage.getItem(key) === "1") return true;
  } catch (e) {}
  return sessionEventFallback.has(key);
}

function markSessionEventSent(name) {
  const key = SESSION_EVENT_PREFIX + name;
  sessionEventFallback.add(key);
  try {
    window.sessionStorage.setItem(key, "1");
  } catch (e) {}
}

function sendGoatCounterEvent(path) {
  try {
    if (!canTrack() || typeof window.goatcounter?.count !== "function") return false;
    const data = { path, title: path, event: true };
    if (INITIAL_REFERRER) data.referrer = INITIAL_REFERRER;
    window.goatcounter.count(data);
    return true;
  } catch (e) {
    return false;
  }
}

function trackEvent(path) {
  sendGoatCounterEvent(path);
}

function trackEventOnce(path, waitForLoad = false) {
  if (!canTrack() || hasSentSessionEvent(path)) return;
  if (typeof window.goatcounter?.count === "function") {
    if (sendGoatCounterEvent(path)) markSessionEventSent(path);
    return;
  }
  if (!waitForLoad) return;
  try {
    const gcScript = document.querySelector("script[data-goatcounter]");
    if (!gcScript) return;
    gcScript.addEventListener("load", () => {
      if (!canTrack() || hasSentSessionEvent(path)) return;
      if (sendGoatCounterEvent(path)) markSessionEventSent(path);
    }, { once: true });
  } catch (e) {}
}

const DEFAULT_ITEMS = [
  { name: "Korv med bröd", price: 20, category: "snack" },
  { name: "Kaffe", price: 20, category: "dricka" },
  { name: "Läsk", price: 15, category: "dricka" }
];

let idCounter = 0;
function createId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  idCounter += 1;
  return "item-" + Date.now() + "-" + idCounter;
}

function normalizePrice(val) {
  const parsed = Number(val);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.round(parsed * 100) / 100;
}

function normalizeCategory(value) {
  return ["snack", "dricka", "ovrigt"].includes(value) ? value : "";
}

function makeDefaultList() {
  return DEFAULT_ITEMS.map((item) => ({
    id: createId(),
    name: item.name,
    price: item.price,
    category: item.category,
    qty: 0
  }));
}

function hasSavedList() {
  try {
    return localStorage.getItem(STORAGE_KEY) !== null;
  } catch (e) {
    return false;
  }
}

function loadItems() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return makeDefaultList();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return makeDefaultList();
    const loaded = [];
    for (const entry of parsed) {
      if (!entry || typeof entry.name !== "string") continue;
      const name = entry.name.trim().slice(0, 60);
      if (!name) continue;
      loaded.push({
        id: typeof entry.id === "string" && entry.id ? entry.id : createId(),
        name,
        price: normalizePrice(entry.price),
        category: normalizeCategory(entry.category),
        qty: 0
      });
    }
    return loaded;
  } catch (e) {
    return makeDefaultList();
  }
}

function saveItems() {
  try {
    const serialized = items.map(({ id, name, price, category }) => ({ id, name, price, category: normalizeCategory(category) }));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(serialized));
    return true;
  } catch (e) { return false; }
}

let items = loadItems();
let isEditMode = false;
let deferredInstallPrompt = null;

const menuContainer = document.getElementById("menu-container");
const topTotalEl = document.getElementById("top-total");
const bottomTotalEl = document.getElementById("bottom-total");
const topCountEl = document.getElementById("top-count");
const receiptEl = document.getElementById("receipt-list");
const hintBannerEl = document.getElementById("hint-banner");
try { hintBannerEl.hidden = localStorage.getItem("snabbkassan_dolj_tips") === "1"; } catch (e) {}
const serviceInfoEl = document.getElementById("service-info");

function showAndScrollToHelp() {
  serviceInfoEl.open = true;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  serviceInfoEl.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
}

document.getElementById("open-help-btn").addEventListener("click", showAndScrollToHelp);
const toggleEditBtn = document.getElementById("toggle-edit-btn");
const statusToastEl = document.getElementById("status-toast");

const addItemDialog = document.getElementById("add-item-dialog");
const addItemForm = document.getElementById("add-item-form");
const newItemNameInput = document.getElementById("new-item-name");
const newItemCategoryInput = document.getElementById("new-item-category");
const newItemPriceInput = document.getElementById("new-item-price");

const shareDialog = document.getElementById("share-dialog");
const qrBoxEl = document.getElementById("qr-box");
const qrCaptionEl = document.getElementById("qr-caption");
const shareUrlInput = document.getElementById("share-url-input");
const nativeShareBtn = document.getElementById("native-share-btn");
const shareErrorEl = document.getElementById("share-error");
function canUseNativeShare() {
  if (typeof navigator.share !== "function") return false;
  const policy = document.permissionsPolicy || document.featurePolicy;
  return !policy || typeof policy.allowsFeature !== "function" || policy.allowsFeature("web-share");
}
nativeShareBtn.hidden = false;

const installDialog = document.getElementById("install-dialog");
const installBtn = document.getElementById("install-app-btn");
const standaloneQuery = window.matchMedia("(display-mode: standalone)");
function updateInstallVisibility() {
  const standalone = standaloneQuery.matches || navigator.standalone === true;
  installBtn.hidden = standalone;
  document.getElementById("share-install-tip").hidden = standalone;
}
updateInstallVisibility();
standaloneQuery.addEventListener?.("change", updateInstallVisibility);
window.addEventListener("pageshow", updateInstallVisibility);
document.getElementById("open-about-btn").addEventListener("click", () => document.getElementById("about-dialog").showModal());

const confirmDialog = document.getElementById("confirm-dialog");
const confirmTitleEl = document.getElementById("confirm-title");
const confirmMsgEl = document.getElementById("confirm-message");
const confirmPreviewEl = document.getElementById("confirm-preview");
const confirmCancelBtn = document.getElementById("confirm-cancel-btn");
const confirmOkBtn = document.getElementById("confirm-ok-btn");

let toastTimer = null;
let toastHideTimer = null;
let toastFrame = null;
function showToast(text) {
  if (!text) return;
  clearTimeout(toastTimer);
  clearTimeout(toastHideTimer);
  cancelAnimationFrame(toastFrame);
  statusToastEl.textContent = text;
  statusToastEl.hidden = false;
  toastFrame = requestAnimationFrame(() => {
    toastFrame = requestAnimationFrame(() => statusToastEl.classList.add("visible"));
  });
  toastTimer = setTimeout(() => {
    statusToastEl.classList.remove("visible");
    toastHideTimer = setTimeout(() => { statusToastEl.hidden = true; statusToastEl.textContent = ""; }, 200);
  }, 2500);
}

// Light-dismiss fallback for browsers without <dialog closedby="any">
if (!("closedBy" in HTMLDialogElement.prototype)) {
  const outside = (e, dialog) => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
    let pressedOutside = false;
    dialog.addEventListener("pointerdown", (e) => {
      pressedOutside = outside(e, dialog);
    });
    dialog.addEventListener("pointerup", (e) => {
      if (pressedOutside && outside(e, dialog)) dialog.close();
    });
  }
}

// Warn before reload if there is an active order
window.addEventListener("beforeunload", (e) => {
  if (items.some((item) => item.qty > 0)) {
    e.preventDefault();
    e.returnValue = "";
  }
});

function formatKr(value) {
  const rounded = Math.round(value * 100) / 100;
  return (Number.isInteger(rounded) ? String(rounded) : String(rounded).replace(".", ",")) + " kr";
}

function summarizeSales(sales) {
  if (!Array.isArray(sales)) throw new Error("Ogiltig försäljningslista");
  const products = new Map();
  let totalCents = 0;
  let quantity = 0;
  for (const sale of sales) {
    if (!sale || !Array.isArray(sale.items) || !Number.isFinite(sale.total) || sale.total < 0) throw new Error("Ogiltigt köp");
    totalCents += Math.round(sale.total * 100);
    for (const item of sale.items) {
      if (!item || typeof item.name !== "string" || !Number.isInteger(item.qty) || item.qty <= 0 || !Number.isFinite(item.price) || item.price < 0) throw new Error("Ogiltig produkt");
      const product = products.get(item.name) || { name: item.name, quantity: 0, totalCents: 0 };
      product.quantity += item.qty;
      product.totalCents += Math.round(item.price * 100) * item.qty;
      quantity += item.qty;
      products.set(item.name, product);
    }
  }
  return { totalCents, quantity, products: [...products.values()] };
}

function openSalesDialog() {
  const dialog = document.getElementById("sales-dialog");
  dialog.querySelectorAll(".confetti-layer").forEach((layer) => layer.remove());
  const list = document.getElementById("sales-list");
  const total = document.getElementById("sales-total");
  const count = document.getElementById("sales-count");
  const error = document.getElementById("sales-error");
  const totalBox = total.parentElement;
  list.replaceChildren();
  error.hidden = true;
  totalBox.hidden = false;
  let hasSales = false;
  try {
    const raw = localStorage.getItem(SALES_STORAGE_KEY);
    const summary = summarizeSales(raw === null ? [] : JSON.parse(raw));
    hasSales = summary.totalCents > 0;
    total.textContent = formatKr(summary.totalCents / 100);
    count.textContent = `${summary.quantity} ${summary.quantity === 1 ? "vara" : "varor"}`;
    if (!summary.products.length) {
      const empty = document.createElement("p");
      empty.className = "dialog-text";
      empty.textContent = "Inga avslutade köp ännu.";
      list.append(empty);
    }
    for (const product of summary.products) {
      const row = document.createElement("div");
      row.className = "sales-item";
      const label = document.createElement("span");
      label.className = "sales-item-name";
      label.textContent = `${product.quantity} × ${product.name}`;
      const amount = document.createElement("span");
      amount.className = "sales-item-amount";
      amount.textContent = formatKr(product.totalCents / 100);
      row.append(label, amount);
      list.append(row);
    }
  } catch (e) {
    totalBox.hidden = true;
    error.textContent = "Kunde inte läsa försäljningen på den här enheten.";
    error.hidden = false;
  }
  if (!dialog.open) {
    dialog.showModal();
    if (hasSales && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const layer = document.createElement("div");
      layer.className = "confetti-layer";
      layer.setAttribute("aria-hidden", "true");
      const colors = ["#86efac", "#facc15", "#60a5fa", "#f9a8d4"];
      for (let i = 0; i < 16; i++) {
        const piece = document.createElement("span");
        piece.className = "confetti-piece";
        piece.style.left = `${5 + Math.random() * 90}%`;
        piece.style.backgroundColor = colors[i % colors.length];
        piece.style.animationDelay = `${Math.random() * 600}ms`;
        piece.style.animationDuration = `${1100 + Math.random() * 700}ms`;
        piece.style.setProperty("--drift", `${Math.random() * 80 - 40}px`);
        piece.style.setProperty("--start-rotation", `${Math.random() * 180}deg`);
        piece.style.setProperty("--end-rotation", `${360 + Math.random() * 360}deg`);
        layer.append(piece);
      }
      dialog.append(layer);
      setTimeout(() => layer.remove(), 2400);
    }
  }
}

document.getElementById("open-sales-btn").addEventListener("click", openSalesDialog);
document.getElementById("close-sales-x").addEventListener("click", () => document.getElementById("sales-dialog").close());
document.getElementById("close-sales-btn").addEventListener("click", () => document.getElementById("sales-dialog").close());
document.getElementById("reset-sales-btn").addEventListener("click", () => {
  openConfirm({
    title: "Är du säker?",
    message: "Vill du nollställa alla sparade köp på den här enheten? Det kan inte ångras.",
    cancelText: "Avbryt",
    okText: "Nollställ",
    okDanger: true,
    onConfirm: () => {
      try {
        localStorage.removeItem(SALES_STORAGE_KEY);
        trackEvent("forsaljning/nollstall");
        openSalesDialog();
      } catch (e) {
        alert("Kunde inte nollställa försäljningen på den här enheten.");
      }
    }
  });
});

function moveItem(item, category, beforeItem) {
  const oldCategory = item.category || "ovrigt";
  if (oldCategory !== category) item.category = category;
  items.splice(items.indexOf(item), 1);
  const index = beforeItem ? items.indexOf(beforeItem) : -1;
  if (index >= 0) items.splice(index, 0, item);
  else {
    const last = items.findLastIndex((entry) => (entry.category || "ovrigt") === category);
    items.splice(last < 0 ? items.length : last + 1, 0, item);
  }
  saveItems();
  renderMenu();
}

function startDrag(event, item, card, handle) {
  if (event.button !== 0) return;
  event.preventDefault();
  handle.setPointerCapture(event.pointerId);
  const placeholder = document.createElement("div");
  placeholder.className = "drop-placeholder";
  placeholder.textContent = "Släpp för att flytta hit";
  let moved = false;
  let targetList = null;
  let preview = null;
  const rect = card.getBoundingClientRect();
  placeholder.style.height = `${rect.height}px`;
  const offsetX = event.clientX - rect.left;
  const offsetY = event.clientY - rect.top;
  const onMove = (e) => {
    if (!moved && Math.hypot(e.clientX - event.clientX, e.clientY - event.clientY) < 5) return;
    if (!preview) {
      preview = card.cloneNode(true);
      preview.classList.add("drag-preview");
      preview.setAttribute("aria-hidden", "true");
      preview.inert = true;
      preview.style.width = `${rect.width}px`;
      const previewSelect = preview.querySelector("select");
      if (previewSelect) previewSelect.value = card.querySelector("select").value;
      document.body.append(preview);
      card.classList.add("dragging");
    }
    moved = true;
    preview.style.left = `${e.clientX - offsetX}px`;
    preview.style.top = `${e.clientY - offsetY}px`;
    const target = document.elementFromPoint(e.clientX, e.clientY);
    let list = target?.closest(".drop-zone");
    const heading = target?.closest(".category-heading");
    if (!list && heading) list = heading.nextElementSibling;
    if (!list || !menuContainer.contains(list)) {
      targetList = null;
      placeholder.remove();
      return;
    }
    targetList = list;
    const cards = [...list.querySelectorAll(".item-card:not(.dragging)")];
    const next = cards.find((entry) => e.clientY < entry.getBoundingClientRect().top + entry.offsetHeight / 2);
    list.insertBefore(placeholder, next || list.querySelector(".add-category-item"));
    if (e.clientY < 60) window.scrollBy(0, -15);
    else if (e.clientY > window.innerHeight - 60) window.scrollBy(0, 15);
  };
  const finish = (e) => {
    handle.removeEventListener("pointermove", onMove);
    handle.removeEventListener("pointerup", finish);
    handle.removeEventListener("pointercancel", finish);
    card.classList.remove("dragging");
    preview?.remove();
    if (e.type === "pointerup" && moved && targetList) {
      let next = placeholder.nextElementSibling;
      while (next && (next === card || !next.matches(".item-card"))) next = next.nextElementSibling;
      const before = next ? items.find((entry) => entry.id === next.dataset.id) : null;
      const category = targetList.dataset.category;
      placeholder.remove();
      moveItem(item, category, before);
    } else placeholder.remove();
  };
  handle.addEventListener("pointermove", onMove);
  handle.addEventListener("pointerup", finish);
  handle.addEventListener("pointercancel", finish);
}

function renderMenu() {
  toggleEditBtn.setAttribute("aria-pressed", String(isEditMode));
  document.querySelector(".toolbar").hidden = isEditMode;
  document.getElementById("top-sale-summary").hidden = isEditMode;
  document.getElementById("top-sale-actions").hidden = isEditMode;
  document.getElementById("save-catalog-btn").hidden = !isEditMode;
  document.getElementById("reset-defaults-btn").hidden = !isEditMode;
  document.getElementById("save-catalog-footer-btn").hidden = !isEditMode;
  document.querySelector(".footer-actions").hidden = !isEditMode;
  const editCount = document.getElementById("edit-product-count");
  editCount.hidden = !isEditMode;
  editCount.textContent = `Totalt ${items.length} ${items.length === 1 ? "produkt" : "produkter"}`;
  document.getElementById("open-share-btn").hidden = isEditMode;
  document.getElementById("open-add-btn").hidden = isEditMode;
  document.querySelector(".bottom-summary").hidden = isEditMode;
  const categories = ["snack", "dricka", "ovrigt"];
  const categoryLabels = { snack: "Snacks", dricka: "Dricka", ovrigt: "Övrigt" };
  const present = categories.filter((category) => items.some((item) => (item.category || "ovrigt") === category));
  const grouped = present.length > 1;
  document.querySelector(".page-title").hidden = grouped || isEditMode;
  hintBannerEl.classList.toggle("edit-hint", isEditMode);

  if (isEditMode) {
    hintBannerEl.replaceChildren();
    const strong = document.createElement("strong");
    strong.textContent = "Redigeringsläge:";
    hintBannerEl.append(strong, " Dra i prickarna för att flytta en produkt. Tryck på Spara sortiment när du är färdig.");
  } else {
    hintBannerEl.replaceChildren();
    const strong1 = document.createElement("strong");
    strong1.textContent = "Kom igång:";
    const moreBtn = document.createElement("button");
    moreBtn.type = "button";
    moreBtn.className = "inline-link";
    moreBtn.textContent = "Läs mer";
    moreBtn.addEventListener("click", showAndScrollToHelp);
    hintBannerEl.append(
      strong1,
      ' Tryck på varorna som ska handlas. Välj "Lägg till produkt" eller "Redigera" för att ändra sortimentet. ',
      moreBtn
    );
  }
  const closeHint = document.createElement("button");
  closeHint.type = "button";
  closeHint.className = "hint-close";
  closeHint.textContent = "×";
  closeHint.setAttribute("aria-label", "Stäng tipsrutan");
  closeHint.addEventListener("click", () => {
    hintBannerEl.hidden = true;
    try { localStorage.setItem("snabbkassan_dolj_tips", "1"); } catch (e) {}
  });
  hintBannerEl.append(closeHint);

  if (items.length === 0 && !isEditMode) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    const p = document.createElement("p");
    p.textContent = "Inga varor i sortimentet ännu.";
    const actions = document.createElement("div");
    actions.className = "empty-actions";

    const addBtn = document.createElement("button");
    addBtn.type = "button";
    addBtn.className = "btn btn-primary";
    addBtn.textContent = "+ Lägg till vara";
    addBtn.addEventListener("click", () => openAddDialog());

    actions.append(addBtn);
    empty.append(p, actions);
    menuContainer.replaceChildren(empty);
    updateTotals();
    return;
  }

  const content = document.createDocumentFragment();
  for (const category of isEditMode ? categories : grouped ? present : [null]) {
    if (category) {
      const heading = document.createElement("h2");
      heading.className = "page-title category-heading";
      heading.textContent = categoryLabels[category];
      content.append(heading);
    }
    const list = document.createElement("div");
    list.className = "item-list";
    if (isEditMode) {
      list.classList.add("drop-zone");
      list.dataset.category = category;
      list.setAttribute("aria-label", "Släpp varor i " + categoryLabels[category]);
    }
    content.append(list);
  const categoryItems = items.filter((item) => !category || (item.category || "ovrigt") === category);
  for (const item of categoryItems) {
    const card = document.createElement("div");
    card.className = "item-card" + (item.qty > 0 ? " selected" : "") + (isEditMode ? " editing" : "");
    card.dataset.id = item.id;
    card.addEventListener("click", () => {
      if (!isEditMode) addItem(item.id);
    });
    const info = document.createElement("div");
    info.className = "item-info";

    const nameRow = document.createElement("div");
    nameRow.className = "item-name-row";

    const nameSpan = document.createElement("span");
    nameSpan.className = "item-name";
    nameSpan.textContent = item.name;

    const badge = document.createElement("span");
    badge.className = "qty-badge";
    badge.textContent = item.qty + " st";

    nameRow.append(nameSpan, badge);
    info.append(nameRow);

    if (isEditMode) {
      const select = newItemCategoryInput.cloneNode(true);
      select.removeAttribute("id");
      select.classList.add("category-select");
      select.value = normalizeCategory(item.category);
      select.setAttribute("aria-label", "Kategori för " + item.name);
      select.addEventListener("change", () => {
        item.category = select.value;
        saveItems();
        renderMenu();
      });
      info.append(select);
      const handle = document.createElement("button");
      handle.type = "button";
      handle.className = "drag-handle";
      handle.textContent = "⠿";
      handle.setAttribute("aria-label", "Flytta " + item.name + ". Dra eller använd piltangenterna.");
      handle.addEventListener("pointerdown", (event) => startDrag(event, item, card, handle));
      handle.addEventListener("keydown", (event) => {
        if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) return;
        event.preventDefault();
        const current = item.category || "ovrigt";
        const categoryIndex = categories.indexOf(current);
        const targetCategory = event.key === "ArrowLeft" ? categories[categoryIndex - 1] : event.key === "ArrowRight" ? categories[categoryIndex + 1] : current;
        if (!targetCategory) return;
        const siblings = items.filter((entry) => (entry.category || "ovrigt") === current);
        const index = siblings.indexOf(item);
        if (event.key === "ArrowUp" && index === 0 || event.key === "ArrowDown" && index === siblings.length - 1) return;
        const before = event.key === "ArrowUp" ? siblings[index - 1] : event.key === "ArrowDown" ? siblings[index + 2] : null;
        moveItem(item, targetCategory, before);
        menuContainer.querySelector(`.item-card[data-id="${CSS.escape(item.id)}"] .drag-handle`)?.focus();
      });
      card.append(handle);
    }

    const controls = document.createElement("div");
    controls.className = "item-controls";

    if (isEditMode) {
      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn-delete-item";
      delBtn.setAttribute("aria-label", "Ta bort " + item.name);
      delBtn.textContent = "Ta bort";
      delBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        deleteItem(item.id);
      });
      controls.append(delBtn);
    } else {
      const minusBtn = document.createElement("button");
      minusBtn.type = "button";
      minusBtn.className = "btn-minus";
      minusBtn.setAttribute("aria-label", "Minska antal för " + item.name);
      const minusIcon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      minusIcon.setAttribute("width", "15");
      minusIcon.setAttribute("height", "15");
      minusIcon.setAttribute("viewBox", "0 0 24 24");
      minusIcon.setAttribute("fill", "none");
      minusIcon.setAttribute("stroke", "currentColor");
      minusIcon.setAttribute("stroke-width", "3");
      minusIcon.setAttribute("stroke-linecap", "round");
      minusIcon.setAttribute("aria-hidden", "true");
      const minusPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
      minusPath.setAttribute("d", "M5 12h14");
      minusIcon.append(minusPath);
      minusBtn.append(minusIcon);
      minusBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        removeItem(item.id);
      });
      controls.append(minusBtn);
    }

    const priceDisplay = document.createElement(isEditMode ? "button" : "span");
    priceDisplay.className = "price-display";
    priceDisplay.textContent = formatKr(item.price);
    if (isEditMode) {
      priceDisplay.type = "button";
      priceDisplay.setAttribute("aria-label", "Ändra pris för " + item.name);
    }
    controls.append(priceDisplay);

    const priceLabel = document.createElement("label");
    priceLabel.className = "price-editor";
    priceLabel.title = "Tryck för att ändra pris";
    priceLabel.addEventListener("click", (e) => {
      e.stopPropagation();
    });

    const priceInput = document.createElement("input");
    priceInput.type = "number";
    priceInput.inputMode = "numeric";
    priceInput.min = "0";
    priceInput.step = "1";
    priceInput.className = "price-input";
    priceInput.value = String(item.price);
    priceInput.setAttribute("aria-label", "Pris för " + item.name + " i kronor");
    priceInput.addEventListener("click", (e) => e.stopPropagation());
    priceInput.addEventListener("focus", () => priceInput.select());
    priceInput.addEventListener("input", () => {
      updatePrice(item.id, priceInput.value);
    });
    priceInput.addEventListener("blur", () => {
      if (priceInput.value.trim() === "") {
        item.price = 0;
        priceInput.value = "0";
        saveItems();
        updateTotals();
      } else {
        priceInput.value = String(item.price);
      }
      priceDisplay.textContent = formatKr(item.price);
      priceLabel.replaceWith(priceDisplay);
    });

    const unit = document.createElement("span");
    unit.className = "price-unit";
    unit.textContent = "kr";

    priceLabel.append(priceInput, unit);
    if (isEditMode) priceDisplay.addEventListener("click", () => {
      priceDisplay.replaceWith(priceLabel);
      priceInput.focus();
    });
    card.append(info, controls);
    list.append(card);
  }
  if (isEditMode) {
    const addButton = document.createElement("button");
    addButton.type = "button";
    addButton.className = "add-category-item";
    addButton.textContent = { snack: "+ Lägg till snack", dricka: "+ Lägg till dryck", ovrigt: "+ Lägg till produkt" }[category];
    addButton.addEventListener("click", () => openAddDialog(category));
    list.append(addButton);
  }
  }

  menuContainer.replaceChildren(content);
  updateTotals();
}

function refreshCard(item) {
  const card = menuContainer.querySelector(`.item-card[data-id="${CSS.escape(item.id)}"]`);
  if (!card) return;
  const badge = card.querySelector(".qty-badge");
  if (item.qty > 0) {
    card.classList.add("selected");
    if (badge) badge.textContent = item.qty + " st";
  } else {
    card.classList.remove("selected");
    if (badge) badge.textContent = "0 st";
  }
}

function addItem(id) {
  const item = items.find((i) => i.id === id);
  if (!item) return;
  item.qty += 1;
  refreshCard(item);
  updateTotals();
}

function removeItem(id) {
  const item = items.find((i) => i.id === id);
  if (!item || item.qty <= 0) return;
  item.qty -= 1;
  refreshCard(item);
  updateTotals();
}

function deleteItem(id) {
  items = items.filter((i) => i.id !== id);
  saveItems();
  if (items.length === 0) isEditMode = false;
  renderMenu();
}

function updatePrice(id, rawValue) {
  const item = items.find((i) => i.id === id);
  if (!item) return;
  if (rawValue === "") {
    item.price = 0;
  } else {
    item.price = normalizePrice(rawValue);
  }
  saveItems();
  updateTotals();
}

function updateTotals() {
  let totalSum = 0;
  let totalQty = 0;
  const lines = [];

  for (const item of items) {
    if (item.qty > 0) {
      const lineTotal = item.qty * item.price;
      totalSum += lineTotal;
      totalQty += item.qty;

      const line = document.createElement("div");
      line.className = "receipt-line";
      const left = document.createElement("span");
      left.textContent = `${item.qty} × ${item.name}`;
      const right = document.createElement("span");
      right.textContent = formatKr(lineTotal);
      line.append(left, right);
      lines.push(line);
    }
  }

  const formattedSum = formatKr(totalSum);
  topTotalEl.textContent = formattedSum;
  bottomTotalEl.textContent = formattedSum;
  topCountEl.textContent = totalQty === 1 ? "1 vara vald" : totalQty + " varor valda";
  document.getElementById("top-paid-btn").disabled = totalQty === 0;
  document.getElementById("bottom-paid-btn").disabled = totalQty === 0;
  document.getElementById("top-clear-btn").disabled = totalQty === 0;
  document.getElementById("bottom-clear-btn").disabled = totalQty === 0;
  document.getElementById("top-sale-actions").hidden = isEditMode || totalQty === 0;
  document.getElementById("bottom-sale-actions").hidden = totalQty === 0;
  document.getElementById("top-empty-hint").hidden = isEditMode || totalQty > 0;
  document.getElementById("bottom-empty-hint").hidden = totalQty > 0;

  if (lines.length === 0) {
    const empty = document.createElement("div");
    empty.className = "receipt-empty";
    empty.textContent = "Inga varor valda ännu.";
    receiptEl.replaceChildren(empty);
  } else {
    receiptEl.replaceChildren(...lines);
  }
}

function clearOrder() {
  for (const item of items) {
    item.qty = 0;
    refreshCard(item);
  }
  updateTotals();
}

function completeOrder() {
  const soldItems = items.filter((item) => item.qty > 0).map(({ id, name, price, qty }) => ({ id, name, price, qty }));
  if (soldItems.length === 0) return;
  const sale = {
    timestamp: new Date().toISOString(),
    items: soldItems,
    quantity: soldItems.reduce((sum, item) => sum + item.qty, 0),
    total: Math.round(soldItems.reduce((sum, item) => sum + item.price * item.qty, 0) * 100) / 100
  };
  try {
    const raw = localStorage.getItem(SALES_STORAGE_KEY);
    const sales = raw === null ? [] : JSON.parse(raw);
    if (!Array.isArray(sales)) throw new Error("Ogiltig försäljningslista");
    sales.push(sale);
    localStorage.setItem(SALES_STORAGE_KEY, JSON.stringify(sales));
  } catch (e) {
    alert("Köpet kunde inte sparas på enheten. Beställningen finns kvar.");
    return;
  }
  clearOrder();
  trackEvent("kassa/avsluta-kop");
  trackEventOnce("kassa/forsta-kop-session");
  showToast("Betalt och klart!");
}

function clearOrderByUser() {
  if (!items.some((item) => item.qty > 0)) return;
  clearOrder();
  trackEvent("kassa/rensa");
}

document.getElementById("top-clear-btn").addEventListener("click", clearOrderByUser);
document.getElementById("bottom-clear-btn").addEventListener("click", clearOrderByUser);
document.getElementById("top-paid-btn").addEventListener("click", completeOrder);
document.getElementById("bottom-paid-btn").addEventListener("click", completeOrder);

toggleEditBtn.addEventListener("click", () => {
  isEditMode = true;
  renderMenu();
});
function saveCatalogChanges() {
  if (!saveItems()) {
    alert("Sortimentet kunde inte sparas på enheten. Försök igen innan du lämnar sidan.");
    return;
  }
  trackEventOnce("sortiment/spara");
  isEditMode = false;
  renderMenu();
  showToast("Sortiment sparat");
}
document.getElementById("save-catalog-btn").addEventListener("click", saveCatalogChanges);
document.getElementById("save-catalog-footer-btn").addEventListener("click", saveCatalogChanges);

// Add Product Dialog
function openAddDialog(category = "") {
  newItemNameInput.value = "";
  newItemCategoryInput.value = category;
  newItemPriceInput.value = "10";
  addItemDialog.showModal();
  newItemNameInput.focus();
}

document.getElementById("open-add-btn").addEventListener("click", () => openAddDialog());
document.getElementById("close-add-btn").addEventListener("click", () => addItemDialog.close());
document.getElementById("cancel-add-btn").addEventListener("click", () => addItemDialog.close());

newItemPriceInput.addEventListener("focus", () => newItemPriceInput.select());

function stepNewPrice(delta) {
  const current = normalizePrice(newItemPriceInput.value || 0);
  const next = Math.max(0, current + delta);
  newItemPriceInput.value = String(next);
}

document.getElementById("price-minus-5").addEventListener("click", () => stepNewPrice(-5));
document.getElementById("price-plus-5").addEventListener("click", () => stepNewPrice(5));

addItemForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const name = newItemNameInput.value.trim().slice(0, 60);
  if (!name) {
    newItemNameInput.focus();
    return;
  }
  const price = normalizePrice(newItemPriceInput.value);
  items.push({ id: createId(), name, price, category: newItemCategoryInput.value, qty: 0 });
  if (!saveItems()) {
    items.pop();
    alert("Produkten kunde inte sparas på enheten. Försök igen.");
    return;
  }
  trackEvent("vara/lagg-till");
  renderMenu();
  addItemDialog.close();
  showToast(`${name} har lagts till i sortimentet`);
});

addItemDialog.addEventListener("close", () => {
  addItemDialog.returnValue = "";
});

// Confirmation Dialog helper
let pendingConfirmAction = null;
let confirmCountdown = null;
function openConfirm({ title, message, previewItems, cancelText, okText, okDanger, delaySeconds = 0, onConfirm }) {
  clearInterval(confirmCountdown);
  confirmDialog.classList.toggle("confirm-danger", Boolean(okDanger));
  document.getElementById("confirm-warning-icon").hidden = !okDanger;
  confirmTitleEl.textContent = title;
  confirmMsgEl.textContent = message;
  confirmCancelBtn.textContent = cancelText || "Avbryt";
  confirmOkBtn.textContent = okText || "Bekräfta";
  confirmOkBtn.className = okDanger ? "btn btn-danger" : "btn btn-primary";
  confirmOkBtn.disabled = delaySeconds > 0;
  if (delaySeconds > 0) {
    const readyAt = Date.now() + delaySeconds * 1000;
    const updateCountdown = () => {
      const remaining = Math.max(0, Math.ceil((readyAt - Date.now()) / 1000));
      confirmOkBtn.textContent = remaining ? `${okText || "Bekräfta"} (${remaining})` : (okText || "Bekräfta");
      if (!remaining) {
        confirmOkBtn.disabled = false;
        clearInterval(confirmCountdown);
        confirmCountdown = null;
      }
    };
    updateCountdown();
    confirmCountdown = setInterval(updateCountdown, 250);
  }

  if (previewItems && previewItems.length > 0) {
    const lis = previewItems.map((it) => {
      const li = document.createElement("li");
      li.textContent = `${it.name} — ${formatKr(it.price)}`;
      return li;
    });
    confirmPreviewEl.replaceChildren(...lis);
    confirmPreviewEl.hidden = false;
  } else {
    confirmPreviewEl.replaceChildren();
    confirmPreviewEl.hidden = true;
  }

  pendingConfirmAction = onConfirm;
  confirmDialog.showModal();
}

confirmDialog.addEventListener("close", () => {
  clearInterval(confirmCountdown);
  confirmCountdown = null;
  const action = confirmDialog.returnValue;
  confirmDialog.returnValue = "";
  const cb = pendingConfirmAction;
  pendingConfirmAction = null;
  if (action === "confirm" && typeof cb === "function") {
    cb();
  }
});

function promptResetDefaults() {
  openConfirm({
    title: "Varning, vill du rensa sortimentet?",
    message: "Alla produkter raderas. Din pågående beställning rensas också. Tidigare sparad försäljning påverkas inte.",
    cancelText: "Avbryt",
    okText: "Rensa sortiment",
    okDanger: true,
    delaySeconds: 3,
    onConfirm: () => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify([]));
      } catch (e) {
        alert("Sortimentet kunde inte rensas på enheten. Inga produkter har tagits bort.");
        return;
      }
      items = [];
      renderMenu();
      showToast("Sortimentet har rensats.");
    }
  });
}

document.getElementById("reset-defaults-btn").addEventListener("click", promptResetDefaults);

// URL Hash Encoding & Decoding (UTF-8 safe Base64url)
const SHARE_CATEGORIES = ["", "snack", "dricka", "ovrigt"];

function encodeShareList(list) {
  const compact = list.map((item) => {
    const category = SHARE_CATEGORIES.indexOf(normalizeCategory(item.category));
    return category ? [item.name, item.price, category] : [item.name, item.price];
  });
  const bytes = new TextEncoder().encode(JSON.stringify(compact));
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeShareList(hashStr) {
  if (!hashStr || !hashStr.startsWith("#lista=")) return null;
  const rawB64 = hashStr.slice("#lista=".length).trim();
  if (!rawB64) return null;
  try {
    let b64 = rawB64.replace(/-/g, "+").replace(/_/g, "/");
    while (b64.length % 4) b64 += "=";
    const binary = atob(b64);
    const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
    const json = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const parsed = JSON.parse(json);
    if (!Array.isArray(parsed)) return null;
    const result = [];
    for (const entry of parsed) {
      if (!Array.isArray(entry) || entry.length < 2) continue;
      const name = String(entry[0]).trim().slice(0, 60);
      const price = normalizePrice(entry[1]);
      if (!name) continue;
      const category = typeof entry[2] === "number" ? SHARE_CATEGORIES[entry[2]] : entry[2];
      result.push({ id: createId(), name, price, category: normalizeCategory(category), qty: 0 });
    }
    return result.length > 0 ? result : null;
  } catch (e) {
    return null;
  }
}

function listsMatch(a, b) {
  if (a.length !== b.length) return false;
  return a.every((item, idx) => item.name === b[idx].name && item.price === b[idx].price && normalizeCategory(item.category) === normalizeCategory(b[idx].category));
}

function stripSrcFromSearch(search) {
  try {
    const params = new URLSearchParams(search);
    if (!params.has("src")) return search;
    params.delete("src");
    const next = params.toString();
    return next ? "?" + next : "";
  } catch (e) {
    return search;
  }
}

function clearUrlHash() {
  try {
    history.replaceState(null, "", window.location.pathname + window.location.search);
  } catch (e) {}
}

function clearSrcParam() {
  try {
    const nextSearch = stripSrcFromSearch(window.location.search);
    if (nextSearch === window.location.search) return;
    history.replaceState(null, "", window.location.pathname + nextSearch + window.location.hash);
  } catch (e) {}
}

function scheduleClearSrcParam() {
  try {
    if (!INITIAL_SRC && !new URLSearchParams(window.location.search).has("src")) return;
    if (document.readyState === "complete") {
      clearSrcParam();
    } else {
      window.addEventListener("load", clearSrcParam, { once: true });
    }
  } catch (e) {}
}

function handleIncomingShareHash(isInitialLoad = false) {
  const shared = decodeShareList(window.location.hash);
  if (!shared) {
    if (isInitialLoad) scheduleClearSrcParam();
    return;
  }

  if (isInitialLoad) {
    const openEvent =
      INITIAL_SRC === "qr"
        ? "dela/oppnad-qr"
        : INITIAL_SRC === "share"
          ? "dela/oppnad-share"
          : "dela/oppnad-lank";
    trackEventOnce(openEvent, true);
    scheduleClearSrcParam();
  }

  if (!hasSavedList()) {
    items = shared;
    saveItems();
    renderMenu();
    clearUrlHash();
    showToast(`Delad produktlista inläst (${shared.length} varor).`);
    return;
  }

  if (listsMatch(items, shared)) {
    clearUrlHash();
    return;
  }

  openConfirm({
    title: "Öppna delad produktlista?",
    message: "Du har redan en sparad produktlista på den här enheten. Vill du ersätta den med listan från länken?",
    previewItems: shared,
    cancelText: "Behåll min lista",
    okText: "Ersätt med delad lista",
    okDanger: false,
    onConfirm: () => {
      items = shared;
      isEditMode = false;
      saveItems();
      renderMenu();
      showToast(`Produktlistan uppdaterades (${shared.length} varor).`);
    }
  });
  clearUrlHash();
}

const OFFICIAL_URL = "https://snabbkassan.se/";
const OFFICIAL_SHARE_HOSTS = new Set(["snabbkassan.se", "www.snabbkassan.se", "snabbkassan.github.io"]);

function getShareBaseUrl() {
  if (window.location.protocol === "file:" || OFFICIAL_SHARE_HOSTS.has(window.location.hostname)) {
    return OFFICIAL_URL;
  }
  return window.location.origin + window.location.pathname.replace(/\/index\.html$/, "/");
}

let currentNativeShareUrl = "";

function buildShareUrl(hash, src = "") {
  const query = src ? `?src=${encodeURIComponent(src)}` : "";
  return getShareBaseUrl() + query + hash;
}

// Share Dialog
function openShareDialog() {
  if (items.length === 0) {
    showToast("Lägg till minst en vara innan du delar listan.");
    return;
  }
  const hash = "#lista=" + encodeShareList(items);
  const shareUrl = buildShareUrl(hash);
  const qrShareUrl = buildShareUrl(hash, "qr");
  currentNativeShareUrl = buildShareUrl(hash, "share");
  shareUrlInput.value = shareUrl;
  shareErrorEl.hidden = true;

  const svg = generateQrSvg(qrShareUrl);
  if (svg) {
    qrBoxEl.replaceChildren(svg);
    qrBoxEl.hidden = false;
    qrCaptionEl.textContent = "Skanna QR-koden med mobilkameran för att öppna samma sortiment.";
  } else {
    qrBoxEl.replaceChildren();
    qrBoxEl.hidden = true;
    qrCaptionEl.textContent = "Listan är för stor för QR-kod. Använd Kopiera länk nedan.";
  }

  shareDialog.showModal();
  trackEvent("dela/oppna");
}

document.getElementById("open-share-btn").addEventListener("click", openShareDialog);
nativeShareBtn.addEventListener("click", async () => {
  shareErrorEl.hidden = true;
  try {
    const shareData = { title: "Snabbkassan – sortiment", url: currentNativeShareUrl || shareUrlInput.value };
    if (!canUseNativeShare() || (navigator.canShare && !navigator.canShare(shareData))) {
      shareErrorEl.textContent = "Delning är inte tillgänglig här. Kopiera länken i stället.";
      shareErrorEl.hidden = false;
      return;
    }
    trackEvent("dela/systemmeny");
    await navigator.share(shareData);
  } catch (error) {
    if (error.name !== "AbortError") {
      shareErrorEl.textContent = "Kunde inte dela länken. Prova att kopiera den i stället.";
      shareErrorEl.hidden = false;
    }
  }
});
document.getElementById("close-share-btn").addEventListener("click", () => shareDialog.close());
document.getElementById("close-share-x").addEventListener("click", () => shareDialog.close());
document.getElementById("bookmark-help-btn").addEventListener("click", () => document.getElementById("bookmark-dialog").showModal());
document.getElementById("install-share-btn").addEventListener("click", () => {
  installDialog.close();
  openShareDialog();
});
document.getElementById("share-install-btn").addEventListener("click", () => {
  shareDialog.close();
  installBtn.click();
});
shareDialog.addEventListener("close", () => {
  shareDialog.returnValue = "";
});

// Copy button logic (Invoker Commands + click fallback + Async Clipboard + legacyCopy fallback)
const copyTimers = new WeakMap();
let lastCopyMessage = "";

function legacyCopy(text) {
  const previousFocus = document.activeElement;
  const field = Object.assign(document.createElement("textarea"), { value: text });
  field.setAttribute("readonly", "");
  field.style.cssText = "position:fixed;inset-block-start:0;opacity:0";
  document.body.append(field);
  field.select();
  try {
    return document.execCommand("copy");
  } finally {
    field.remove();
    previousFocus?.focus({ preventScroll: true });
  }
}

function reportCopy(button, ok) {
  const tip = button.nextElementSibling;
  clearTimeout(copyTimers.get(button));
  button.removeAttribute("data-copied");
  button.removeAttribute("data-failed");

  let message = ok ? "Kopierad!" : "Kunde inte kopiera";
  if (message === lastCopyMessage) message += "\u00A0";
  lastCopyMessage = message;

  tip.textContent = "";
  void button.offsetWidth;
  button.setAttribute(ok ? "data-copied" : "data-failed", "");
  requestAnimationFrame(() => {
    tip.textContent = message;
  });

  copyTimers.set(button, setTimeout(() => {
    button.removeAttribute("data-copied");
    button.removeAttribute("data-failed");
    tip.textContent = "";
  }, 2000));
}

async function performCopy(button, target) {
  const text = target.matches("input, textarea") ? target.value : target.innerText.trim();
  if (!text) return;
  trackEvent("dela/kopiera");
  try {
    await navigator.clipboard.writeText(text);
    reportCopy(button, true);
  } catch (err) {
    if (legacyCopy(text)) {
      reportCopy(button, true);
    } else {
      reportCopy(button, false);
    }
  }
}

if ("CommandEvent" in window) {
  document.addEventListener("command", (event) => {
    if (event.command === "--copy") {
      performCopy(event.source, event.target);
    }
  }, true);
} else {
  document.addEventListener("click", (event) => {
    if (event.defaultPrevented) return;
    const button = event.target.closest('button[command="--copy"]');
    if (!button) return;
    const target = document.getElementById(button.getAttribute("commandfor"));
    if (target) performCopy(button, target);
  });
}

// PWA Install / Home screen guide
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
});

installBtn.addEventListener("click", async () => {
  trackEvent("app/spara-oppna");
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt();
    try {
      const choice = await deferredInstallPrompt.userChoice;
      if (choice?.outcome === "accepted") trackEvent("app/install-ja");
      else if (choice?.outcome === "dismissed") trackEvent("app/install-nej");
    } catch (e) {}
    deferredInstallPrompt = null;
    return;
  }
  installDialog.showModal();
});

document.getElementById("close-install-btn").addEventListener("click", () => installDialog.close());
document.getElementById("close-install-x").addEventListener("click", () => installDialog.close());
installDialog.addEventListener("close", () => {
  installDialog.returnValue = "";
});

window.addEventListener("hashchange", () => handleIncomingShareHash(false));

// Initial render & share link check
renderMenu();
handleIncomingShareHash(true);
