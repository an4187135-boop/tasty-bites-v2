"use strict";

/* ==========================================================================
   Fine Dine — Unified Customer & Owner/Kitchen Application
   Structured into small sections for effortless Termux maintenance.
   ========================================================================== */

/* ---------- 1. SHARED UTILITIES & CONSTANTS ---------- */
const $ = (id) => document.getElementById(id);

const esc = (s) =>
  String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));

const fmt = (n) => "₹" + (Math.round((Number(n) || 0) * 100) / 100).toString();
const digitsOnly = (s) => String(s || "").replace(/\D/g, "");

function normalizePhone(s) {
  let d = digitsOnly(s);
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return d;
}

function waPhone(s) {
  const d = digitsOnly(s);
  if (!d) return "";
  if (d.length === 10) return "91" + d;
  return d;
}

function dishKey(name) {
  return String(name || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "") || "dish";
}

function showToast(msg) {
  const el = $("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove("show"), 2600);
}

function copyText(text, okMsg) {
  const done = () => showToast(okMsg || "Copied");
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done).catch(done);
  } else {
    done();
  }
}

function sums(items) {
  const sub = items.reduce((s, i) => s + Number(i.price || 0) * Number(i.qty || 0), 0);
  const gst = Math.round(sub * FINE_DINE_CONFIG.gstRate * 100) / 100;
  return { sub, gst, total: Math.round((sub + gst) * 100) / 100 };
}

function itemLabel(it) {
  return it.variant && it.variant !== "Regular" && it.variant !== "Standard"
    ? `${it.name} · ${it.variant}`
    : it.name;
}

function itemSub(it) {
  const bits = [];
  if (it.spice) bits.push(it.spice);
  (it.addons || []).forEach((a) => bits.push(`${a.label} +${fmt(a.price)}`));
  if (it.note) bits.push(`“${it.note}”`);
  return bits.join(" · ");
}

function fmtTime(ts) {
  try {
    return new Date(ts).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });
  } catch (e) {
    return "";
  }
}

function fmtDateTime(ts) {
  try {
    return new Date(ts).toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit"
    });
  } catch (e) {
    return "";
  }
}

function todayStartIST() {
  const now = new Date();
  const ist = new Date(now.getTime() + (330 + now.getTimezoneOffset()) * 60000);
  ist.setHours(0, 0, 0, 0);
  return ist.getTime() - (330 + now.getTimezoneOffset()) * 60000;
}

function mergedItems(orders) {
  const map = {};
  orders.forEach((o) => {
    (o.items || []).forEach((it) => {
      const addonsKey = (it.addons || []).map((a) => a.label).sort().join(",");
      const k = [it.name, it.variant || "", addonsKey, it.spice || "", it.note || ""].join("|");
      if (!map[k]) {
        map[k] = {
          name: it.name,
          variant: it.variant || "",
          price: Number(it.price) || 0,
          qty: 0,
          addons: it.addons || [],
          spice: it.spice || "",
          note: it.note || ""
        };
      }
      map[k].qty += Number(it.qty) || 0;
    });
  });
  return Object.values(map);
}

const STATUS_LABEL = {
  placed: "New order",
  accepted: "Cooking",
  ready: "Ready",
  served: "Served",
  completed: "Completed"
};

const STATUS_ORDER = { placed: 0, accepted: 1, ready: 2, served: 3, completed: 4 };

function tableStatus(orders) {
  let best = "served";
  let bestRank = 3;
  orders.forEach((o) => {
    const r = STATUS_ORDER[o.status] == null ? 3 : STATUS_ORDER[o.status];
    if (r < bestRank) {
      bestRank = r;
      best = o.status;
    }
  });
  return best;
}

function openSheet(html) {
  $("sheet").innerHTML = html;
  $("sheetBack").classList.add("open");
}

function closeSheet() {
  $("sheetBack").classList.remove("open");
}

if ($("sheetBack")) {
  $("sheetBack").addEventListener("click", (e) => {
    if (e.target === $("sheetBack")) closeSheet();
  });
}

function bindConnectionPill(db) {
  db.ref(".info/connected").on("value", (s) => {
    const pill = $("connPill");
    if (!pill) return;
    if (s.val()) {
      pill.textContent = "Live";
      pill.classList.add("live");
      pill.classList.remove("offline");
    } else {
      pill.textContent = "Offline";
      pill.classList.remove("live");
      pill.classList.add("offline");
    }
  });
}

/* ---------- 2. EXPANDED FINE DINE STARTER MENU & ADDONS ---------- */
const ADDONS = {
  butter: { label: "Extra Herb Butter", price: 25 },
  cheese: { label: "Extra Aged Cheese", price: 35 },
  raita: { label: "Mint Boondi Raita", price: 30 },
  chutney: { label: "Signature Chutney Trio", price: 20 },
  sambar: { label: "Ghee Sambar", price: 25 },
  icecream: { label: "Vanilla Bean Scoop", price: 45 }
};

const CAT_ICON = {
  Starters: "🥗",
  "Chef's Mains": "🍛",
  "Breads & Rice": "🍚",
  "South Indian Signatures": "🥞",
  Beverages: "☕",
  Desserts: "🍨"
};

const FINE_DINE_MENU = [
  {
    id: "paneer_tikka_angara",
    name: "Smoked Paneer Tikka Angara",
    category: "Starters",
    desc: "Char-grilled cottage cheese marinated in Kashmiri chilli, yoghurt, and kasuri methi.",
    veg: true,
    spice: true,
    addons: ["chutney", "cheese"],
    variants: [{ label: "6 pcs", price: 240 }, { label: "10 pcs", price: 360 }],
    available: true,
    sortOrder: 1
  },
  {
    id: "crispy_lotus_stem",
    name: "Honey Chilli Lotus Stem",
    category: "Starters",
    desc: "Crisp lotus stem tossed in roasted sesame, spring onion, and glazed wildflower honey.",
    veg: true,
    spice: true,
    addons: ["chutney"],
    variants: [{ label: "Plate", price: 220 }],
    available: true,
    sortOrder: 2
  },
  {
    id: "murgh_malai_kebab",
    name: "Saffron Murgh Malai Kebab",
    category: "Starters",
    desc: "Succulent chicken morsels in cardamom cream marinade roasted over glowing embers.",
    veg: false,
    spice: true,
    addons: ["chutney", "butter"],
    variants: [{ label: "6 pcs", price: 290 }, { label: "10 pcs", price: 430 }],
    available: true,
    sortOrder: 3
  },
  {
    id: "dal_makhani_reserve",
    name: "24-Hour Dal Makhani Reserve",
    category: "Chef's Mains",
    desc: "Slow-simmered black urad lentils finished with cultured white butter and smoked cream.",
    veg: true,
    spice: true,
    addons: ["butter"],
    variants: [{ label: "Half", price: 210 }, { label: "Full", price: 320 }],
    available: true,
    sortOrder: 4
  },
  {
    id: "paneer_lababdar",
    name: "Royal Paneer Lababdar",
    category: "Chef's Mains",
    desc: "Velvety heirloom tomato & cashew gravy infused with roasted cumin and ginger juliennes.",
    veg: true,
    spice: true,
    addons: ["butter", "cheese"],
    variants: [{ label: "Half", price: 220 }, { label: "Full", price: 340 }],
    available: true,
    sortOrder: 5
  },
  {
    id: "butter_chicken_classic",
    name: "Old Delhi Butter Chicken",
    category: "Chef's Mains",
    desc: "Tandoor-charred tikka simmered in silky makhani reduction with fenugreek aroma.",
    veg: false,
    spice: true,
    addons: ["butter"],
    variants: [{ label: "Half", price: 260 }, { label: "Full", price: 410 }],
    available: true,
    sortOrder: 6
  },
  {
    id: "ghee_roast_masala_dosa",
    name: "Ghee Roast Masala Dosa",
    category: "South Indian Signatures",
    desc: "Golden fermented crepe glazed in clarified A2 ghee with spiced potato and 3 chutneys.",
    veg: true,
    spice: true,
    addons: ["chutney", "sambar", "cheese"],
    variants: [{ label: "Half", price: 110 }, { label: "Full", price: 160 }],
    available: true,
    sortOrder: 7
  },
  {
    id: "truffle_garlic_naan",
    name: "Roasted Garlic & Herb Naan",
    category: "Breads & Rice",
    desc: "Blistered tandoori flatbread brushed with roasted garlic butter and sea salt.",
    veg: true,
    spice: false,
    addons: ["butter"],
    variants: [{ label: "Single", price: 75 }, { label: "Basket (2)", price: 140 }],
    available: true,
    sortOrder: 8
  },
  {
    id: "subz_dum_biryani",
    name: "Awadhi Subz Dum Biryani",
    category: "Breads & Rice",
    desc: "Long-grain aged basmati layered with saffron, mint, crisp shallots, and burhani raita.",
    veg: true,
    spice: true,
    addons: ["raita"],
    variants: [{ label: "Half", price: 210 }, { label: "Full", price: 320 }],
    available: true,
    sortOrder: 9
  },
  {
    id: "hyderabadi_chicken_biryani",
    name: "Hyderabadi Chicken Dum Biryani",
    category: "Breads & Rice",
    desc: "Slow-sealed dum biryani with aromatic whole spices, tender chicken, and cooling raita.",
    veg: false,
    spice: true,
    addons: ["raita"],
    variants: [{ label: "Half", price: 250 }, { label: "Full", price: 380 }],
    available: true,
    sortOrder: 10
  },
  {
    id: "filter_coffee",
    name: "Filter Coffee",
    category: "Beverages",
    desc: "Single-estate Chikmagalur decoction frothed with velvety farm milk in brass dabarah.",
    veg: true,
    spice: false,
    addons: [],
    variants: [{ label: "Cup", price: 55 }],
    available: true,
    sortOrder: 11
  },
  {
    id: "kesar_badam_lassi",
    name: "Kesar Pistachio Lassi",
    category: "Beverages",
    desc: "Churned thick curd infused with Pampore saffron strands and toasted pistachios.",
    veg: true,
    spice: false,
    addons: [],
    variants: [{ label: "Tall Glass", price: 110 }],
    available: true,
    sortOrder: 12
  },
  {
    id: "mint_cucumber_cooler",
    name: "Garden Mint & Lime Cooler",
    category: "Beverages",
    desc: "Crushed garden mint, gondhoraj lime zest, and sparkling tonic over crystal ice.",
    veg: true,
    spice: false,
    addons: [],
    variants: [{ label: "Glass", price: 120 }],
    available: true,
    sortOrder: 13
  },
  {
    id: "warm_gulab_jamun",
    name: "Saffron Gulab Jamun",
    category: "Desserts",
    desc: "Melt-in-mouth khoya dumplings poached in warm cardamom-rose blossom syrup.",
    veg: true,
    spice: false,
    addons: ["icecream"],
    variants: [{ label: "2 pcs", price: 110 }],
    available: true,
    sortOrder: 14
  },
  {
    id: "rasmalai_tiramisu",
    name: "Cardamom Rasmalai Tres Leches",
    category: "Desserts",
    desc: "Sponge soaked in saffron-pistachio milk cream topped with whipped mascarpone.",
    veg: true,
    spice: false,
    addons: ["icecream"],
    variants: [{ label: "Slice", price: 185 }],
    available: true,
    sortOrder: 15
  }
];

function normalizeMenuData(raw) {
  if (!raw) return [];
  const list = [];
  const pushDish = (d, key, idx) => {
    if (!d || typeof d !== "object" || !d.name) return;
    const variants = Array.isArray(d.variants) && d.variants.length
      ? d.variants.map((v) => ({ label: String(v.label || "Regular"), price: Number(v.price) || 0 }))
      : [{ label: "Regular", price: Number(d.price) || 0 }];
    list.push({
      id: d.id || key || dishKey(d.name),
      name: String(d.name),
      category: String(d.category || d.cat || "Specials"),
      desc: String(d.desc || ""),
      veg: d.veg !== false,
      spice: !!d.spice,
      addons: Array.isArray(d.addons) ? d.addons.filter((a) => ADDONS[a]) : [],
      variants: variants,
      photo: String(d.photo || ""),
      available: d.available !== false,
      sortOrder: Number.isFinite(Number(d.sortOrder)) ? Number(d.sortOrder) : idx + 100
    });
  };

  if (Array.isArray(raw)) {
    raw.forEach((entry, idx) => {
      if (entry && Array.isArray(entry.items)) {
        entry.items.forEach((sub, j) => pushDish({ ...sub, category: entry.cat || entry.category }, null, idx * 20 + j));
      } else {
        pushDish(entry, null, idx);
      }
    });
  } else if (typeof raw === "object") {
    Object.keys(raw).forEach((k, idx) => pushDish(raw[k], k, idx));
  }

  return list.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
}

function menuToDbMap(dishes) {
  const obj = {};
  dishes.forEach((d, idx) => {
    const id = d.id || dishKey(d.name);
    obj[id] = {
      id: id,
      name: d.name,
      category: d.category,
      desc: d.desc || "",
      veg: d.veg !== false,
      spice: !!d.spice,
      addons: d.addons || [],
      variants: d.variants || [],
      photo: d.photo || "",
      available: d.available !== false,
      sortOrder: Number.isFinite(Number(d.sortOrder)) ? Number(d.sortOrder) : idx + 1
    };
  });
  return obj;
}

/* ---------- 3. LOCATION ORDERING (GEOFENCE) ---------- */
function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function getCurrentCoords() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("GPS location is not supported on this browser."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy }),
      (err) => {
        const msg = err.code === 1
          ? "Location permission denied. Allow location access in browser settings and retry."
          : "Unable to read GPS signal. Turn on device Location and try again.";
        reject(new Error(msg));
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  });
}

/* ---------- 4. DEFAULT SETTINGS ---------- */
function fmtDist(m) {
  const n = Math.round(Number(m) || 0);
  return n >= 1000 ? `${(n / 1000).toFixed(2)} km` : `${n} m`;
}

function parseSettings(raw) {
  const v = raw || {};
  const g = v.geofence || {};
  const dg = FINE_DINE_CONFIG.defaultGeofence || {};
  const hasCoords = Number(g.lat) && Number(g.lng);
  const radiusKm =
    g.radiusKm != null
      ? Math.max(0.05, Number(g.radiusKm) || dg.radiusKm || 3)
      : g.radiusM != null
        ? Math.max(0.05, (Number(g.radiusM) || 3000) / 1000)
        : dg.radiusKm || 3;
  return {
    name: v.name || FINE_DINE_CONFIG.brandName,
    subtitle: v.subtitle || FINE_DINE_CONFIG.brandTagline,
    wifi: v.wifi || "",
    upiId: v.upiId || "",
    offer: v.offer || "",
    soldOut: v.soldOut || {},
    geofence: {
      enabled: g.enabled !== undefined ? !!g.enabled : dg.enabled !== false,
      lat: hasCoords ? Number(g.lat) : Number(dg.lat) || 0,
      lng: hasCoords ? Number(g.lng) : Number(dg.lng) || 0,
      address: String(g.address || v.address || dg.address || "").trim(),
      radiusKm: Math.round(radiusKm * 100) / 100,
      radiusM: Math.round(radiusKm * 1000),
      allowTakeawayOutside: g.allowTakeawayOutside !== undefined ? !!g.allowTakeawayOutside : !!dg.allowTakeawayOutside
    }
  };
}

/* ==========================================================================
   5. CUSTOMER APPLICATION (index.html)
   ========================================================================== */
function initCustomerApp() {
  const { auth, db } = initFineDineFirebase("fineDineCustomer");
  if (!auth || !db) {
    showToast("Firebase failed to load. Check connection.");
    return;
  }

  const params = new URLSearchParams(location.search);
  const rawTable = (params.get("table") || params.get("t") || "").toUpperCase();
  const isTakeaway = rawTable === "TAKEAWAY";
  const isValidTable = FINE_DINE_CONFIG.tables.includes(rawTable) || isTakeaway;

  let settings = parseSettings(null);
  let menuItems = FINE_DINE_MENU.slice();
  let cart = {};
  let cartMode = isTakeaway ? "takeaway" : "dine-in";
  let menuQuery = "";
  let menuCat = "All";
  let menuVegOnly = false;
  let lastActive = [];
  let lastOrderId = null;
  let lastPhone = "";
  let lastName = "";
  let myLoyalty = null;
  let loyaltyRefPath = null;
  let locState = { status: "idle", distanceM: null, lat: null, lng: null, message: "" };
  let appStarted = false;

  const isDishSoldOut = (dish) =>
    dish.available === false ||
    !!(settings.soldOut && (settings.soldOut[dish.name] || settings.soldOut[dish.id] || settings.soldOut[dishKey(dish.name)]));

  function showCustomerView(id) {
    ["view-landing", "view-customer"].forEach((v) => $(v).classList.toggle("hidden", v !== id));
  }

  function renderLandingTables() {
    $("tableGrid").innerHTML = FINE_DINE_CONFIG.tables
      .map((t) => `<a class="table-tile" href="?table=${t}"><strong>${t}</strong><span>Scan / Order</span></a>`)
      .join("");
  }

  function geofenceActive() {
    const g = settings.geofence;
    return !!(g.enabled && g.lat && g.lng);
  }

  function requiresLocationForMode(mode) {
    if (!geofenceActive()) return false;
    if (mode === "takeaway" && settings.geofence.allowTakeawayOutside) return false;
    return true;
  }

  function renderLocationBanner() {
    const el = $("locBanner");
    if (!geofenceActive()) {
      el.classList.add("hidden");
      return;
    }
    el.classList.remove("hidden", "ok", "warn", "bad");
    const g = settings.geofence;
    const rKm = g.radiusKm;
    const addrHint = g.address ? ` (${esc(g.address)})` : "";
    if (isTakeaway && g.allowTakeawayOutside) {
      el.classList.add("ok");
      el.innerHTML = `<span>📍 Takeaway active — order from anywhere</span>`;
      return;
    }
    if (locState.status === "verified") {
      el.classList.add("ok");
      el.innerHTML = `<span>📍 Location verified (${fmtDist(locState.distanceM)} from ${esc(settings.name)})</span><button class="btn secondary sm" id="recheckLocBtn">Recheck</button>`;
    } else if (locState.status === "outside") {
      el.classList.add("bad");
      const tkBtn = g.allowTakeawayOutside
        ? `<a class="btn green sm" href="?table=TAKEAWAY">Takeaway</a>`
        : "";
      el.innerHTML = `<span>📍 You are ${fmtDist(locState.distanceM)} away — ordering blocked outside ${rKm} km${addrHint}</span><div style="display:flex;gap:6px;flex:none;">${tkBtn}<button class="btn sm" id="recheckLocBtn">Retry GPS</button></div>`;
    } else if (locState.status === "checking") {
      el.classList.add("warn");
      el.innerHTML = `<span>📍 Checking your GPS distance (within ${rKm} km required)…</span>`;
    } else if (locState.status === "error") {
      el.classList.add("bad");
      el.innerHTML = `<span>📍 ${esc(locState.message)}</span><button class="btn sm" id="recheckLocBtn">Allow GPS</button>`;
    } else {
      el.classList.add("warn");
      el.innerHTML = `<span>📍 Verify GPS is within ${rKm} km of ${esc(settings.name)}${addrHint} to order</span><button class="btn green sm" id="recheckLocBtn">Verify Location</button>`;
    }
    const btn = $("recheckLocBtn");
    if (btn) btn.addEventListener("click", checkCustomerLocation);
  }

  function renderCartLocationBox() {
    const box = $("coLocBox");
    if (!box) return;
    if (!requiresLocationForMode(cartMode)) {
      box.classList.add("hidden");
      return;
    }
    const g = settings.geofence;
    const placeLabel = g.address ? esc(g.address) : esc(settings.name);
    box.classList.remove("hidden", "ok", "warn", "bad");
    if (locState.status === "verified") {
      box.classList.add("ok");
      box.innerHTML = `<span>📍 GPS verified: ${fmtDist(locState.distanceM)} from ${placeLabel} (within ${g.radiusKm} km)</span><button class="btn secondary sm" id="coLocBtn" type="button">Recheck</button>`;
    } else if (locState.status === "outside") {
      box.classList.add("bad");
      box.innerHTML = `<span>📍 You are ${fmtDist(locState.distanceM)} away — ordering allowed only within ${g.radiusKm} km of ${placeLabel}</span><button class="btn sm" id="coLocBtn" type="button">Retry GPS</button>`;
    } else if (locState.status === "checking") {
      box.classList.add("warn");
      box.innerHTML = `<span>📍 Checking your GPS location (within ${g.radiusKm} km required)…</span>`;
    } else if (locState.status === "error") {
      box.classList.add("bad");
      box.innerHTML = `<span>📍 ${esc(locState.message)}</span><button class="btn sm" id="coLocBtn" type="button">Allow GPS</button>`;
    } else {
      box.classList.add("warn");
      box.innerHTML = `<span>📍 Location required: within ${g.radiusKm} km of ${placeLabel}</span><button class="btn green sm" id="coLocBtn" type="button">Share GPS</button>`;
    }
    const b = $("coLocBtn");
    if (b) b.addEventListener("click", checkCustomerLocation);
  }

  function checkCustomerLocation() {
    if (!geofenceActive()) return Promise.resolve(true);
    locState = { ...locState, status: "checking" };
    renderLocationBanner();
    renderCartLocationBox();
    return getCurrentCoords()
      .then((pos) => {
        const dist = haversineMeters(pos.lat, pos.lng, settings.geofence.lat, settings.geofence.lng);
        const inside = dist <= settings.geofence.radiusM;
        locState = {
          status: inside ? "verified" : "outside",
          distanceM: dist,
          lat: pos.lat,
          lng: pos.lng,
          message: ""
        };
        renderLocationBanner();
        renderCartLocationBox();
        return inside;
      })
      .catch((err) => {
        locState = { status: "error", distanceM: null, lat: null, lng: null, message: err.message };
        renderLocationBanner();
        renderCartLocationBox();
        return false;
      });
  }

  function applySettings() {
    $("brandName").textContent = settings.name;
    $("subtitle").textContent = settings.subtitle;
    if ($("landingTitle")) $("landingTitle").textContent = `Welcome to ${settings.name}`;
    const ob = $("offerBanner");
    if (settings.offer) {
      ob.innerHTML = `<b>Chef's Offer Today</b>${esc(settings.offer)}`;
      ob.classList.remove("hidden");
    } else {
      ob.classList.add("hidden");
    }
    const wb = $("wifiBox");
    if (settings.wifi) {
      $("wifiText").textContent = `Password: ${settings.wifi}`;
      wb.classList.remove("hidden");
    } else {
      wb.classList.add("hidden");
    }
    if (isValidTable) {
      if (geofenceActive() && locState.lat && locState.lng) {
        const dist = haversineMeters(locState.lat, locState.lng, settings.geofence.lat, settings.geofence.lng);
        locState = {
          ...locState,
          status: dist <= settings.geofence.radiusM ? "verified" : "outside",
          distanceM: dist
        };
      }
      renderLocationBanner();
      if (geofenceActive() && locState.status === "idle" && requiresLocationForMode(cartMode)) {
        checkCustomerLocation();
      }
      renderMenu();
      renderMyOrderCard();
    }
  }

  /* ---- Cart Helpers ---- */
  function cartKey(name, variant, addons, spice, note) {
    const a = (addons || []).map((x) => x.label).sort().join(",");
    return [name, variant, a, spice || "", note || ""].join("|");
  }
  const cartLines = () => Object.keys(cart).map((k) => ({ ...cart[k], key: k }));
  const cartCount = () => cartLines().reduce((s, l) => s + l.qty, 0);

  function renderCartBar() {
    const n = cartCount();
    if (!n) {
      $("cartbar").style.display = "none";
      return;
    }
    const s = sums(cartLines());
    $("cartTotal").textContent = fmt(s.total);
    $("cartMeta").textContent = `${n} ${n === 1 ? "item" : "items"} · incl. GST ${fmt(s.gst)}`;
    $("cartbar").style.display = "block";
  }

  /* ---- Menu Rendering ---- */
  function renderMenu() {
    const visibleDishes = menuItems.filter((d) => !isDishSoldOut(d));
    const cats = ["All"];
    visibleDishes.forEach((d) => {
      if (!cats.includes(d.category)) cats.push(d.category);
    });
    if (menuCat !== "All" && !cats.includes(menuCat)) menuCat = "All";

    $("catTabs").innerHTML =
      cats.map((c) => `<button data-cat="${esc(c)}" class="${menuCat === c ? "active" : ""}">${esc(c)}</button>`).join("") +
      `<button id="vegFilter" class="veg-on${menuVegOnly ? " active" : ""}">Veg Only</button>`;

    $("catTabs").querySelectorAll("[data-cat]").forEach((b) =>
      b.addEventListener("click", () => {
        menuCat = b.getAttribute("data-cat");
        renderMenu();
      })
    );
    $("vegFilter").addEventListener("click", () => {
      menuVegOnly = !menuVegOnly;
      renderMenu();
    });

    const q = menuQuery.trim().toLowerCase();
    const filtered = visibleDishes.filter((d) => {
      if (menuCat !== "All" && d.category !== menuCat) return false;
      if (menuVegOnly && !d.veg) return false;
      if (q && !d.name.toLowerCase().includes(q) && !d.desc.toLowerCase().includes(q) && !d.category.toLowerCase().includes(q)) return false;
      return true;
    });

    if (!filtered.length) {
      $("menuList").innerHTML = `<div class="empty">No dishes match your filter. Try clearing the search or category.</div>`;
      renderCartBar();
      return;
    }

    $("menuList").innerHTML = filtered
      .map((dish) => {
        const minPrice = Math.min(...dish.variants.map((v) => v.price));
        const inCart = cartLines().filter((l) => l.name === dish.name).reduce((s, l) => s + l.qty, 0);
        const thumb = dish.photo
          ? `<img src="${esc(dish.photo)}" alt="${esc(dish.name)}" loading="lazy">`
          : `<span>${CAT_ICON[dish.category] || "🍽️"}</span>`;
        const varText = dish.variants.length > 1
          ? " · " + dish.variants.map((v) => `${esc(v.label)} ${fmt(v.price)}`).join(" / ")
          : "";
        return `
          <article class="card dishcard">
            <div class="dish-thumb">${thumb}</div>
            <div class="dish-body">
              <div>
                <div class="dish-head">
                  <span class="veg${dish.veg ? "" : " nonveg"}"></span>
                  <div class="dish-name">${esc(dish.name)}</div>
                </div>
                <div class="desc">${esc(dish.desc)}</div>
              </div>
              <div class="price-row">
                <span class="from"><b>${fmt(minPrice)}</b>${varText}</span>
                <div style="display:flex;align-items:center;gap:6px;">
                  ${inCart > 0 ? `<span class="incart">×${inCart}</span>` : ""}
                  <button class="addbtn" data-dish-id="${esc(dish.id)}">ADD</button>
                </div>
              </div>
            </div>
          </article>`;
      })
      .join("");

    $("menuList").querySelectorAll("[data-dish-id]").forEach((b) =>
      b.addEventListener("click", () => openCustomise(b.getAttribute("data-dish-id")))
    );
    renderCartBar();
  }

  /* ---- Dish Customisation Sheet ---- */
  let sheetState = null;
  function openCustomise(dishId) {
    const dish = menuItems.find((d) => d.id === dishId);
    if (!dish) return;
    sheetState = { dish, variant: 0, addons: {}, spice: dish.spice ? "Medium" : "", qty: 1, note: "" };
    renderCustomiseSheet();
  }

  function renderCustomiseSheet() {
    const { dish, variant, addons, spice, qty, note } = sheetState;
    let html = `<h3>${esc(dish.name)}</h3><div class="dish-price">${esc(dish.desc)}</div>`;
    html += `<div class="opt-group"><div class="lbl">${dish.variants.length > 1 ? "Portion / Size" : "Price"}</div>` +
      dish.variants
        .map((v, i) => `<span class="opt-pill${variant === i ? " sel" : ""}" data-var="${i}">${esc(v.label)} · ${fmt(v.price)}</span>`)
        .join("") +
      `</div>`;

    if (dish.addons.length) {
      html += `<div class="opt-group"><div class="lbl">Add-ons</div>` +
        dish.addons
          .map((a) => {
            const ad = ADDONS[a];
            return `<label class="opt-check"><span>${esc(ad.label)} <span style="color:var(--muted);">+${fmt(ad.price)}</span></span>` +
              `<input type="checkbox" data-addon="${esc(a)}"${addons[a] ? " checked" : ""}></label>`;
          })
          .join("") +
        `</div>`;
    }

    if (dish.spice) {
      html += `<div class="opt-group"><div class="lbl">Spice Preference</div>` +
        ["Mild", "Medium", "Spicy"]
          .map((s) => `<span class="opt-pill${spice === s ? " sel" : ""}" data-spice="${s}">${s}</span>`)
          .join("") +
        `</div>`;
    }

    html += `
      <div class="opt-group">
        <div class="lbl">Kitchen Note (Optional)</div>
        <input class="field" id="sheetNote" type="text" placeholder="e.g. less oil, no garlic, extra crisp" value="${esc(note)}" style="margin-bottom:0;">
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:16px;gap:10px;">
        <div class="stepper">
          <button id="sheetDec">−</button>
          <span class="qty" id="sheetQty">${qty}</span>
          <button id="sheetInc">+</button>
        </div>
        <button class="btn" id="sheetAdd" style="flex:1;">Add to Cart · <span id="sheetPrice"></span></button>
      </div>`;

    openSheet(html);

    const updPrice = () => {
      const v = dish.variants[sheetState.variant];
      let unit = v.price;
      Object.keys(sheetState.addons).forEach((k) => {
        if (sheetState.addons[k] && ADDONS[k]) unit += ADDONS[k].price;
      });
      $("sheetPrice").textContent = fmt(unit * sheetState.qty);
    };

    $("sheet").querySelectorAll("[data-var]").forEach((b) =>
      b.addEventListener("click", () => {
        sheetState.variant = Number(b.getAttribute("data-var"));
        renderCustomiseSheet();
      })
    );
    $("sheet").querySelectorAll("[data-spice]").forEach((b) =>
      b.addEventListener("click", () => {
        sheetState.spice = b.getAttribute("data-spice");
        renderCustomiseSheet();
      })
    );
    $("sheet").querySelectorAll("[data-addon]").forEach((c) =>
      c.addEventListener("change", () => {
        sheetState.addons[c.getAttribute("data-addon")] = c.checked;
        updPrice();
      })
    );
    $("sheetNote").addEventListener("input", (e) => {
      sheetState.note = e.target.value;
    });
    $("sheetDec").addEventListener("click", () => {
      if (sheetState.qty > 1) {
        sheetState.qty--;
        $("sheetQty").textContent = sheetState.qty;
        updPrice();
      }
    });
    $("sheetInc").addEventListener("click", () => {
      sheetState.qty++;
      $("sheetQty").textContent = sheetState.qty;
      updPrice();
    });
    $("sheetAdd").addEventListener("click", () => {
      const v = dish.variants[sheetState.variant];
      const selectedAddons = Object.keys(sheetState.addons)
        .filter((a) => sheetState.addons[a] && ADDONS[a])
        .map((a) => ({ label: ADDONS[a].label, price: ADDONS[a].price }));
      const unit = v.price + selectedAddons.reduce((s, a) => s + a.price, 0);
      const itemNote = (sheetState.note || "").trim();
      const k = cartKey(dish.name, v.label, selectedAddons, sheetState.spice, itemNote);
      if (cart[k]) cart[k].qty += sheetState.qty;
      else {
        cart[k] = {
          name: dish.name,
          variant: v.label,
          price: unit,
          qty: sheetState.qty,
          addons: selectedAddons,
          spice: sheetState.spice,
          note: itemNote
        };
      }
      closeSheet();
      renderMenu();
      showToast(`${dish.name} added to cart`);
    });
    updPrice();
  }

  /* ---- Cart Sheet & Order Placement ---- */
  function openCartSheet() {
    const lines = cartLines();
    if (!lines.length) return;
    const s = sums(lines);
    let html = `<h3>Your Cart</h3><div class="note" style="margin-bottom:10px;">${isTakeaway ? "Takeaway Order" : `Table ${esc(rawTable)}`}</div>`;

    lines.forEach((l) => {
      html += `
        <div class="itemline" style="align-items:flex-start;">
          <div>
            <span>${esc(itemLabel(l))} <span class="q">× ${l.qty}</span></span>
            ${itemSub(l) ? `<span class="sub">${esc(itemSub(l))}</span>` : ""}
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            <span class="amt">${fmt(l.price * l.qty)}</span>
            <div class="stepper">
              <button data-cdec="${esc(l.key)}">−</button>
              <span class="qty">${l.qty}</span>
              <button data-cinc="${esc(l.key)}">+</button>
            </div>
          </div>
        </div>`;
    });

    html += `
      <div class="totals">
        <div class="trow"><span>Subtotal</span><span>${fmt(s.sub)}</span></div>
        <div class="trow"><span>GST (5%)</span><span>${fmt(s.gst)}</span></div>
        <div class="trow grand"><span>Total Payable</span><span>${fmt(s.total)}</span></div>
      </div>`;

    if (!isTakeaway) {
      html += `
        <div class="opt-group">
          <div class="lbl">Order Mode</div>
          <span class="opt-pill${cartMode === "dine-in" ? " sel" : ""}" data-mode="dine-in">Dine-in · Table ${esc(rawTable)}</span>
          <span class="opt-pill${cartMode === "takeaway" ? " sel" : ""}" data-mode="takeaway">Takeaway</span>
        </div>`;
    }

    html += `
      <label class="lbl-sm">Your Name</label>
      <input class="field" id="coName" type="text" placeholder="Guest name" value="${esc(lastName)}">
      <label class="lbl-sm">Mobile Number (for Loyalty Filter Coffee &amp; WhatsApp Bill)</label>
      <input class="field" id="coPhone" type="tel" inputmode="numeric" placeholder="10-digit mobile number" value="${esc(lastPhone)}">
      <label class="lbl-sm">Order Note (Optional)</label>
      <input class="field" id="coNote" type="text" placeholder="Allergies, serve together, birthday note…" style="margin-bottom:8px;">
      <div id="coLocBox" class="loc-banner hidden" style="margin-bottom:8px;"></div>
      <p class="note" id="coErr" style="color:var(--bad);font-weight:700;"></p>
      <div class="btn-row">
        <button class="btn btn-block" id="placeOrderBtn">Place Order · ${fmt(s.total)}</button>
      </div>
      <p class="note">Additional orders from the same table merge automatically into one combined bill.</p>`;

    openSheet(html);
    renderCartLocationBox();
    if (requiresLocationForMode(cartMode) && locState.status === "idle") {
      checkCustomerLocation();
    }

    $("sheet").querySelectorAll("[data-cinc]").forEach((b) =>
      b.addEventListener("click", () => {
        cart[b.getAttribute("data-cinc")].qty++;
        openCartSheet();
        renderMenu();
      })
    );
    $("sheet").querySelectorAll("[data-cdec]").forEach((b) =>
      b.addEventListener("click", () => {
        const k = b.getAttribute("data-cdec");
        cart[k].qty--;
        if (cart[k].qty <= 0) delete cart[k];
        if (!cartLines().length) {
          closeSheet();
          renderMenu();
        } else {
          openCartSheet();
          renderMenu();
        }
      })
    );
    $("sheet").querySelectorAll("[data-mode]").forEach((b) =>
      b.addEventListener("click", () => {
        cartMode = b.getAttribute("data-mode");
        openCartSheet();
      })
    );
    $("placeOrderBtn").addEventListener("click", placeOrder);
  }

  async function placeOrder() {
    const lines = cartLines();
    if (!lines.length) return;
    const customer = auth.currentUser;
    if (!customer) {
      $("coErr").textContent = "Authentication still connecting. Please wait a second and retry.";
      return;
    }

    const btn = $("placeOrderBtn");
    btn.disabled = true;
    $("coErr").textContent = "";

    if (requiresLocationForMode(cartMode)) {
      btn.textContent = "Verifying table location…";
      const ok = await checkCustomerLocation();
      if (!ok) {
        const g = settings.geofence;
        btn.disabled = false;
        btn.textContent = `Place Order · ${fmt(sums(lines).total)}`;
        $("coErr").textContent = locState.status === "outside"
          ? `You are ${fmtDist(locState.distanceM)} away. Orders are allowed only within ${g.radiusKm} km of ${settings.name}${g.address ? " (" + g.address + ")" : ""}.`
          : locState.message || "Please allow GPS location to confirm you are within range.";
        return;
      }
    }

    const s = sums(lines);
    const phone = normalizePhone($("coPhone").value);
    const custName = ($("coName").value || "").trim();
    const note = ($("coNote").value || "").trim();

    const order = {
      customerUid: customer.uid,
      table: cartMode === "takeaway" ? "TAKEAWAY" : rawTable,
      items: lines.map((l) => {
        const it = { name: l.name, variant: l.variant, price: l.price, qty: l.qty };
        if (l.addons && l.addons.length) it.addons = l.addons;
        if (l.spice) it.spice = l.spice;
        if (l.note) it.note = l.note;
        return it;
      }),
      subtotal: s.sub,
      gst: s.gst,
      total: s.total,
      name: custName,
      phone: phone,
      status: "placed",
      ts: Date.now(),
      mode: cartMode
    };
    if (note) order.note = note;
    if (locState.lat && locState.lng) {
      order.location = { lat: locState.lat, lng: locState.lng, distanceM: locState.distanceM };
    }

    const orderRef = db.ref("orders").push();
    orderRef
      .set(order)
      .then(() => {
        lastOrderId = orderRef.key;
        lastPhone = phone;
        lastName = custName;
        if (cartMode === "takeaway") watchOrderById(orderRef.key);
        try {
          if (phone) localStorage.setItem("fd_phone", phone);
          if (custName) localStorage.setItem("fd_name", custName);
        } catch (e) {}
        saveMyOrder({ id: orderRef.key, table: order.table, total: s.total, ts: order.ts, items: order.items.length, mode: cartMode });
        cart = {};
        closeSheet();
        renderMenu();
        if (phone) loadLoyalty(phone);
        showReviewForm();
        showToast("Order sent to kitchen!");
        window.scrollTo({ top: 0, behavior: "smooth" });
      })
      .catch((err) => {
        btn.disabled = false;
        btn.textContent = `Place Order · ${fmt(s.total)}`;
        $("coErr").textContent = "Could not place order: " + err.message;
      });
  }

  /* ---- Live Tracking & Table Bill ---- */
  function renderMyOrderCard() {
    if (!lastActive.length) {
      $("myOrderBox").classList.add("hidden");
      return;
    }
    const items = mergedItems(lastActive);
    const s = sums(items);
    const st = tableStatus(lastActive);
    const upiRow = settings.upiId
      ? `<div class="btn-row"><a class="btn green btn-block" href="upi://pay?pa=${encodeURIComponent(settings.upiId)}&pn=${encodeURIComponent(settings.name)}&am=${s.total}&cu=INR">Pay ${fmt(s.total)} via UPI App</a></div><p class="note">UPI ID: ${esc(settings.upiId)}</p>`
      : `<p class="note">Pay at your table or counter when ready.</p>`;

    $("myOrderCard").innerHTML = `
      <div class="row1">
        <span class="dish-name">${isTakeaway ? "Takeaway Order" : `Table ${esc(rawTable)} · ${lastActive.length} ${lastActive.length === 1 ? "order" : "orders"} merged`}</span>
        <span class="chip ${st}">${STATUS_LABEL[st]}</span>
      </div>
      ${items
        .map(
          (it) => `<div class="itemline"><span>${esc(itemLabel(it))} <span class="q">× ${it.qty}</span>${
            itemSub(it) ? `<span class="sub">${esc(itemSub(it))}</span>` : ""
          }</span><span class="amt">${fmt(it.price * it.qty)}</span></div>`
        )
        .join("")}
      <div class="totals">
        <div class="trow"><span>Subtotal</span><span>${fmt(s.sub)}</span></div>
        <div class="trow"><span>GST (5%)</span><span>${fmt(s.gst)}</span></div>
        <div class="trow grand"><span>Combined Total</span><span>${fmt(s.total)}</span></div>
      </div>
      ${upiRow}`;
    $("myOrderBox").classList.remove("hidden");
  }

  const TRACK_STAGES = ["Placed", "Accepted", "Cooking", "Ready", "Served"];
  function trackStageIndex(status) {
    if (status === "placed") return 0;
    if (status === "accepted") return 2;
    if (status === "ready") return 3;
    if (status === "served" || status === "completed") return 4;
    return 0;
  }

  function renderTracker(order) {
    const idx = trackStageIndex(order.status);
    const steps = TRACK_STAGES.map((s, i) => {
      const cls = i < idx || (i === idx && order.status === "served") ? " done" : i === idx ? " now" : "";
      return `<div class="tstep${cls}"><div class="dot"></div><div class="tlbl">${s}</div></div>`;
    }).join("");

    $("trackCard").innerHTML = `
      <div class="row1">
        <span class="dish-name">Order #${esc(String(order.id).slice(-4).toUpperCase())}</span>
        <span class="chip ${order.status}">${STATUS_LABEL[order.status]}</span>
      </div>
      <div class="timeline">${steps}</div>
      <div class="tsub">Placed ${fmtTime(order.ts)} · ${fmt(order.total)} · ${order.mode === "takeaway" ? "Takeaway" : `Table ${esc(order.table)}`}</div>`;
    $("trackBox").classList.remove("hidden");
  }

  function watchOrderById(id) {
    db.ref("orders/" + id).on("value", (snap) => {
      const o = snap.val();
      const customer = auth.currentUser;
      if (!o || !customer || o.customerUid !== customer.uid) return;
      o.id = id;
      if (o.status !== "completed") renderTracker(o);
      else $("trackBox").classList.add("hidden");
    });
  }

  function watchMyTable() {
    const customer = auth.currentUser;
    if (!customer) return;
    db.ref("orders")
      .orderByChild("customerUid")
      .equalTo(customer.uid)
      .on("value", (snap) => {
        const all = [];
        snap.forEach((c) => {
          const o = c.val();
          if (o && o.table === rawTable) {
            o.id = c.key;
            all.push(o);
          }
        });
        const active = all.filter((o) => o.status !== "completed");
        lastActive = active;
        renderMyOrderCard();
        const latest = active.slice().sort((a, b) => trackStageIndex(a.status) - trackStageIndex(b.status) || b.ts - a.ts)[0];
        if (latest) renderTracker(latest);
        else $("trackBox").classList.add("hidden");
      });
  }

  /* ---- Call Waiter ---- */
  const CALL_TYPES = ["Water", "Napkins", "Cutlery", "Clean table", "Bill"];
  function renderCallGrid() {
    if (isTakeaway) {
      $("callSection").classList.add("hidden");
      return;
    }
    $("callSection").classList.remove("hidden");
    $("callGrid").innerHTML = CALL_TYPES.map((t) => {
      const last = Number(localStorage.getItem(`fd_req_${rawTable}_${t}`) || 0);
      const left = 60 - Math.floor((Date.now() - last) / 1000);
      const cooling = left > 0;
      return `<button data-call="${esc(t)}"${cooling ? " disabled" : ""}>${cooling ? `${t} · ${left}s` : t}</button>`;
    }).join("");

    $("callGrid").querySelectorAll("[data-call]").forEach((b) =>
      b.addEventListener("click", () => {
        const type = b.getAttribute("data-call");
        b.disabled = true;
        b.classList.add("calling");
        b.textContent = "Alerting…";
        db.ref("requests")
          .push({ table: rawTable, type: type, status: "open", ts: Date.now() })
          .then(() => {
            try { localStorage.setItem(`fd_req_${rawTable}_${type}`, String(Date.now())); } catch (e) {}
            showToast(`${type} request sent to staff`);
            renderCallGrid();
          })
          .catch(() => {
            b.disabled = false;
            b.classList.remove("calling");
            b.textContent = type;
          });
      })
    );
  }

  /* ---- Loyalty (6th Order Free Filter Coffee) ---- */
  function loadLoyalty(phone) {
    const p = normalizePhone(phone);
    if (p.length < 10) {
      showToast("Enter a valid 10-digit mobile number");
      return;
    }
    lastPhone = p;
    $("loyaltyPhoneInput").value = p;
    try { localStorage.setItem("fd_phone", p); } catch (e) {}
    if (loyaltyRefPath) db.ref(loyaltyRefPath).off();
    loyaltyRefPath = "loyalty/" + p;
    db.ref(loyaltyRefPath).on("value", (snap) => {
      myLoyalty = snap.val() || { stamps: 0, free: false };
      renderLoyalty();
    });
  }

  function renderLoyalty() {
    if (!myLoyalty) {
      $("loyaltyCard").innerHTML = "";
      return;
    }
    const st = Math.min(5, Number(myLoyalty.stamps) || 0);
    const unlocked = !!myLoyalty.free;
    const dots = [1, 2, 3, 4, 5, 6]
      .map((n) => {
        if (n === 6) {
          return `<div class="stamp-dot reward${unlocked ? " unlocked" : ""}">☕</div>`;
        }
        return `<div class="stamp-dot${n <= st || unlocked ? " filled" : ""}">${n <= st || unlocked ? "✓" : n}</div>`;
      })
      .join("");

    const msg = unlocked
      ? `<div class="dish-name" style="color:var(--orange-700);">Free ${esc(FINE_DINE_CONFIG.loyaltyReward)} Unlocked!</div><p class="note">Show this badge at your table or counter on your 6th order to enjoy a complimentary Filter Coffee.</p>`
      : `<div class="dish-name">${st} / ${FINE_DINE_CONFIG.loyaltyTarget} orders</div><p class="note">Complete ${6 - st} more ${6 - st === 1 ? "order" : "orders"} to unlock a Free ${esc(FINE_DINE_CONFIG.loyaltyReward)} on your 6th order.</p>`;

    $("loyaltyCard").innerHTML = `<div class="stamps-row">${dots}</div>${msg}`;
  }

  /* ---- Reviews & Order History ---- */
  let reviewStars = 0;
  let reviewChips = [];
  function showReviewForm() {
    if (localStorage.getItem("fd_reviewed_" + (lastOrderId || ""))) return;
    renderReviewForm();
    $("reviewBox").classList.remove("hidden");
  }

  function renderReviewForm() {
    const chips = ["Delicious food", "Fast service", "Warm hospitality", "Great Filter Coffee"];
    $("reviewCard").innerHTML = `
      <div class="dish-name">How was your experience?</div>
      <div class="stars-row" id="starRow">
        ${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-star="${n}" class="${reviewStars >= n ? "on" : ""}">★</button>`).join("")}
      </div>
      <div>${chips.map((c) => `<span class="chip-toggle${reviewChips.includes(c) ? " sel" : ""}" data-chip="${esc(c)}">${esc(c)}</span>`).join("")}</div>
      <textarea class="field" id="reviewText" placeholder="Share a compliment or suggestion (optional)"></textarea>
      <button class="btn green btn-block" id="reviewSubmit">Submit Review</button>`;

    $("starRow").querySelectorAll("[data-star]").forEach((b) =>
      b.addEventListener("click", () => {
        reviewStars = Number(b.getAttribute("data-star"));
        renderReviewForm();
      })
    );
    $("reviewCard").querySelectorAll("[data-chip]").forEach((b) =>
      b.addEventListener("click", () => {
        const c = b.getAttribute("data-chip");
        reviewChips = reviewChips.includes(c) ? reviewChips.filter((x) => x !== c) : reviewChips.concat(c);
        renderReviewForm();
      })
    );
    $("reviewSubmit").addEventListener("click", () => {
      if (!reviewStars) {
        showToast("Tap a star rating first");
        return;
      }
      db.ref("reviews")
        .push({
          stars: reviewStars,
          chips: reviewChips,
          text: ($("reviewText").value || "").trim(),
          table: rawTable,
          ts: Date.now()
        })
        .then(() => {
          try { localStorage.setItem("fd_reviewed_" + (lastOrderId || ""), "1"); } catch (e) {}
          $("reviewCard").innerHTML = `<div class="dish-name" style="color:var(--green-700);">Thank you for dining with us!</div><p class="note">Your feedback goes straight to our chef and owner.</p>`;
        });
    });
  }

  function saveMyOrder(rec) {
    try {
      const list = JSON.parse(localStorage.getItem("fd_myorders") || "[]");
      list.unshift(rec);
      localStorage.setItem("fd_myorders", JSON.stringify(list.slice(0, 10)));
    } catch (e) {}
    renderHistory();
  }

  function renderHistory() {
    let list = [];
    try { list = JSON.parse(localStorage.getItem("fd_myorders") || "[]"); } catch (e) {}
    const shown = list.filter((o) => o.table === rawTable || o.table === "TAKEAWAY");
    if (!shown.length) {
      $("historyBox").classList.add("hidden");
      return;
    }
    $("historyCard").innerHTML = shown
      .map(
        (o) => `<div class="itemline"><span>Order #${esc(String(o.id).slice(-4).toUpperCase())} · ${
          o.mode === "takeaway" ? "Takeaway" : `Table ${esc(o.table)}`
        } · <span class="q">${o.items} ${o.items === 1 ? "item" : "items"}</span><span class="sub">${fmtDateTime(o.ts)}</span></span><span class="amt">${fmt(o.total)}</span></div>`
      )
      .join("");
    $("historyBox").classList.remove("hidden");
  }

  /* ---- Startup ---- */
  function startCustomerSession() {
    if (appStarted) return;
    appStarted = true;
    bindConnectionPill(db);

    db.ref("settings").on("value", (snap) => {
      settings = parseSettings(snap.val());
      applySettings();
    });

    db.ref("menu").on("value", (snap) => {
      const loaded = normalizeMenuData(snap.val());
      menuItems = loaded.length ? loaded : FINE_DINE_MENU.slice();
      if (isValidTable) renderMenu();
    });

    if (isValidTable) {
      $("custTableName").textContent = isTakeaway ? "Takeaway Counter" : `Table ${rawTable}`;
      $("custModeChip").textContent = isTakeaway ? "Takeaway" : "Dine-in";
      $("custModeChip").className = isTakeaway ? "chip takeaway" : "chip served";
      $("custTableHint").textContent = isTakeaway
        ? "Quick self-pickup from Fine Dine counter"
        : "Multiple rounds from this table merge into one single bill";
      showCustomerView("view-customer");

      try {
        lastPhone = localStorage.getItem("fd_phone") || "";
        lastName = localStorage.getItem("fd_name") || "";
      } catch (e) {}

      $("menuSearch").addEventListener("input", (e) => {
        menuQuery = e.target.value;
        renderMenu();
      });
      $("viewCartBtn").addEventListener("click", openCartSheet);
      $("wifiCopy").addEventListener("click", () => copyText(settings.wifi, "Wi-Fi password copied"));
      $("loyaltyCheckBtn").addEventListener("click", () => loadLoyalty($("loyaltyPhoneInput").value));

      renderMenu();
      renderCartBar();
      watchMyTable();
      renderCallGrid();
      renderHistory();
      if (lastPhone) loadLoyalty(lastPhone);
      setInterval(() => {
        if (!$("view-customer").classList.contains("hidden")) renderCallGrid();
      }, 5000);
    } else {
      renderLandingTables();
      showCustomerView("view-landing");
    }
  }

  renderLandingTables();
  auth.onAuthStateChanged((user) => {
    if (user) {
      startCustomerSession();
    } else {
      auth.signInAnonymously().catch((err) => {
        console.error("Anonymous auth failed:", err);
        showToast("Connection failed. Refresh page.");
      });
    }
  });
}

/* ==========================================================================
   6. OWNER / KITCHEN / FLOOR APPLICATION (admin.html)
   ========================================================================== */
function initAdminApp() {
  const { auth, db } = initFineDineFirebase("fineDineAdmin");
  if (!auth || !db) {
    showToast("Firebase failed to load.");
    return;
  }

  let settings = parseSettings(null);
  let menuItems = FINE_DINE_MENU.slice();
  let menuFromDb = false;
  let ownerOrders = {};
  let ownerBills = {};
  let ownerRequests = {};
  let ownerLoyalty = {};
  let ownerReviews = {};
  let ownerPins = { ...FINE_DINE_CONFIG.defaultPins };
  try {
    const savedPins = JSON.parse(localStorage.getItem("fd_pins") || "null");
    if (savedPins && savedPins.owner) ownerPins = { ...FINE_DINE_CONFIG.defaultPins, ...savedPins };
  } catch (e) {}

  let ownerStarted = false;
  let ownerTab = "live";
  let ownerRole = sessionStorage.getItem("fd_staff_role") || "owner";
  let pinLocked = sessionStorage.getItem("fd_pin_unlocked") !== "1";
  let currentTable = null;
  let detailTipPct = 0;
  let detailSplit = 0;
  let detailPayment = "Cash";
  let detailWaPhone = "";
  let billPrintedFor = null;

  let kdsLoaded = false;
  let kdsKnown = {};
  let soundEnabled = localStorage.getItem("fd_sound") !== "0";
  let audioCtx = null;
  let audioUnlocked = false;
  let qrBaseUrl =
    localStorage.getItem("fd_qr_base") ||
    FINE_DINE_CONFIG.publicUrl ||
    (location.protocol.startsWith("http") ? location.origin + location.pathname.replace(/[^/]*$/, "") : "");

  function normalizedBase() {
    let base = (qrBaseUrl || "").trim();
    if (!base) {
      base =
        FINE_DINE_CONFIG.publicUrl ||
        (location.protocol.startsWith("http")
          ? location.origin + location.pathname.replace(/[^/]*$/, "")
          : "https://an4187135-boop.github.io/tasty-bites-v2/");
    }
    if (!base.endsWith("/")) base += "/";
    return base;
  }

  function showAdminView(id) {
    ["view-pin-lock", "view-owner"].forEach((v) => $(v).classList.toggle("hidden", v !== id));
  }

  function unlockAudio() {
    if (audioUnlocked) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      audioCtx.resume();
      audioUnlocked = true;
    } catch (e) {}
  }
  document.addEventListener("click", unlockAudio, { once: false });

  function playKdsChime() {
    if (!soundEnabled || !audioCtx || !audioUnlocked) return;
    try {
      [0, 0.2].forEach((delay, idx) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.frequency.value = idx === 0 ? 784 : 1046.5;
        gain.gain.value = 0.12;
        osc.start(audioCtx.currentTime + delay);
        osc.stop(audioCtx.currentTime + delay + 0.16);
      });
    } catch (e) {}
  }

  /* ---- Role & Tab Access Control ---- */
  const ALL_TABS = ["tabLive", "tabKds", "tabFloor", "tabMenu", "tabDash", "tabBills", "tabQr", "tabSettings"];
  const ROLE_TABS = {
    owner: ALL_TABS,
    kitchen: ["tabKds"],
    waiter: ["tabFloor", "tabLive"]
  };

  function applyRoleTabs() {
    const allowed = ROLE_TABS[ownerRole] || ALL_TABS;
    ALL_TABS.forEach((id) => $(id).classList.toggle("hidden", !allowed.includes(id)));
    const activeTabId = "tab" + ownerTab.charAt(0).toUpperCase() + ownerTab.slice(1);
    if (!allowed.includes(activeTabId)) {
      ownerTab = allowed[0].replace("tab", "").toLowerCase();
    }
    ALL_TABS.forEach((id) => $(id).classList.toggle("active", id === "tab" + ownerTab.charAt(0).toUpperCase() + ownerTab.slice(1)));
    const rp = $("rolePill");
    rp.textContent = ownerRole.charAt(0).toUpperCase() + ownerRole.slice(1);
    rp.classList.remove("hidden");
  }

  function setTab(t) {
    ownerTab = t;
    currentTable = null;
    applyRoleTabs();
    renderOwner();
  }

  ALL_TABS.forEach((id) => {
    $(id).addEventListener("click", () => setTab(id.replace("tab", "").toLowerCase()));
  });

  $("soundToggleBtn").textContent = soundEnabled ? "🔔 Sound: On" : "🔕 Sound: Off";
  $("soundToggleBtn").addEventListener("click", () => {
    soundEnabled = !soundEnabled;
    localStorage.setItem("fd_sound", soundEnabled ? "1" : "0");
    $("soundToggleBtn").textContent = soundEnabled ? "🔔 Sound: On" : "🔕 Sound: Off";
    unlockAudio();
    if (soundEnabled) playKdsChime();
  });

  /* ---- PIN Lock Screen ---- */
  let selectedPinRole = "owner";
  $("rolePick").querySelectorAll("[data-role]").forEach((b) =>
    b.addEventListener("click", () => {
      selectedPinRole = b.getAttribute("data-role");
      $("rolePick").querySelectorAll("[data-role]").forEach((x) => x.classList.toggle("sel", x === b));
    })
  );

  function tryPinUnlock() {
    if ($("pinInput").value === ownerPins[selectedPinRole]) {
      ownerRole = selectedPinRole;
      pinLocked = false;
      sessionStorage.setItem("fd_staff_role", ownerRole);
      sessionStorage.setItem("fd_pin_unlocked", "1");
      $("pinInput").value = "";
      $("pinErr").classList.add("hidden");
      showAdminView("view-owner");
      applyRoleTabs();
      renderOwner();
    } else {
      $("pinErr").classList.remove("hidden");
    }
  }

  $("pinUnlockBtn").addEventListener("click", tryPinUnlock);
  $("pinInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") tryPinUnlock();
  });
  $("lockScreenBtn").addEventListener("click", () => {
    pinLocked = true;
    sessionStorage.setItem("fd_pin_unlocked", "0");
    $("rolePill").classList.add("hidden");
    showAdminView("view-pin-lock");
  });

  /* ---- Data Helpers ---- */
  function activeByTable() {
    const map = {};
    Object.keys(ownerOrders).forEach((id) => {
      const o = { ...ownerOrders[id], id: id };
      if (o.status === "completed" || o.table === "TAKEAWAY") return;
      (map[o.table] = map[o.table] || []).push(o);
    });
    Object.values(map).forEach((list) => list.sort((a, b) => a.ts - b.ts));
    return map;
  }

  function takeawayOrders() {
    return Object.keys(ownerOrders)
      .map((id) => ({ ...ownerOrders[id], id: id }))
      .filter((o) => o.table === "TAKEAWAY" && o.status !== "completed")
      .sort((a, b) => a.ts - b.ts);
  }

  function openRequestsFor(t) {
    return Object.keys(ownerRequests)
      .map((id) => ({ ...ownerRequests[id], id: id }))
      .filter((r) => r.table === t && r.status === "open");
  }

  function floorStatus(t, orders) {
    const reqs = openRequestsFor(t);
    if (reqs.some((r) => r.type === "Bill")) return { key: "bill", label: "Bill Requested" };
    if (reqs.length) return { key: "help", label: "Needs Waiter" };
    if (orders && orders.length) return { key: "eating", label: "Dining" };
    return { key: "free", label: "Available" };
  }

  function isDishSoldOut(dish) {
    return (
      dish.available === false ||
      !!(settings.soldOut && (settings.soldOut[dish.name] || settings.soldOut[dish.id] || settings.soldOut[dishKey(dish.name)]))
    );
  }

  /* ---- Main Router ---- */
  function renderOwner() {
    if (!ownerStarted || pinLocked) return;
    ["ownerLive", "ownerDetail", "ownerKds", "ownerFloor", "ownerMenu", "ownerDash", "ownerBills", "ownerQr", "ownerSettings"].forEach(
      (id) => $(id).classList.add("hidden")
    );
    if (currentTable) {
      $("ownerDetail").classList.remove("hidden");
      renderDetail(currentTable);
      return;
    }
    const views = {
      live: ["ownerLive", renderLive],
      kds: ["ownerKds", renderKds],
      floor: ["ownerFloor", renderFloor],
      menu: ["ownerMenu", renderMenuEditor],
      dash: ["ownerDash", renderDash],
      bills: ["ownerBills", renderBills],
      qr: ["ownerQr", renderQrLinks],
      settings: ["ownerSettings", renderSettings]
    };
    const [elId, fn] = views[ownerTab] || views.live;
    $(elId).classList.remove("hidden");
    fn();
  }

  /* ---- Tab 1: Live Tables (Merged Per Table) ---- */
  function renderLive() {
    const map = activeByTable();
    const tables = Object.keys(map).sort();
    const tk = takeawayOrders();
    let html = "";

    if (tk.length) {
      html += `<h2 class="section">Active Takeaway Orders</h2>` +
        tk
          .map((o) => {
            const s = sums(o.items || []);
            const qtyCount = (o.items || []).reduce((a, i) => a + i.qty, 0);
            return `
              <div class="card tablecard" data-tk="${esc(o.id)}">
                <div class="row1">
                  <span class="tname" style="font-size:18px;">Takeaway · ${esc(o.name || "Guest")}</span>
                  <span class="chip ${o.status}">${STATUS_LABEL[o.status]}</span>
                </div>
                <div class="tsub">#${esc(String(o.id).slice(-4).toUpperCase())} · ${qtyCount} items · ${fmtTime(o.ts)}</div>
                <div class="row1" style="margin-top:8px;">
                  <span class="tsub">Tap to manage &amp; close bill</span>
                  <span class="ttotal">${fmt(s.total)}</span>
                </div>
              </div>`;
          })
          .join("");
    }

    if (!tables.length && !tk.length) {
      $("ownerLive").innerHTML = `<div class="empty">No live table orders right now.<br>Customer QR orders appear here automatically in real time.</div>`;
      return;
    }

    if (tables.length) {
      html += `<h2 class="section">Live Dine-in Tables (Merged One Card Per Table)</h2>` +
        tables
          .map((t) => {
            const orders = map[t];
            const items = mergedItems(orders);
            const s = sums(items);
            const st = tableStatus(orders);
            const nItems = items.reduce((a, i) => a + i.qty, 0);
            const fs = floorStatus(t, orders);
            return `
              <div class="card tablecard" data-table="${esc(t)}">
                <div class="row1">
                  <span class="tname">Table ${esc(t)}</span>
                  <span class="chip ${st}">${STATUS_LABEL[st]}</span>
                </div>
                <div class="tsub">${orders.length} ${orders.length === 1 ? "order" : "orders"} merged · ${nItems} ${
                  nItems === 1 ? "item" : "items"
                } · since ${fmtTime(orders[0].ts)}${fs.key !== "eating" ? " · " + fs.label : ""}</div>
                <div class="row1" style="margin-top:8px;">
                  <span class="tsub">Tap to open single table bill</span>
                  <span class="ttotal">${fmt(s.total)}</span>
                </div>
              </div>`;
          })
          .join("");
    }

    $("ownerLive").innerHTML = html;
    $("ownerLive").querySelectorAll("[data-table]").forEach((c) =>
      c.addEventListener("click", () => {
        currentTable = c.getAttribute("data-table");
        detailWaPhone = "";
        billPrintedFor = null;
        detailPayment = "Cash";
        renderOwner();
      })
    );
    $("ownerLive").querySelectorAll("[data-tk]").forEach((c) =>
      c.addEventListener("click", () => {
        currentTable = "TAKEAWAY:" + c.getAttribute("data-tk");
        detailWaPhone = "";
        billPrintedFor = null;
        detailPayment = "Cash";
        renderOwner();
      })
    );
  }

  /* ---- Table Detail (One Merged Card, One Bill, WhatsApp, Loyalty) ---- */
  function getOrdersForTarget(t) {
    const isTk = t.startsWith("TAKEAWAY:");
    return {
      isTk,
      orders: isTk ? [ownerOrders[t.slice(9)] ? { ...ownerOrders[t.slice(9)], id: t.slice(9) } : null].filter(Boolean) : activeByTable()[t] || [],
      title: isTk ? "Takeaway Order" : "Table " + t
    };
  }

  function renderDetail(t) {
    const { isTk, orders, title } = getOrdersForTarget(t);
    if (!orders.length) {
      currentTable = null;
      renderOwner();
      return;
    }
    const items = mergedItems(orders);
    const s = sums(items);
    const st = tableStatus(orders);
    const tip = Math.round((s.sub + s.gst) * detailTipPct) / 100;
    const grand = Math.round((s.sub + s.gst + tip) * 100) / 100;
    const perPerson = detailSplit > 0 ? Math.round((grand / detailSplit) * 100) / 100 : 0;
    const who = orders.map((o) => o.name || o.phone).filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(" · ");
    const phones = orders.map((o) => normalizePhone(o.phone)).filter(Boolean).filter((v, i, a) => a.indexOf(v) === i);
    if (!detailWaPhone && phones.length) detailWaPhone = phones[0];
    const reqs = isTk ? [] : openRequestsFor(t);

    let html = `
      <span class="backlink" id="dBack">← Back to All Tables</span>
      <div class="card">
        <div class="row1">
          <span class="tname">${esc(title)}</span>
          <span class="chip ${st}">${STATUS_LABEL[st]}</span>
        </div>
        ${who ? `<div class="tsub">${esc(who)}</div>` : ""}
        ${isTk ? "" : `<div class="tsub">${orders.length} ${orders.length === 1 ? "order" : "orders"} merged into one bill</div>`}
        <div style="margin-top:8px;">
          ${items
            .map(
              (it) => `<div class="itemline"><span>${esc(itemLabel(it))} <span class="q">× ${it.qty}</span>${
                itemSub(it) ? `<span class="sub">${esc(itemSub(it))}</span>` : ""
              }</span><span class="amt">${fmt(it.price * it.qty)}</span></div>`
            )
            .join("")}
        </div>
        ${orders.filter((o) => o.note).map((o) => `<div class="tsub">Order note: ${esc(o.note)}</div>`).join("")}
        <div class="totals">
          <div class="trow"><span>Subtotal</span><span>${fmt(s.sub)}</span></div>
          <div class="trow"><span>GST (5%)</span><span>${fmt(s.gst)}</span></div>
          ${tip > 0 ? `<div class="trow"><span>Tip (${detailTipPct}%)</span><span>${fmt(tip)}</span></div>` : ""}
          <div class="trow grand"><span>Grand Total</span><span>${fmt(grand)}</span></div>
        </div>
        ${detailSplit > 0 ? `<div class="trow" style="display:flex;justify-content:space-between;font-size:14px;padding-top:6px;"><span>Split by ${detailSplit} guests</span><b>${fmt(perPerson)} each</b></div>` : ""}

        <div class="opt-group"><div class="lbl">Tip</div>
          ${[0, 5, 10, 15].map((p) => `<span class="opt-pill${detailTipPct === p ? " sel" : ""}" data-tip="${p}">${p === 0 ? "No tip" : p + "%"}</span>`).join("")}
        </div>

        <div class="opt-group"><div class="lbl">Split Bill</div>
          <input class="field" id="splitInput" type="number" min="0" inputmode="numeric" placeholder="Guests count (optional)" value="${detailSplit || ""}" style="margin-bottom:0;">
        </div>

        <div class="opt-group"><div class="lbl">WhatsApp Bill Number</div>
          <input class="field" id="waPhoneInput" type="tel" inputmode="numeric" placeholder="Guest 10-digit WhatsApp number" value="${esc(detailWaPhone)}" style="margin-bottom:0;">
        </div>`;

    if (reqs.length) {
      html += `<div class="opt-group"><div class="lbl">Open Table Requests</div>` +
        reqs
          .map(
            (r) => `<div class="toggle-row"><span>${esc(r.type)} · ${fmtTime(r.ts)}</span><button class="btn secondary sm" data-done-req="${esc(r.id)}">Done</button></div>`
          )
          .join("") +
        `</div>`;
    }

    if (phones.length) {
      html += `<div class="opt-group"><div class="lbl">Filter Coffee Loyalty</div>` +
        phones
          .map((p) => {
            const lo = ownerLoyalty[p] || { stamps: 0, free: false };
            return `<div class="toggle-row"><span>${esc(p)} · ${lo.stamps || 0}/${FINE_DINE_CONFIG.loyaltyTarget} orders${
              lo.free ? " · <b style='color:var(--orange-700);'>FREE Filter Coffee ready!</b>" : ""
            }</span>${
              lo.free
                ? `<div style="display:flex;gap:6px;flex-wrap:wrap;"><button class="btn sm" data-claim-coffee="${esc(p)}">Add Free Coffee (₹0)</button><button class="btn green sm" data-redeem="${esc(p)}">Mark Redeemed</button></div>`
                : ""
            }</div>`;
          })
          .join("") +
        `</div>`;
    }

    const isPrinted = billPrintedFor === t;
    html += `
      <div class="btn-row">
        ${st === "placed" ? `<button class="btn" id="dAccept">Accept &amp; Cook</button>` : ""}
        ${st === "accepted" ? `<button class="btn" id="dReady">Mark Ready</button>` : ""}
        ${st !== "served" ? `<button class="btn green" id="dServe">Mark Served</button>` : ""}
        <button class="btn secondary" id="dPrint">Print Kitchen Slip</button>
        <button class="btn" id="dPrintBill">Print Bill</button>
        <button class="btn secondary" id="dWa">Send Bill on WhatsApp</button>
        <button class="btn secondary" id="dCopyBill">Copy Bill Text</button>
      </div>
      ${
        isPrinted
          ? `<div class="card highlight-green" style="margin-top:12px;">
              <div class="lbl" style="margin-bottom:8px;">Close Bill &amp; Complete — Payment Method</div>
              <div class="opt-group" style="margin-top:0;">
                ${["Cash", "UPI", "Card", "Cash at Counter"]
                  .map((p) => `<span class="opt-pill${detailPayment === p ? " sel" : ""}" data-pay="${esc(p)}">${esc(p)}</span>`)
                  .join("")}
              </div>
              <div class="btn-row">
                <button class="btn green btn-block" id="dBill">Close Bill &amp; Complete (${esc(detailPayment)})</button>
              </div>
            </div>`
          : `<p class="note">Tap <b>Print Bill</b> to print the full bill and unlock <b>Close Bill &amp; Complete</b> (Cash / UPI / Card / Cash at Counter).</p>`
      }
      <p class="note">Kitchen Slip prints items only; Print Bill prints the full itemized bill.</p>
      </div>`;

    $("ownerDetail").innerHTML = html;
    $("dBack").addEventListener("click", () => {
      currentTable = null;
      detailTipPct = 0;
      detailSplit = 0;
      detailPayment = "Cash";
      detailWaPhone = "";
      billPrintedFor = null;
      renderOwner();
    });
    $("ownerDetail").querySelectorAll("[data-tip]").forEach((b) =>
      b.addEventListener("click", () => {
        detailTipPct = Number(b.getAttribute("data-tip"));
        renderDetail(t);
      })
    );
    $("ownerDetail").querySelectorAll("[data-pay]").forEach((b) =>
      b.addEventListener("click", () => {
        detailPayment = b.getAttribute("data-pay");
        renderDetail(t);
      })
    );
    $("splitInput").addEventListener("change", (e) => {
      detailSplit = Math.max(0, Number(e.target.value) || 0);
      renderDetail(t);
    });
    $("waPhoneInput").addEventListener("input", (e) => {
      detailWaPhone = e.target.value;
    });

    if ($("dAccept")) $("dAccept").addEventListener("click", () => updateTableStatus(t, ["placed"], "accepted"));
    if ($("dReady")) $("dReady").addEventListener("click", () => updateTableStatus(t, ["accepted"], "ready"));
    if ($("dServe")) $("dServe").addEventListener("click", () => updateTableStatus(t, ["placed", "accepted", "ready"], "served"));
    if ($("dBill")) $("dBill").addEventListener("click", () => closeBill(t, tip, grand));
    $("dPrint").addEventListener("click", () => printSlip(t));
    $("dPrintBill").addEventListener("click", () => {
      printBill(t, tip, grand);
      billPrintedFor = t;
      renderDetail(t);
    });
    $("dWa").addEventListener("click", () => sendBillWhatsApp(t, tip, grand));
    $("dCopyBill").addEventListener("click", () => copyText(billText(t, tip, grand), "Bill copied"));
    $("ownerDetail").querySelectorAll("[data-done-req]").forEach((b) =>
      b.addEventListener("click", () => db.ref("requests/" + b.getAttribute("data-done-req") + "/status").set("done"))
    );
    $("ownerDetail").querySelectorAll("[data-claim-coffee]").forEach((b) =>
      b.addEventListener("click", () => {
        const phone = b.getAttribute("data-claim-coffee");
        const targetTable = isTk ? "TAKEAWAY" : t;
        const rewardOrder = {
          table: targetTable,
          items: [{ name: `${FINE_DINE_CONFIG.loyaltyReward} (6th Order Free)`, variant: "Cup", price: 0, qty: 1 }],
          subtotal: 0,
          gst: 0,
          total: 0,
          name: "Loyalty Reward",
          phone: phone,
          status: "served",
          isLoyaltyReward: true,
          ts: Date.now(),
          mode: isTk ? "takeaway" : "dine-in"
        };
        const ref = db.ref("orders").push();
        const updates = {};
        updates[`orders/${ref.key}`] = rewardOrder;
        updates[`loyalty/${phone}/free`] = false;
        db.ref().update(updates)
          .then(() => showToast("Free Filter Coffee added & redeemed"))
          .catch((err) => showToast("Could not redeem: " + err.message));
      })
    );
    $("ownerDetail").querySelectorAll("[data-redeem]").forEach((b) =>
      b.addEventListener("click", () => db.ref("loyalty/" + b.getAttribute("data-redeem") + "/free").set(false))
    );
  }

  function updateTableStatus(t, fromStatuses, toStatus) {
    const updates = {};
    const ids = t.startsWith("TAKEAWAY:") ? [t.slice(9)] : Object.keys(ownerOrders).filter((id) => ownerOrders[id].table === t);
    ids.forEach((id) => {
      const o = ownerOrders[id];
      if (o && fromStatuses.includes(o.status)) updates[`orders/${id}/status`] = toStatus;
    });
    if (Object.keys(updates).length) db.ref().update(updates);
  }

  function closeBill(t, tip, grand) {
    const { isTk, orders } = getOrdersForTarget(t);
    if (!orders.length) return;
    const items = mergedItems(orders);
    const s = sums(items);
    const bill = {
      table: isTk ? "TAKEAWAY" : t,
      items: items,
      subtotal: s.sub,
      gst: s.gst,
      tip: tip,
      tipPct: detailTipPct,
      payment: detailPayment,
      total: grand,
      ts: Date.now(),
      orders: orders.map((o) => o.id)
    };

    db.ref("bills")
      .push(bill)
      .then(() => {
        const updates = {};
        const loyaltyState = {};
        orders.forEach((o) => {
          updates[`orders/${o.id}/status`] = "completed";
          if (o.isLoyaltyReward) return;
          const p = normalizePhone(o.phone);
          if (p.length < 10) return;
          if (!loyaltyState[p]) {
            const existing = ownerLoyalty[p] || { stamps: 0, free: false, totalOrders: 0, name: "" };
            loyaltyState[p] = {
              stamps: Number(existing.stamps) || 0,
              free: !!existing.free,
              totalOrders: Number(existing.totalOrders) || 0,
              name: existing.name || ""
            };
          }
          if (o.name && String(o.name).trim()) {
            loyaltyState[p].name = String(o.name).trim();
          }
          loyaltyState[p].totalOrders += 1;
          if (loyaltyState[p].stamps + 1 >= FINE_DINE_CONFIG.loyaltyTarget) {
            loyaltyState[p].stamps = 0;
            loyaltyState[p].free = true;
          } else {
            loyaltyState[p].stamps += 1;
          }
        });

        Object.keys(loyaltyState).forEach((p) => {
          updates[`loyalty/${p}/stamps`] = loyaltyState[p].stamps;
          updates[`loyalty/${p}/free`] = loyaltyState[p].free;
          updates[`loyalty/${p}/totalOrders`] = loyaltyState[p].totalOrders;
          if (loyaltyState[p].name) updates[`loyalty/${p}/name`] = loyaltyState[p].name;
          updates[`loyalty/${p}/lastTs`] = Date.now();
        });

        if (!isTk) {
          openRequestsFor(t).forEach((r) => {
            updates[`requests/${r.id}/status`] = "done";
          });
        }

        return db.ref().update(updates);
      })
      .then(() => {
        showToast(`${isTk ? "Takeaway" : "Table " + t} bill closed`);
        currentTable = null;
        detailTipPct = 0;
        detailSplit = 0;
        detailPayment = "Cash";
        detailWaPhone = "";
        billPrintedFor = null;
        renderOwner();
      });
  }

  function billText(t, tip, grand) {
    const { isTk, orders } = getOrdersForTarget(t);
    const items = mergedItems(orders);
    const s = sums(items);
    const lines = items.map((it) => `${itemLabel(it)} x${it.qty} — ${fmt(it.price * it.qty)}`).join("\n");
    const phone = normalizePhone(detailWaPhone || orders.map((o) => o.phone).find(Boolean) || "");
    const lo = phone && ownerLoyalty[phone] ? ownerLoyalty[phone] : null;
    const loyaltyLine = lo
      ? lo.free
        ? `\nReward: Free ${FINE_DINE_CONFIG.loyaltyReward} unlocked!`
        : `\nLoyalty: ${lo.stamps || 0}/${FINE_DINE_CONFIG.loyaltyTarget} orders toward Free ${FINE_DINE_CONFIG.loyaltyReward}`
      : "";

    const addr = settings.geofence.address ? `${settings.geofence.address}\n` : "";
    return (
      `${settings.name}\n` +
      addr +
      `${isTk ? "Takeaway" : "Table " + t} · ${fmtDateTime(Date.now())}\n` +
      `--------------------------\n` +
      `${lines}\n` +
      `--------------------------\n` +
      `Subtotal: ${fmt(s.sub)}\n` +
      `GST (5%): ${fmt(s.gst)}` +
      (tip > 0 ? `\nTip (${detailTipPct}%): ${fmt(tip)}` : "") +
      `\nGrand Total: ${fmt(grand)}\n` +
      `Payment: ${detailPayment}` +
      loyaltyLine +
      `\nThank you for dining with ${settings.name}!`
    );
  }

  function printSlip(t) {
    const { isTk, orders } = getOrdersForTarget(t);
    if (!orders.length) return;
    const items = mergedItems(orders);
    const lines = items
      .map((it) => `<div>${esc(itemLabel(it))} x ${it.qty}${itemSub(it) ? ` (${esc(itemSub(it))})` : ""}</div>`)
      .join("");
    const notes = orders
      .filter((o) => o.note)
      .map((o) => `<div>Note: ${esc(o.note)}</div>`)
      .join("");
    $("printArea").innerHTML = `<div class="print-slip"><div style="text-align:center;font-weight:bold;font-size:16px;">${esc(
      settings.name
    )} — KITCHEN SLIP</div><div style="text-align:center;">${isTk ? "Takeaway" : "Table " + esc(t)} · ${fmtDateTime(
      Date.now()
    )}</div><hr>${lines}${notes ? `<hr>${notes}` : ""}</div>`;
    window.print();
  }

  function printBill(t, tip, grand) {
    const txt = esc(billText(t, tip, grand)).replace(/\n/g, "<br>");
    $("printArea").innerHTML = `<div class="print-slip"><div style="text-align:center;font-weight:bold;font-size:16px;">${esc(
      settings.name
    )}</div><div style="text-align:center;">TAX INVOICE / BILL</div><hr><div>${txt}</div></div>`;
    window.print();
  }

  function sendBillWhatsApp(t, tip, grand) {
    const { orders } = getOrdersForTarget(t);
    const rawPhone = detailWaPhone || orders.map((o) => o.phone).find(Boolean) || "";
    const phone = waPhone(rawPhone);
    const msg = encodeURIComponent(billText(t, tip, grand));
    window.open(`https://wa.me/${phone}?text=${msg}`, "_blank");
  }

  /* ---- Tab 2: Live Kitchen Screen (KDS) ---- */
  function elapsedStr(ts) {
    const m = Math.floor((Date.now() - ts) / 60000);
    if (m < 1) return "just now";
    if (m < 60) return m + "m";
    return Math.floor(m / 60) + "h " + (m % 60) + "m";
  }

  function renderKds() {
    const list = Object.keys(ownerOrders)
      .map((id) => ({ ...ownerOrders[id], id: id }))
      .filter((o) => o.status !== "completed" && o.status !== "served")
      .sort((a, b) => a.ts - b.ts);

    if (!list.length) {
      $("ownerKds").innerHTML = `<div class="empty">Kitchen queue is clear.<br>New table and takeaway orders appear here with live audio chime.</div>`;
      return;
    }

    const prepCounts = {};
    list.forEach((o) =>
      (o.items || []).forEach((it) => {
        const k = itemLabel(it);
        prepCounts[k] = (prepCounts[k] || 0) + Number(it.qty || 0);
      })
    );
    const prepSummary = Object.keys(prepCounts)
      .map((k) => `<span class="chip placed">${esc(k)} × ${prepCounts[k]}</span>`)
      .join(" ");

    $("ownerKds").innerHTML =
      `<div class="card highlight-green"><div class="dish-name" style="margin-bottom:6px;">Active Prep Summary (${list.length} tickets)</div><div style="display:flex;flex-wrap:wrap;gap:6px;">${prepSummary}</div></div>` +
      `<div class="kds-grid">` +
      list
        .map((o) => {
          const late = Date.now() - o.ts > 15 * 60000;
          const nextBtn =
            o.status === "placed"
              ? `<button class="btn" data-kds-acc="${esc(o.id)}">Accept &amp; Cook</button>`
              : o.status === "accepted"
                ? `<button class="btn green" data-kds-ready="${esc(o.id)}">Mark Ready</button>`
                : `<button class="btn green" data-kds-served="${esc(o.id)}">Mark Served</button>`;

          return `
            <div class="card kds-card${o.status === "accepted" ? " kds-accepted" : o.status === "ready" ? " kds-ready" : ""}">
              <div class="row1">
                <span class="tname" style="font-size:19px;">${o.table === "TAKEAWAY" ? "Takeaway" : "Table " + esc(o.table)} · #${esc(
                  String(o.id).slice(-4).toUpperCase()
                )}</span>
                <span class="chip ${o.status}">${STATUS_LABEL[o.status]}</span>
              </div>
              <div class="tsub">${esc(o.name || "Guest")} · ${fmtTime(o.ts)} · <span class="kds-timer${late ? " late" : ""}">${elapsedStr(o.ts)}</span></div>
              <div style="margin-top:8px;">
                ${(o.items || [])
                  .map(
                    (it) => `<div class="itemline"><span>${esc(itemLabel(it))} <span class="q">× ${it.qty}</span>${
                      itemSub(it) ? `<span class="sub">${esc(itemSub(it))}</span>` : ""
                    }</span></div>`
                  )
                  .join("")}
              </div>
              ${o.note ? `<div class="tsub" style="color:var(--orange-700);font-weight:700;">Note: ${esc(o.note)}</div>` : ""}
              <div class="btn-row">${nextBtn}</div>
            </div>`;
        })
        .join("") +
      `</div>`;

    $("ownerKds").querySelectorAll("[data-kds-acc]").forEach((b) =>
      b.addEventListener("click", () => db.ref(`orders/${b.getAttribute("data-kds-acc")}/status`).set("accepted"))
    );
    $("ownerKds").querySelectorAll("[data-kds-ready]").forEach((b) =>
      b.addEventListener("click", () => db.ref(`orders/${b.getAttribute("data-kds-ready")}/status`).set("ready"))
    );
    $("ownerKds").querySelectorAll("[data-kds-served]").forEach((b) =>
      b.addEventListener("click", () => db.ref(`orders/${b.getAttribute("data-kds-served")}/status`).set("served"))
    );
  }

  /* ---- Tab 3: Floor Map ---- */
  function renderFloor() {
    const map = activeByTable();
    let html = `<h2 class="section">Floor Map (S1–S7) — Tap Active Table to Open</h2><div class="floor-grid">` +
      FINE_DINE_CONFIG.tables
        .map((t) => {
          const orders = map[t] || [];
          const fs = floorStatus(t, orders);
          const merged = orders.length ? mergedItems(orders) : [];
          const s = orders.length ? sums(merged) : null;
          const nItems = merged.reduce((a, i) => a + i.qty, 0);
          return `
            <div class="floor-cell st-${fs.key}" data-floor="${esc(t)}">
              <div class="fn">${esc(t)}</div>
              <div class="fs">${fs.label}</div>
              <div class="fa">${s ? `${fmt(s.total)} · ${nItems} items` : "Ready"}</div>
            </div>`;
        })
        .join("") +
      `</div><h2 class="section">Open Waiter Requests</h2>`;

    const open = Object.keys(ownerRequests)
      .map((id) => ({ ...ownerRequests[id], id: id }))
      .filter((r) => r.status === "open")
      .sort((a, b) => b.ts - a.ts);

    html += open.length
      ? open
          .map(
            (r) => `<div class="card"><div class="row1"><span><b>Table ${esc(r.table)}</b> · ${esc(r.type)} <span class="tsub">${fmtTime(
              r.ts
            )}</span></span><button class="btn green sm" data-done-req="${esc(r.id)}">Done</button></div></div>`
          )
          .join("")
      : `<div class="empty">No open waiter requests.</div>`;

    $("ownerFloor").innerHTML = html;
    $("ownerFloor").querySelectorAll("[data-floor]").forEach((c) =>
      c.addEventListener("click", () => {
        const t = c.getAttribute("data-floor");
        if ((activeByTable()[t] || []).length) {
          currentTable = t;
          detailWaPhone = "";
          billPrintedFor = null;
          detailPayment = "Cash";
          renderOwner();
        } else {
          showToast(`Table ${t} is currently free`);
        }
      })
    );
    $("ownerFloor").querySelectorAll("[data-done-req]").forEach((b) =>
      b.addEventListener("click", () => db.ref(`requests/${b.getAttribute("data-done-req")}/status`).set("done"))
    );
  }

  /* ---- Tab 4: Editable Menu with Prices ---- */
  function renderMenuEditor() {
    let html = `
      <div class="card highlight-green" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
        <div>
          <div class="dish-name">Live Menu Editor</div>
          <div class="tsub">${menuFromDb ? `${menuItems.length} dishes synced live with Firebase` : "Showing default starter menu (save or load into Firebase to customize)"}</div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn green" id="addDishBtn">+ Add Dish</button>
          <button class="btn secondary" id="seedMenuBtn">Load Fine Dine Starter Menu</button>
        </div>
      </div>`;

    const grouped = {};
    menuItems.forEach((d) => {
      (grouped[d.category] = grouped[d.category] || []).push(d);
    });

    Object.keys(grouped).forEach((cat) => {
      html += `<h2 class="section">${esc(cat)} (${grouped[cat].length})</h2>`;
      grouped[cat].forEach((d) => {
        const soldOut = isDishSoldOut(d);
        const priceSummary = d.variants.map((v) => `${esc(v.label)}: ${fmt(v.price)}`).join(" · ");
        html += `
          <div class="card" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
            <div style="flex:1;min-width:210px;">
              <div style="display:flex;align-items:center;gap:8px;">
                <span class="veg${d.veg ? "" : " nonveg"}"></span>
                <span class="dish-name">${esc(d.name)}</span>
                ${soldOut ? `<span class="chip placed">Sold Out</span>` : `<span class="chip served">Available</span>`}
              </div>
              <div class="tsub">${priceSummary}</div>
              ${d.desc ? `<div class="note" style="margin-top:4px;">${esc(d.desc)}</div>` : ""}
            </div>
            <div style="display:flex;align-items:center;gap:8px;">
              <button class="sw${soldOut ? "" : " on"}" data-toggle-avail="${esc(d.id)}" title="Toggle Available / Sold Out"></button>
              <button class="btn secondary sm" data-edit-dish="${esc(d.id)}">Edit / Price</button>
              <button class="btn danger sm" data-del-dish="${esc(d.id)}">Delete</button>
            </div>
          </div>`;
      });
    });

    $("ownerMenu").innerHTML = html;

    $("addDishBtn").addEventListener("click", () => openDishEditor(null));
    $("seedMenuBtn").addEventListener("click", () => {
      openSheet(`
        <h3>Load Fine Dine Starter Menu?</h3>
        <p class="note">This writes the 15-item Fine Dine multi-course menu (including Filter Coffee) into Firebase so you can edit prices and dishes live.</p>
        <div class="btn-row">
          <button class="btn green" id="confirmSeedBtn" style="flex:1;">Confirm Load Menu</button>
          <button class="btn secondary" id="cancelSeedBtn">Cancel</button>
        </div>`);
      $("cancelSeedBtn").addEventListener("click", closeSheet);
      $("confirmSeedBtn").addEventListener("click", () => {
        db.ref("menu").set(menuToDbMap(FINE_DINE_MENU)).then(() => {
          closeSheet();
          showToast("Fine Dine starter menu saved to Firebase!");
        });
      });
    });

    $("ownerMenu").querySelectorAll("[data-toggle-avail]").forEach((b) =>
      b.addEventListener("click", () => {
        const id = b.getAttribute("data-toggle-avail");
        const dish = menuItems.find((x) => x.id === id);
        if (!dish) return;
        const nextAvail = isDishSoldOut(dish);
        const updates = {};
        if (!menuFromDb) {
          const seeded = menuToDbMap(menuItems);
          seeded[id].available = nextAvail;
          db.ref("menu").set(seeded);
        } else {
          updates[`menu/${id}/available`] = nextAvail;
          updates[`settings/soldOut/${dish.name}`] = nextAvail ? null : true;
          updates[`settings/soldOut/${dish.id}`] = null;
          db.ref().update(updates);
        }
      })
    );

    $("ownerMenu").querySelectorAll("[data-edit-dish]").forEach((b) =>
      b.addEventListener("click", () => {
        const dish = menuItems.find((x) => x.id === b.getAttribute("data-edit-dish"));
        if (dish) openDishEditor(dish);
      })
    );

    $("ownerMenu").querySelectorAll("[data-del-dish]").forEach((b) =>
      b.addEventListener("click", () => {
        const id = b.getAttribute("data-del-dish");
        const dish = menuItems.find((x) => x.id === id);
        if (!dish) return;
        openSheet(`
          <h3>Delete ${esc(dish.name)}?</h3>
          <p class="note">This removes the dish from the live customer menu immediately.</p>
          <div class="btn-row">
            <button class="btn danger" id="confirmDelDish" style="flex:1;">Delete Dish</button>
            <button class="btn secondary" id="cancelDelDish">Cancel</button>
          </div>`);
        $("cancelDelDish").addEventListener("click", closeSheet);
        $("confirmDelDish").addEventListener("click", () => {
          if (!menuFromDb) {
            const next = menuItems.filter((x) => x.id !== id);
            db.ref("menu").set(menuToDbMap(next)).then(() => { closeSheet(); showToast("Dish removed"); });
          } else {
            db.ref(`menu/${id}`).remove().then(() => { closeSheet(); showToast("Dish deleted"); });
          }
        });
      })
    );
  }

  function openDishEditor(dish) {
    const isNew = !dish;
    const draft = dish
      ? { ...dish, variants: dish.variants.map((v) => ({ ...v })), addons: [...(dish.addons || [])] }
      : { id: "", name: "", category: "Starters", desc: "", veg: true, spice: true, addons: [], variants: [{ label: "Full", price: 180 }], photo: "", available: true, sortOrder: menuItems.length + 1 };

    const renderForm = () => {
      const catOpts = ["Starters", "Chef's Mains", "South Indian Signatures", "Breads & Rice", "Beverages", "Desserts"];
      menuItems.forEach((m) => {
        if (m.category && !catOpts.includes(m.category)) catOpts.push(m.category);
      });
      if (draft.category && !catOpts.includes(draft.category)) catOpts.push(draft.category);

      openSheet(`
        <h3>${isNew ? "Add New Dish" : "Edit Dish & Prices"}</h3>
        <label class="lbl-sm">Dish Name</label>
        <input class="field" id="edName" type="text" value="${esc(draft.name)}" placeholder="e.g. Truffle Mushroom Kulcha">
        <label class="lbl-sm">Category (pick or type custom)</label>
        <input class="field" id="edCat" list="edCatList" value="${esc(draft.category)}" placeholder="e.g. Starters">
        <datalist id="edCatList">
          ${catOpts.map((c) => `<option value="${esc(c)}">`).join("")}
        </datalist>
        <label class="lbl-sm">Description</label>
        <textarea class="field" id="edDesc" placeholder="Short appetizing description">${esc(draft.desc)}</textarea>
        <div style="display:flex;gap:12px;margin-bottom:10px;flex-wrap:wrap;">
          <label class="opt-check" style="border:none;padding:0;gap:6px;"><input type="checkbox" id="edVeg"${draft.veg ? " checked" : ""}> Vegetarian</label>
          <label class="opt-check" style="border:none;padding:0;gap:6px;"><input type="checkbox" id="edSpice"${draft.spice ? " checked" : ""}> Spice Option</label>
          <label class="opt-check" style="border:none;padding:0;gap:6px;"><input type="checkbox" id="edAvail"${draft.available ? " checked" : ""}> Available</label>
        </div>
        <div class="opt-group">
          <div class="lbl">Sizes &amp; Prices (₹)</div>
          <div id="varRows">
            ${draft.variants
              .map(
                (v, idx) => `<div style="display:flex;gap:8px;margin-bottom:8px;align-items:center;">
                  <input class="field" data-vlabel="${idx}" type="text" value="${esc(v.label)}" placeholder="Size (Half/Full/Cup)" style="margin-bottom:0;flex:1;">
                  <input class="field" data-vprice="${idx}" type="number" min="0" value="${v.price}" placeholder="Price" style="margin-bottom:0;width:110px;">
                  ${draft.variants.length > 1 ? `<button type="button" class="btn danger sm" data-vdel="${idx}">✕</button>` : ""}
                </div>`
              )
              .join("")}
          </div>
          <button type="button" class="btn secondary sm" id="addVarBtn">+ Add Size / Price</button>
        </div>
        <div class="opt-group">
          <div class="lbl">Allowed Add-ons</div>
          ${Object.keys(ADDONS)
            .map(
              (a) => `<label class="opt-check"><span>${esc(ADDONS[a].label)} (+${fmt(ADDONS[a].price)})</span><input type="checkbox" data-ed-addon="${a}"${
                draft.addons.includes(a) ? " checked" : ""
              }></label>`
            )
            .join("")}
        </div>
        <label class="lbl-sm">Photo URL (optional)</label>
        <input class="field" id="edPhoto" type="url" value="${esc(draft.photo)}" placeholder="https://... (leave blank for icon)">
        <p class="note" id="edErr" style="color:var(--bad);font-weight:700;"></p>
        <div class="btn-row">
          <button class="btn green" id="saveDishBtn" style="flex:1;">Save Dish</button>
          <button class="btn secondary" id="cancelDishBtn">Cancel</button>
        </div>`);

      const syncDraftInputs = () => {
        draft.name = $("edName").value;
        draft.category = $("edCat").value;
        draft.desc = $("edDesc").value;
        draft.veg = $("edVeg").checked;
        draft.spice = $("edSpice").checked;
        draft.available = $("edAvail").checked;
        draft.photo = $("edPhoto").value;
        $("sheet").querySelectorAll("[data-vlabel]").forEach((inp) => {
          draft.variants[Number(inp.getAttribute("data-vlabel"))].label = inp.value;
        });
        $("sheet").querySelectorAll("[data-vprice]").forEach((inp) => {
          draft.variants[Number(inp.getAttribute("data-vprice"))].price = Number(inp.value) || 0;
        });
        draft.addons = [];
        $("sheet").querySelectorAll("[data-ed-addon]").forEach((cb) => {
          if (cb.checked) draft.addons.push(cb.getAttribute("data-ed-addon"));
        });
      };

      $("addVarBtn").addEventListener("click", () => {
        syncDraftInputs();
        draft.variants.push({ label: "Full", price: 100 });
        renderForm();
      });
      $("sheet").querySelectorAll("[data-vdel]").forEach((b) =>
        b.addEventListener("click", () => {
          syncDraftInputs();
          draft.variants.splice(Number(b.getAttribute("data-vdel")), 1);
          renderForm();
        })
      );
      $("cancelDishBtn").addEventListener("click", closeSheet);
      $("saveDishBtn").addEventListener("click", () => {
        syncDraftInputs();
        const cleanName = draft.name.trim();
        if (!cleanName) {
          $("edErr").textContent = "Dish name is required.";
          return;
        }
        const cleanVariants = draft.variants
          .map((v) => ({ label: v.label.trim() || "Regular", price: Math.max(0, Number(v.price) || 0) }))
          .filter((v) => v.price >= 0);
        if (!cleanVariants.length) {
          $("edErr").textContent = "Add at least one size and price.";
          return;
        }

        const id = draft.id || `${dishKey(cleanName)}_${Date.now().toString(36).slice(-4)}`;
        const payload = {
          id: id,
          name: cleanName,
          category: draft.category || "Specials",
          desc: draft.desc.trim(),
          veg: draft.veg,
          spice: draft.spice,
          addons: draft.addons,
          variants: cleanVariants,
          photo: draft.photo.trim(),
          available: draft.available,
          sortOrder: draft.sortOrder || menuItems.length + 1
        };

        if (!menuFromDb) {
          const base = menuToDbMap(menuItems);
          base[id] = payload;
          db.ref("menu").set(base).then(() => { closeSheet(); showToast("Menu saved to Firebase"); });
        } else {
          db.ref(`menu/${id}`).set(payload).then(() => { closeSheet(); showToast(`${cleanName} updated`); });
        }
      });
    };

    renderForm();
  }

  /* ---- Tab 5: Owner Dashboard ---- */
  function renderDash() {
    const start = todayStartIST();
    const billsToday = Object.values(ownerBills).filter((b) => b.ts >= start);
    const salesToday = billsToday.reduce((s, b) => s + (Number(b.total) || 0), 0);
    const activeMap = activeByTable();
    const liveTables = Object.keys(activeMap).length;
    const liveSales = Object.values(activeMap).reduce((s, orders) => s + sums(mergedItems(orders)).total, 0);

    const dishCount = {};
    const countItems = (items) => (items || []).forEach((it) => { dishCount[it.name] = (dishCount[it.name] || 0) + (it.qty || 0); });
    billsToday.forEach((b) => countItems(b.items));
    Object.values(activeMap).forEach((orders) => orders.forEach((o) => countItems(o.items)));
    const top = Object.keys(dishCount).map((n) => ({ name: n, qty: dishCount[n] })).sort((a, b) => b.qty - a.qty).slice(0, 5);

    const payBreak = {};
    billsToday.forEach((b) => {
      const m = b.payment || "Other";
      payBreak[m] = (payBreak[m] || 0) + (Number(b.total) || 0);
    });

    const repeat = Object.keys(ownerLoyalty).filter((p) => (ownerLoyalty[p].totalOrders || ownerLoyalty[p].stamps || 0) >= 2).length;
    const reviews = Object.values(ownerReviews).sort((a, b) => b.ts - a.ts).slice(0, 5);
    const nameByPhone = {};
    Object.values(ownerOrders).forEach((o) => {
      const p = normalizePhone(o && o.phone);
      if (p.length >= 10 && o.name) nameByPhone[p] = o.name;
    });
    const loyaltyGuests = Object.keys(ownerLoyalty)
      .map((p) => {
        const lo = ownerLoyalty[p] || {};
        const totalOrders = Number(lo.totalOrders) || Number(lo.stamps) || 0;
        return {
          phone: p,
          name: lo.name || nameByPhone[p] || "Guest",
          stamps: Number(lo.stamps) || 0,
          free: !!lo.free,
          totalOrders,
          lastTs: Number(lo.lastTs) || 0
        };
      })
      .filter((g) => g.phone.length >= 10)
      .sort((a, b) => (b.totalOrders >= 2) - (a.totalOrders >= 2) || b.lastTs - a.lastTs);

    $("ownerDash").innerHTML = `
      <div class="stat-grid">
        <div class="stat-cell"><div class="sv">${fmt(salesToday)}</div><div class="sl">Sales Today (${billsToday.length} bills)</div></div>
        <div class="stat-cell"><div class="sv">${fmt(liveSales)}</div><div class="sl">Live Tables Value</div></div>
        <div class="stat-cell"><div class="sv">${liveTables} / ${FINE_DINE_CONFIG.tables.length}</div><div class="sl">Active Tables Now</div></div>
        <div class="stat-cell"><div class="sv">${repeat}</div><div class="sl">Repeat Loyalty Guests</div></div>
      </div>

      <h2 class="section">Repeat Customers &amp; Visit-Again WhatsApp</h2>
      <div class="card highlight-green">
        ${
          loyaltyGuests.length
            ? loyaltyGuests
                .slice(0, 20)
                .map(
                  (g) => `<div class="toggle-row">
                    <span>
                      <b>${esc(g.name)}</b> · ${esc(g.phone)}
                      <span class="sub" style="display:block;font-size:12px;color:var(--muted);">
                        ${g.totalOrders >= 2 ? `Repeat (${g.totalOrders} orders)` : `${g.totalOrders} order`} · ${
                          g.free
                            ? `<b style="color:var(--orange-700);">FREE ${esc(FINE_DINE_CONFIG.loyaltyReward)} ready!</b>`
                            : `${g.stamps}/${FINE_DINE_CONFIG.loyaltyTarget} toward Free ${esc(FINE_DINE_CONFIG.loyaltyReward)}`
                        }${g.lastTs ? ` · ${fmtDateTime(g.lastTs)}` : ""}
                      </span>
                    </span>
                    <button class="btn sm" data-wa-visit="${esc(g.phone)}">Visit-Again WhatsApp</button>
                  </div>`
                )
                .join("")
            : `<div class="empty">No loyalty guests yet. Close a bill with a customer's mobile number to track visits and send visit-again offers.</div>`
        }
      </div>

      <h2 class="section">Top Dishes Today</h2>
      <div class="card">
        ${top.length ? top.map((d, i) => `<div class="itemline"><span>${i + 1}. ${esc(d.name)}</span><span class="amt">× ${d.qty}</span></div>`).join("") : `<div class="empty">No orders recorded yet today.</div>`}
      </div>

      <h2 class="section">Payment Breakdown Today</h2>
      <div class="card">
        ${
          Object.keys(payBreak).length
            ? Object.keys(payBreak).map((k) => `<div class="itemline"><span>${esc(k)}</span><span class="amt">${fmt(payBreak[k])}</span></div>`).join("")
            : `<div class="empty">No closed bills yet today.</div>`
        }
      </div>

      <h2 class="section">Recent Guest Reviews</h2>
      <div class="card">
        ${
          reviews.length
            ? reviews
                .map(
                  (r) => `<div class="itemline"><span>${"★".repeat(r.stars || 0)}${"☆".repeat(5 - (r.stars || 0))} · ${esc(
                    (r.chips || []).join(", ")
                  )}${r.text ? `<span class="sub">${esc(r.text)}</span>` : ""}<span class="sub">${esc(r.table || "")} · ${fmtDateTime(r.ts)}</span></span></div>`
                )
                .join("")
            : `<div class="empty">No reviews submitted yet.</div>`
        }
      </div>`;

    $("ownerDash").querySelectorAll("[data-wa-visit]").forEach((b) =>
      b.addEventListener("click", () => {
        const p = b.getAttribute("data-wa-visit");
        const g = loyaltyGuests.find((x) => x.phone === p);
        if (!g) return;
        const left = Math.max(1, FINE_DINE_CONFIG.loyaltyTarget - g.stamps);
        const loyaltyNote = g.free
          ? `Your FREE ${FINE_DINE_CONFIG.loyaltyReward} (6th order loyalty reward) is unlocked and waiting for your next visit!`
          : `You have ${g.stamps}/${FINE_DINE_CONFIG.loyaltyTarget} orders completed — just ${left} more ${left === 1 ? "order" : "orders"} to unlock a FREE ${FINE_DINE_CONFIG.loyaltyReward}!`;
        const offerNote = settings.offer ? `\nSpecial Offer: ${settings.offer}` : "";
        const msg =
          `Hi ${g.name !== "Guest" ? g.name : "there"}! Thank you for dining at ${settings.name}.\n` +
          `We would love to welcome you back soon!\n` +
          `${loyaltyNote}${offerNote}\n` +
          `View menu & order anytime: ${normalizedBase()}`;
        window.open(`https://wa.me/${waPhone(p)}?text=${encodeURIComponent(msg)}`, "_blank");
      })
    );
  }

  /* ---- Tab 6: Closed Bills & CSV ---- */
  function renderBills() {
    const bills = Object.keys(ownerBills).map((id) => ({ ...ownerBills[id], id: id })).sort((a, b) => b.ts - a.ts);
    let html = `<div class="btn-row" style="margin-bottom:12px;"><button class="btn secondary" id="csvBtn">Download All Bills (CSV)</button></div>`;
    if (!bills.length) {
      $("ownerBills").innerHTML = html + `<div class="empty">No closed bills yet. Close any table bill to archive it here.</div>`;
    } else {
      html += bills
        .map(
          (b) => `
          <div class="card">
            <div class="row1">
              <span class="tname" style="font-size:19px;">${b.table === "TAKEAWAY" ? "Takeaway" : `Table ${esc(b.table)}`}</span>
              <span class="ttotal">${fmt(b.total)}</span>
            </div>
            <div class="tsub">${fmtDateTime(b.ts)} · GST ${fmt(b.gst)}${b.tip ? ` · Tip ${fmt(b.tip)}` : ""}${b.payment ? ` · ${esc(b.payment)}` : ""}</div>
            ${(b.items || [])
              .map((it) => `<div class="itemline"><span>${esc(itemLabel(it))} <span class="q">× ${it.qty}</span></span><span class="amt">${fmt(it.price * it.qty)}</span></div>`)
              .join("")}
          </div>`
        )
        .join("");
      $("ownerBills").innerHTML = html;
    }
    $("csvBtn").addEventListener("click", () => {
      const sorted = Object.values(ownerBills).sort((a, b) => a.ts - b.ts);
      const q = (v) => `"${String(v == null ? "" : v).replace(/"/g, '""')}"`;
      let csv = "Date,Table,Items,Subtotal,GST,Tip,Total,Payment\n";
      sorted.forEach((b) => {
        const items = (b.items || []).map((it) => `${itemLabel(it)} x${it.qty}`).join("; ");
        csv += [fmtDateTime(b.ts), b.table, items, b.subtotal, b.gst, b.tip || 0, b.total, b.payment || ""].map(q).join(",") + "\n";
      });
      const blob = new Blob([csv], { type: "text/csv" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "fine-dine-bills.csv";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    });
  }

  /* ---- Tab 7: Professional QR Codes & Clean Links (Main + S1-S7) ---- */
  function buildQrSvg(url) {
    if (typeof qrcode === "function") {
      try {
        const qr = qrcode(0, "M");
        qr.addData(url);
        qr.make();
        return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
      } catch (e) {}
    }
    return `<div style="font-size:11px;color:var(--muted);padding:10px;">QR ready when online</div>`;
  }

  function downloadQrCard(card) {
    if (typeof qrcode !== "function") {
      showToast("QR generator not loaded");
      return;
    }
    try {
      const qr = qrcode(0, "M");
      qr.addData(card.url);
      qr.make();
      const count = qr.getModuleCount();
      const w = 600;
      const h = 760;
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");

      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#14532D";
      ctx.lineWidth = 8;
      ctx.strokeRect(16, 16, w - 32, h - 32);

      ctx.fillStyle = "#14532D";
      ctx.textAlign = "center";
      ctx.font = "bold 40px Georgia, serif";
      ctx.fillText(settings.name || "Fine Dine", w / 2, 84);

      ctx.fillStyle = "#EA580C";
      ctx.font = "bold 24px sans-serif";
      ctx.fillText(card.printLabel, w / 2, 126);

      const qrSize = 400;
      const qrX = (w - qrSize) / 2;
      const qrY = 160;
      const pad = 16;
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(qrX - pad, qrY - pad, qrSize + pad * 2, qrSize + pad * 2);
      ctx.strokeStyle = "#14532D";
      ctx.lineWidth = 4;
      ctx.strokeRect(qrX - pad, qrY - pad, qrSize + pad * 2, qrSize + pad * 2);

      const cell = qrSize / count;
      ctx.fillStyle = "#111827";
      for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
          if (qr.isDark(r, c)) {
            ctx.fillRect(qrX + c * cell, qrY + r * cell, Math.ceil(cell), Math.ceil(cell));
          }
        }
      }

      ctx.fillStyle = "#111827";
      ctx.font = "bold 22px sans-serif";
      ctx.fillText("Scan to Order • No App Install", w / 2, 628);

      ctx.fillStyle = "#4B5563";
      ctx.font = "16px monospace";
      ctx.fillText(card.url.length > 46 ? card.url.slice(0, 43) + "..." : card.url, w / 2, 668);

      if (settings.wifi) {
        ctx.fillStyle = "#14532D";
        ctx.font = "bold 18px sans-serif";
        ctx.fillText("Wi-Fi: " + settings.wifi, w / 2, 708);
      }

      const a = document.createElement("a");
      a.href = canvas.toDataURL("image/png");
      a.download = card.filename;
      a.click();
      showToast(`Downloaded ${card.title} QR`);
    } catch (e) {
      const svg = buildQrSvg(card.url);
      const blob = new Blob([svg], { type: "image/svg+xml" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = card.filename.replace(/\.png$/, ".svg");
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    }
  }

  function printQrCards(cards) {
    $("printArea").innerHTML =
      `<div class="print-qr-grid">` +
      cards
        .map(
          (c) => `
          <div class="print-qr-card">
            <div style="font-family:'Fraunces',serif;font-size:22px;font-weight:700;color:#14532D;">${esc(settings.name)}</div>
            <div style="font-size:13px;color:#EA580C;font-weight:700;margin-top:2px;">${esc(c.printLabel)}</div>
            <div class="qr-box">${buildQrSvg(c.url)}</div>
            <div style="font-size:12px;font-weight:700;">Scan to Order • No App Install</div>
            <div style="font-size:10px;color:#666;word-break:break-all;margin-top:4px;">${esc(c.url)}</div>
            ${settings.wifi ? `<div style="font-size:11px;color:#555;margin-top:4px;">Wi-Fi: ${esc(settings.wifi)}</div>` : ""}
          </div>`
        )
        .join("") +
      `</div>`;
    window.print();
  }

  function renderQrLinks() {
    const base = normalizedBase();
    const adminUrl = base + "admin.html";
    const takeawayUrl = base + "?table=TAKEAWAY";

    const qrCards = [
      { key: "MAIN", title: "Main Menu QR", printLabel: "MAIN MENU • PICK TABLE", url: base, filename: "fine-dine-qr-main.png" },
      ...FINE_DINE_CONFIG.tables.map((t) => ({
        key: t,
        title: `Table ${t}`,
        printLabel: `TABLE ${t}`,
        url: `${base}?table=${t}`,
        filename: `fine-dine-qr-${t}.png`
      })),
      { key: "TAKEAWAY", title: "Takeaway QR", printLabel: "TAKEAWAY PICKUP", url: takeawayUrl, filename: "fine-dine-qr-takeaway.png" }
    ];

    const cardsHtml = qrCards
      .map(
        (c) => `
          <div class="card qr-card">
            <div class="tname">${esc(c.title)}</div>
            <div class="qr-box">${buildQrSvg(c.url)}</div>
            <div class="link-code">${esc(c.url)}</div>
            <div class="btn-row" style="justify-content:center;">
              <button class="btn secondary sm" data-copy-link="${esc(c.url)}">Copy</button>
              <button class="btn secondary sm" data-dl-qr="${esc(c.key)}">Download</button>
              <button class="btn secondary sm" data-print-qr="${esc(c.key)}">Print</button>
              <a class="btn green sm" href="${esc(c.url)}" target="_blank">Open</a>
            </div>
          </div>`
      )
      .join("");

    $("ownerQr").innerHTML = `
      <div class="card highlight-green">
        <div class="dish-name">Public Customer &amp; Admin Links + Printable QR Cards</div>
        <label class="lbl-sm" style="margin-top:8px;">Public Customer Base URL</label>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <input class="field" id="qrBaseInput" type="url" value="${esc(base)}" style="margin-bottom:0;flex:1;min-width:220px;">
          <button class="btn green" id="applyQrBaseBtn">Update Links</button>
          <button class="btn secondary" id="resetQrBaseBtn">Public URL</button>
          <button class="btn" id="printAllQrBtn">Print All QR Cards (Main + S1–S7)</button>
        </div>
        <div class="toggle-row" style="margin-top:10px;">
          <span><b>Public Customer Main:</b> <span class="tsub">${esc(base)}</span></span>
          <button class="btn secondary sm" data-copy-link="${esc(base)}">Copy Main Link</button>
        </div>
        <div class="toggle-row">
          <span><b>Public Admin Portal:</b> <span class="tsub">${esc(adminUrl)}</span></span>
          <button class="btn secondary sm" data-copy-link="${esc(adminUrl)}">Copy Admin Link</button>
        </div>
        <div class="toggle-row">
          <span><b>Takeaway Menu:</b> <span class="tsub">${esc(takeawayUrl)}</span></span>
          <button class="btn secondary sm" data-copy-link="${esc(takeawayUrl)}">Copy Takeaway</button>
        </div>
      </div>
      <div class="qr-grid">${cardsHtml}</div>`;

    $("applyQrBaseBtn").addEventListener("click", () => {
      qrBaseUrl = $("qrBaseInput").value.trim();
      localStorage.setItem("fd_qr_base", qrBaseUrl);
      renderQrLinks();
      showToast("QR links updated");
    });

    $("resetQrBaseBtn").addEventListener("click", () => {
      qrBaseUrl = FINE_DINE_CONFIG.publicUrl;
      localStorage.setItem("fd_qr_base", qrBaseUrl);
      renderQrLinks();
      showToast("Reset to public URL");
    });

    $("ownerQr").querySelectorAll("[data-copy-link]").forEach((b) =>
      b.addEventListener("click", () => copyText(b.getAttribute("data-copy-link"), "Link copied"))
    );
    $("ownerQr").querySelectorAll("[data-dl-qr]").forEach((b) =>
      b.addEventListener("click", () => {
        const card = qrCards.find((x) => x.key === b.getAttribute("data-dl-qr"));
        if (card) downloadQrCard(card);
      })
    );
    $("ownerQr").querySelectorAll("[data-print-qr]").forEach((b) =>
      b.addEventListener("click", () => {
        const card = qrCards.find((x) => x.key === b.getAttribute("data-print-qr"));
        if (card) printQrCards([card]);
      })
    );
    $("printAllQrBtn").addEventListener("click", () => printQrCards(qrCards));
  }

  /* ---- Tab 8: Settings, Geofence & Staff PINs ---- */
  function renderSettings() {
    const g = settings.geofence;
    $("ownerSettings").innerHTML = `
      <h2 class="section">Restaurant Branding &amp; Payment</h2>
      <div class="card">
        <label class="lbl-sm">Restaurant Name</label>
        <input class="field" id="setName" type="text" value="${esc(settings.name)}">
        <label class="lbl-sm">Tagline</label>
        <input class="field" id="setSub" type="text" value="${esc(settings.subtitle)}">
        <label class="lbl-sm">Guest Wi-Fi Password</label>
        <input class="field" id="setWifi" type="text" value="${esc(settings.wifi)}" placeholder="Optional">
        <label class="lbl-sm">UPI ID (for Pay-at-Table button)</label>
        <input class="field" id="setUpi" type="text" value="${esc(settings.upiId)}" placeholder="e.g. finedine@okicici">
        <label class="lbl-sm">Today's Offer Banner (leave blank to hide)</label>
        <input class="field" id="setOffer" type="text" value="${esc(settings.offer)}" placeholder="e.g. Free Gulab Jamun on orders above ₹799">
        <button class="btn green btn-block" id="setSaveBtn">Save Branding &amp; Offer</button>
      </div>

      <h2 class="section">Location Ordering (GPS Range)</h2>
      <div class="card highlight-orange">
        <div class="toggle-row" style="border-top:none;padding-top:0;">
          <span><b>Verify Customer GPS Range</b><span class="sub" style="display:block;font-size:12px;color:var(--muted);">Blocks orders outside your allowed km range</span></span>
          <input type="checkbox" id="geoEnabled"${g.enabled ? " checked" : ""} style="width:20px;height:20px;accent-color:var(--green-700);">
        </div>
        <div class="toggle-row">
          <span>Allow Takeaway outside range</span>
          <input type="checkbox" id="geoTakeaway"${g.allowTakeawayOutside ? " checked" : ""} style="width:20px;height:20px;accent-color:var(--green-700);">
        </div>
        <label class="lbl-sm" style="margin-top:10px;">Restaurant Address</label>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
          <input class="field" id="geoAddress" type="text" value="${esc(g.address)}" placeholder="e.g. 12 MG Road, Indiranagar, Bengaluru" style="margin-bottom:0;flex:1;min-width:200px;">
          <button class="btn secondary sm" id="findGeoAddrBtn" type="button">🔍 Find GPS</button>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <div>
            <label class="lbl-sm">Restaurant Latitude</label>
            <input class="field" id="geoLat" type="number" step="any" value="${g.lat || ""}" placeholder="e.g. 12.9716">
          </div>
          <div>
            <label class="lbl-sm">Restaurant Longitude</label>
            <input class="field" id="geoLng" type="number" step="any" value="${g.lng || ""}" placeholder="e.g. 77.5946">
          </div>
        </div>
        <label class="lbl-sm">Allowed Range (km)</label>
        <input class="field" id="geoRadiusKm" type="number" step="0.1" min="0.05" value="${g.radiusKm}">
        <div class="btn-row">
          <button class="btn secondary" id="useMyGpsBtn" type="button">📍 Use My Current GPS Location</button>
          <button class="btn" id="saveGeoBtn" type="button" style="flex:1;">Save Location Settings</button>
        </div>
      </div>

      <h2 class="section">Staff Screen PINs (Stored Privately)</h2>
      <div class="card">
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;">
          <div><label class="lbl-sm">Owner PIN</label><input class="field" id="pinOwner" type="text" inputmode="numeric" value="${esc(ownerPins.owner)}"></div>
          <div><label class="lbl-sm">Kitchen PIN</label><input class="field" id="pinKitchen" type="text" inputmode="numeric" value="${esc(ownerPins.kitchen)}"></div>
          <div><label class="lbl-sm">Waiter PIN</label><input class="field" id="pinWaiter" type="text" inputmode="numeric" value="${esc(ownerPins.waiter)}"></div>
        </div>
        <button class="btn secondary btn-block" id="savePinsBtn" type="button">Save Staff PINs</button>
      </div>`;

    $("setSaveBtn").addEventListener("click", () => {
      db.ref("settings")
        .update({
          name: $("setName").value.trim() || FINE_DINE_CONFIG.brandName,
          subtitle: $("setSub").value.trim() || FINE_DINE_CONFIG.brandTagline,
          wifi: $("setWifi").value.trim(),
          upiId: $("setUpi").value.trim(),
          offer: $("setOffer").value.trim()
        })
        .then(() => showToast("Restaurant settings saved"));
    });

    $("findGeoAddrBtn").addEventListener("click", () => {
      const q = $("geoAddress").value.trim();
      if (!q) {
        showToast("Enter restaurant address first");
        return;
      }
      $("findGeoAddrBtn").disabled = true;
      $("findGeoAddrBtn").textContent = "Searching…";
      fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`)
        .then((r) => r.json())
        .then((list) => {
          if (list && list[0]) {
            $("geoLat").value = Number(list[0].lat).toFixed(6);
            $("geoLng").value = Number(list[0].lon).toFixed(6);
            showToast("GPS coordinates found from address");
          } else {
            showToast("Address not found — try Use My Current GPS Location");
          }
        })
        .catch(() => showToast("Lookup failed — tap Use My Current GPS Location"))
        .finally(() => {
          $("findGeoAddrBtn").disabled = false;
          $("findGeoAddrBtn").textContent = "🔍 Find GPS";
        });
    });

    $("useMyGpsBtn").addEventListener("click", () => {
      $("useMyGpsBtn").disabled = true;
      $("useMyGpsBtn").textContent = "Reading GPS…";
      getCurrentCoords()
        .then((pos) => {
          $("geoLat").value = pos.lat.toFixed(6);
          $("geoLng").value = pos.lng.toFixed(6);
          showToast("Restaurant GPS coordinates captured");
        })
        .catch((err) => showToast(err.message))
        .finally(() => {
          $("useMyGpsBtn").disabled = false;
          $("useMyGpsBtn").textContent = "📍 Use My Current GPS Location";
        });
    });

    $("saveGeoBtn").addEventListener("click", () => {
      const enabled = $("geoEnabled").checked;
      const lat = Number($("geoLat").value) || 0;
      const lng = Number($("geoLng").value) || 0;
      const radiusKm = Math.round(Math.max(0.05, Number($("geoRadiusKm").value) || 3) * 100) / 100;
      if (enabled && (!lat || !lng)) {
        showToast("Tap 'Use My Current GPS Location', Find GPS, or enter lat/lng first");
        return;
      }
      db.ref("settings/geofence")
        .set({
          enabled,
          allowTakeawayOutside: $("geoTakeaway").checked,
          address: $("geoAddress").value.trim(),
          lat,
          lng,
          radiusKm,
          radiusM: Math.round(radiusKm * 1000)
        })
        .then(() => showToast("Location settings saved"))
        .catch((err) => showToast("Save failed: " + err.message));
    });

    $("savePinsBtn").addEventListener("click", () => {
      const nextPins = {
        owner: $("pinOwner").value.trim() || FINE_DINE_CONFIG.defaultPins.owner,
        kitchen: $("pinKitchen").value.trim() || FINE_DINE_CONFIG.defaultPins.kitchen,
        waiter: $("pinWaiter").value.trim() || FINE_DINE_CONFIG.defaultPins.waiter
      };
      ownerPins = nextPins;
      try { localStorage.setItem("fd_pins", JSON.stringify(nextPins)); } catch (e) {}
      db.ref("adminConfig/pins").set(nextPins).catch(() => {});
      showToast("Staff PINs updated");
    });
  }

  /* ---- Admin Startup ---- */
  function startAdminDataListeners() {
    if (ownerStarted) return;
    ownerStarted = true;
    bindConnectionPill(db);

    const onDbErr = (err) => {
      if (err && String(err.code || err.message).includes("PERMISSION_DENIED")) {
        showToast("Firebase DB rules blocked read — allow authenticated reads/writes in RTDB Rules");
      }
    };

    db.ref("adminConfig/pins").on(
      "value",
      (snap) => {
        if (snap.val()) ownerPins = { ...FINE_DINE_CONFIG.defaultPins, ...snap.val() };
      },
      () => {}
    );

    function refreshAdminFor(source) {
      if (!ownerStarted || pinLocked) return;
      const activeEl = document.activeElement;
      if (currentTable) {
        const editingDetailInput =
          activeEl && (activeEl.id === "waPhoneInput" || activeEl.id === "splitInput");
        if (["orders", "requests", "loyalty", "settings"].includes(source) && !editingDetailInput) {
          renderOwner();
        }
        return;
      }
      const editingSettings =
        activeEl && $("ownerSettings") && $("ownerSettings").contains(activeEl);
      const editingQr = activeEl && $("ownerQr") && $("ownerQr").contains(activeEl);
      const map = {
        orders: ["live", "kds", "floor", "dash"],
        bills: ["dash", "bills"],
        requests: ["live", "floor"],
        loyalty: ["dash"],
        reviews: ["dash"],
        menu: ["menu"],
        settings: ["settings", "qr"]
      };
      const targets = map[source] || [];
      if (!targets.includes(ownerTab)) return;
      if (ownerTab === "settings" && editingSettings) return;
      if (ownerTab === "qr" && editingQr) return;
      renderOwner();
    }

    db.ref("settings").on("value", (snap) => {
      settings = parseSettings(snap.val());
      $("brandName").textContent = settings.name;
      $("subtitle").textContent = "Owner, Kitchen & Floor Portal";
      refreshAdminFor("settings");
    }, onDbErr);

    db.ref("menu").on("value", (snap) => {
      const raw = snap.val();
      const normalized = normalizeMenuData(raw);
      menuFromDb = normalized.length > 0;
      menuItems = menuFromDb ? normalized : FINE_DINE_MENU.slice();
      refreshAdminFor("menu");
    }, onDbErr);

    db.ref("orders").on("value", (snap) => {
      const prev = ownerOrders;
      ownerOrders = snap.val() || {};
      const firstLoad = !kdsLoaded;
      kdsLoaded = true;
      if (!firstLoad && (ownerRole === "owner" || ownerRole === "kitchen")) {
        Object.keys(ownerOrders).forEach((id) => {
          const o = ownerOrders[id];
          if (o && o.status === "placed" && !kdsKnown[id] && prev[id] === undefined) {
            playKdsChime();
          }
          kdsKnown[id] = true;
        });
      } else {
        Object.keys(ownerOrders).forEach((id) => {
          kdsKnown[id] = true;
        });
      }
      refreshAdminFor("orders");
    }, onDbErr);

    db.ref("bills").on("value", (snap) => { ownerBills = snap.val() || {}; refreshAdminFor("bills"); }, onDbErr);
    db.ref("requests").on("value", (snap) => { ownerRequests = snap.val() || {}; refreshAdminFor("requests"); }, onDbErr);
    db.ref("loyalty").on("value", (snap) => { ownerLoyalty = snap.val() || {}; refreshAdminFor("loyalty"); }, onDbErr);
    db.ref("reviews").on("value", (snap) => { ownerReviews = snap.val() || {}; refreshAdminFor("reviews"); }, onDbErr);

    setInterval(() => {
      if (ownerStarted && !pinLocked && ownerTab === "kds") renderKds();
    }, 30000);
  }

  if (pinLocked) {
    $("rolePill").classList.add("hidden");
    showAdminView("view-pin-lock");
  } else {
    showAdminView("view-owner");
    applyRoleTabs();
    renderOwner();
  }

  auth.onAuthStateChanged((user) => {
    if (user) {
      startAdminDataListeners();
      if (!pinLocked) renderOwner();
    } else {
      auth.signInAnonymously().catch(() => {
        startAdminDataListeners();
      });
    }
  });
}

/* ---------- 7. BOOTSTRAP ---------- */
(function bootstrap() {
  const page = document.body ? document.body.getAttribute("data-page") : "";
  if (page === "customer") initCustomerApp();
  else if (page === "admin") initAdminApp();
})();
