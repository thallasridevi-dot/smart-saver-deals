/**
 * DealsNest Interactive Frontend Engine
 * Handles location-based region detection, theme switching, search/filter/sort,
 * saved deals, promo copy, deal detail hydration, share links, and Skimlinks.
 */
(function () {
  "use strict";

  const CONFIG = window.DEALSNEST_CONFIG || window.SRINEST_CONFIG || {};
  const DEALS = Array.isArray(window.DEALSNEST_DEALS)
    ? window.DEALSNEST_DEALS
    : Array.isArray(window.SRINEST_DEALS)
      ? window.SRINEST_DEALS
      : [];

  const SAVED_KEY = "dealsnest_saved_deals_v1";
  const THEME_KEY = "dealsnest_theme_v1";
  const REGION_KEY = "dealsnest_region_v1";

  const CATEGORIES = [
    "All",
    "Tech & Electronics",
    "Software & SaaS",
    "Home & Kitchen",
    "Fashion & Beauty",
    "Travel",
    "Gaming"
  ];

  const REGION_LABELS = {
    US: "🇺🇸 United States",
    IN: "🇮🇳 India",
    UK: "🇬🇧 United Kingdom",
    CA: "🇨🇦 Canada",
    EU: "🇪🇺 Europe",
    AU: "🇦🇺 Australia",
    ALL: "🌍 All Regions"
  };

  const EU_COUNTRIES = new Set([
    "DE", "FR", "ES", "IT", "NL", "BE", "AT", "IE", "PT", "PL", "SE", "DK", "FI", "NO", "CH", "GR", "CZ"
  ]);

  function mapCountryCodeToRegion(code) {
    const c = String(code || "").toUpperCase();
    if (c === "GB" || c === "UK") return "UK";
    if (c === "US" || c === "IN" || c === "CA" || c === "AU") return c;
    if (EU_COUNTRIES.has(c)) return "EU";
    return "US";
  }

  function guessRegionFromLocale() {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
      if (tz.includes("Kolkata") || tz.includes("Calcutta")) return "IN";
      if (tz.includes("London")) return "UK";
      if (tz.includes("Toronto") || tz.includes("Vancouver") || tz.includes("Montreal") || tz.includes("Edmonton")) return "CA";
      if (tz.includes("Sydney") || tz.includes("Melbourne") || tz.includes("Brisbane") || tz.includes("Perth")) return "AU";
      if (tz.startsWith("Europe/")) return "EU";

      const lang = (navigator.language || "").toUpperCase();
      if (lang.endsWith("-IN")) return "IN";
      if (lang.endsWith("-GB")) return "UK";
      if (lang.endsWith("-CA")) return "CA";
      if (lang.endsWith("-AU")) return "AU";
    } catch {
      // fallback below
    }
    return "US";
  }

  function loadInitialRegionMode() {
    const params = new URLSearchParams(window.location.search);
    const paramReg = (params.get("region") || "").toUpperCase();
    if (paramReg && (REGION_LABELS[paramReg] || paramReg === "AUTO")) {
      return paramReg;
    }
    try {
      const saved = localStorage.getItem(REGION_KEY);
      if (saved && (REGION_LABELS[saved] || saved === "AUTO")) return saved;
    } catch {
      // ignore
    }
    return "AUTO";
  }

  const initialRegionMode = loadInitialRegionMode();
  const state = {
    query: "",
    category: "All",
    store: "All",
    sort: "trending",
    savedOnly: false,
    regionMode: initialRegionMode,
    detectedRegion: guessRegionFromLocale(),
    savedIds: loadSavedIds()
  };

  function getActiveRegion() {
    return state.regionMode === "AUTO" ? state.detectedRegion : state.regionMode;
  }

  function dealMatchesRegion(deal, region) {
    if (region === "ALL") return true;
    const regs = Array.isArray(deal.regions) && deal.regions.length ? deal.regions : ["GLOBAL"];
    return regs.includes(region) || regs.includes("GLOBAL");
  }

  function loadSavedIds() {
    try {
      const raw = localStorage.getItem(SAVED_KEY) || localStorage.getItem("srinest_saved_deals_v1");
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function persistSavedIds() {
    try {
      localStorage.setItem(SAVED_KEY, JSON.stringify(state.savedIds));
    } catch {
      // Ignore storage quota errors
    }
    updateSavedBadges();
  }

  function toggleSavedDeal(id) {
    const idx = state.savedIds.indexOf(id);
    if (idx === -1) {
      state.savedIds.push(id);
      showToast("Saved deal to your watchlist");
    } else {
      state.savedIds.splice(idx, 1);
      showToast("Removed deal from saved list");
    }
    persistSavedIds();
    if (document.getElementById("dealsGrid")) renderDeals();
    if (document.getElementById("dealDetailRoot")) renderDealDetail();
  }

  function updateSavedBadges() {
    document.querySelectorAll("[data-saved-count]").forEach((el) => {
      el.textContent = String(state.savedIds.length);
    });
  }

  // Toast
  let toastTimer = null;
  function showToast(message) {
    let toast = document.getElementById("dealsnestToast");
    if (!toast) {
      toast = document.createElement("div");
      toast.id = "dealsnestToast";
      toast.className = "toast";
      toast.setAttribute("role", "status");
      toast.setAttribute("aria-live", "polite");
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 2500);
  }

  // Clipboard Copy
  function copyText(text, successMsg) {
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(
        () => showToast(successMsg || "Copied to clipboard"),
        () => fallbackCopy(text, successMsg)
      );
    } else {
      fallbackCopy(text, successMsg);
    }
  }

  function fallbackCopy(text, successMsg) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      showToast(successMsg || "Copied to clipboard");
    } catch {
      showToast("Copy failed — please select and copy manually");
    }
    document.body.removeChild(ta);
  }

  // Formatting helpers
  function formatMoney(num, currency) {
    const sym = currency || "$";
    return sym + Number(num).toLocaleString("en-US", {
      minimumFractionDigits: num % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2
    });
  }

  function renderPriceRow(deal, large) {
    const currency = deal.currency || "$";
    const hasPrice = typeof deal.priceNow === "number" && deal.priceNow > 0;
    const hasOld = typeof deal.priceOld === "number" && deal.priceOld > (deal.priceNow || 0);
    const hasPct = typeof deal.discountPct === "number" && deal.discountPct > 0;
    const nowStyle = large ? ' style="font-size:1.9rem;"' : "";
    const nowLabel = hasPrice ? formatMoney(deal.priceNow, currency) : (hasPct ? `${deal.discountPct}% Off` : "Special Offer");
    const oldHtml = hasOld ? `<span class="price-old">${formatMoney(deal.priceOld, currency)}</span>` : "";
    const pctHtml = hasPct ? `<span class="discount-pill">${large ? "Save " + deal.discountPct + "%" : deal.discountPct + "% OFF"}</span>` : "";
    return `<div class="price-row"><span class="price-now"${nowStyle}>${nowLabel}</span>${oldHtml}${pctHtml}</div>`;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // Theme
  function initTheme() {
    let saved = null;
    try {
      saved = localStorage.getItem(THEME_KEY) || localStorage.getItem("srinest_theme_v1");
    } catch {
      saved = null;
    }
    const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    const theme = saved || (prefersDark ? "dark" : "light");
    applyTheme(theme);

    document.querySelectorAll("[data-theme-toggle]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const current = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
        const next = current === "dark" ? "light" : "dark";
        applyTheme(next);
        try {
          localStorage.setItem(THEME_KEY, next);
        } catch {
          // ignore
        }
      });
    });
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    document.querySelectorAll("[data-theme-toggle]").forEach((btn) => {
      btn.innerHTML = theme === "dark" ? "☀️ Light" : "🌙 Dark";
      btn.setAttribute("aria-label", theme === "dark" ? "Switch to light mode" : "Switch to dark mode");
    });
  }

  // Mobile Nav
  function initMobileNav() {
    const menuBtn = document.querySelector("[data-mobile-menu]");
    const navLinks = document.querySelector(".nav-links");
    if (!menuBtn || !navLinks) return;
    menuBtn.addEventListener("click", () => {
      const isOpen = navLinks.classList.toggle("open");
      menuBtn.setAttribute("aria-expanded", String(isOpen));
    });
  }

  // Optional One-Line Auto-Monetizer Loader (Skimlinks)
  function initAutoMonetizer() {
    const url = CONFIG.monetization && CONFIG.monetization.skimlinksScriptUrl;
    if (!url || !url.startsWith("https://")) return;
    const s = document.createElement("script");
    s.type = "text/javascript";
    s.async = true;
    s.src = url;
    document.body.appendChild(s);
  }

  // Region Detection (Instant timezone/locale + lightweight non-blocking IP country check)
  async function detectVisitorRegion() {
    updateRegionIndicators();
    if (state.regionMode !== "AUTO") return;

    try {
      const res = await fetch("https://api.country.is/", {
        signal: AbortSignal.timeout(1800)
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data && data.country) {
        const mapped = mapCountryCodeToRegion(data.country);
        if (mapped !== state.detectedRegion) {
          state.detectedRegion = mapped;
          updateRegionIndicators();
          refreshStoreOptions();
          renderSpotlight();
          renderDeals();
        }
      }
    } catch {
      // Keep timezone/locale region seamlessly on timeout or offline
    }
  }

  function updateRegionIndicators() {
    const active = getActiveRegion();
    const label = REGION_LABELS[active] || "🌍 Global";
    const modeSuffix = state.regionMode === "AUTO" ? " (Auto)" : "";

    const badge = document.getElementById("regionBadge");
    if (badge) {
      badge.textContent = `📍 ${label}${modeSuffix}`;
    }

    const heroPill = document.getElementById("heroRegionPill");
    if (heroPill) {
      heroPill.textContent = `✓ Hand-Checked Deals · ${label}${modeSuffix}`;
    }

    const regionSelect = document.getElementById("regionSelect");
    if (regionSelect && regionSelect.value !== state.regionMode) {
      regionSelect.value = state.regionMode;
    }
  }

  // Spotlight Deal (prioritizes local region spotlight, falls back to regional or global spotlight)
  function renderSpotlight() {
    const root = document.getElementById("spotlightCard");
    if (!root || !DEALS.length) return;

    const region = getActiveRegion();
    const regionalDeals = DEALS.filter((d) => dealMatchesRegion(d, region));
    const exactRegionSpotlight = regionalDeals.find(
      (d) => d.isSpotlight && Array.isArray(d.regions) && d.regions.includes(region)
    );
    const deal =
      exactRegionSpotlight ||
      regionalDeals.find((d) => d.isSpotlight) ||
      regionalDeals[0] ||
      DEALS[0];

    const detailHref = `deal.html?id=${encodeURIComponent(deal.id)}`;
    const mediaHtml = deal.image
      ? `<a href="${detailHref}" class="spotlight-media" style="display:block;">
          <img src="${escapeHtml(deal.image)}" alt="${escapeHtml(deal.title)}" loading="eager" onerror="this.parentElement.style.display='none'" />
        </a>`
      : "";

    root.innerHTML = `
      <div class="spotlight-header">
        <span class="spotlight-badge">🔥 ${escapeHtml(deal.badge || "Featured Deal")}</span>
        <span class="spotlight-store">${escapeHtml(deal.store)} · ${escapeHtml(deal.verifiedDate)}</span>
      </div>
      ${mediaHtml}
      <h2 class="spotlight-title"><a href="${detailHref}">${escapeHtml(deal.title)}</a></h2>
      <p class="spotlight-desc">${escapeHtml(deal.summary)}</p>
      ${renderPriceRow(deal, false)}
      <div class="deal-actions">
        <a class="btn btn-primary" href="${escapeHtml(deal.affiliateUrl)}" target="_blank" rel="sponsored nofollow noopener noreferrer">
          Claim Deal at ${escapeHtml(deal.store)} ↗
        </a>
        <a class="btn btn-secondary" href="${detailHref}">Read Review</a>
      </div>
    `;
  }

  function refreshStoreOptions() {
    const storeSelect = document.getElementById("storeSelect");
    if (!storeSelect) return;
    const region = getActiveRegion();
    const visibleDeals = DEALS.filter((d) => dealMatchesRegion(d, region));
    const stores = ["All", ...Array.from(new Set(visibleDeals.map((d) => d.store))).sort()];
    if (!stores.includes(state.store)) {
      state.store = "All";
    }
    storeSelect.innerHTML = stores
      .map((s) => `<option value="${escapeHtml(s)}">${s === "All" ? "All Stores" : escapeHtml(s)}</option>`)
      .join("");
    storeSelect.value = state.store;
  }

  // Category Pills & Store/Region Dropdowns
  function initFilters() {
    const pillsWrap = document.getElementById("categoryPills");
    const storeSelect = document.getElementById("storeSelect");
    const regionSelect = document.getElementById("regionSelect");
    const sortSelect = document.getElementById("sortSelect");
    const searchInput = document.getElementById("dealSearchInput");
    const clearBtn = document.getElementById("searchClearBtn");
    const savedToggle = document.getElementById("savedToggleBtn");

    if (!pillsWrap) return;

    const params = new URLSearchParams(window.location.search);
    if (params.get("category") && CATEGORIES.includes(params.get("category"))) {
      state.category = params.get("category");
    }
    if (params.get("q")) {
      state.query = params.get("q");
      if (searchInput) searchInput.value = state.query;
    }

    pillsWrap.innerHTML = CATEGORIES.map((cat) => {
      const active = state.category === cat ? "active" : "";
      return `<button type="button" class="cat-pill ${active}" data-category="${escapeHtml(cat)}">${escapeHtml(cat)}</button>`;
    }).join("");

    pillsWrap.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-category]");
      if (!btn) return;
      state.category = btn.getAttribute("data-category");
      pillsWrap.querySelectorAll(".cat-pill").forEach((el) => {
        el.classList.toggle("active", el.getAttribute("data-category") === state.category);
      });
      renderDeals();
    });

    if (regionSelect) {
      regionSelect.value = state.regionMode;
      regionSelect.addEventListener("change", () => {
        state.regionMode = regionSelect.value;
        try {
          localStorage.setItem(REGION_KEY, state.regionMode);
        } catch {
          // ignore
        }
        updateRegionIndicators();
        refreshStoreOptions();
        renderSpotlight();
        renderDeals();
        if (state.regionMode === "AUTO") {
          detectVisitorRegion();
        }
      });
    }

    refreshStoreOptions();
    if (storeSelect) {
      storeSelect.addEventListener("change", () => {
        state.store = storeSelect.value;
        renderDeals();
      });
    }

    if (sortSelect) {
      sortSelect.addEventListener("change", () => {
        state.sort = sortSelect.value;
        renderDeals();
      });
    }

    if (searchInput) {
      const syncClear = () => {
        if (clearBtn) clearBtn.classList.toggle("visible", searchInput.value.trim().length > 0);
      };
      syncClear();

      searchInput.addEventListener("input", () => {
        state.query = searchInput.value.trim();
        syncClear();
        renderDeals();
      });

      if (clearBtn) {
        clearBtn.addEventListener("click", () => {
          searchInput.value = "";
          state.query = "";
          syncClear();
          renderDeals();
          searchInput.focus();
        });
      }
    }

    const searchForm = document.getElementById("heroSearchForm");
    if (searchForm) {
      searchForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const dealsSection = document.getElementById("dealsSection");
        if (dealsSection) dealsSection.scrollIntoView({ behavior: "smooth" });
      });
    }

    if (savedToggle) {
      savedToggle.addEventListener("click", () => {
        state.savedOnly = !state.savedOnly;
        savedToggle.classList.toggle("is-active", state.savedOnly);
        savedToggle.setAttribute("aria-pressed", String(state.savedOnly));
        renderDeals();
      });
    }

    // Store Strip quick filter (switches to All Regions if store isn't in active region)
    document.querySelectorAll("[data-filter-store]").forEach((tile) => {
      tile.addEventListener("click", () => {
        const targetStore = tile.getAttribute("data-filter-store");
        if (targetStore !== "All") {
          const activeReg = getActiveRegion();
          const hasInReg = DEALS.some((d) => d.store === targetStore && dealMatchesRegion(d, activeReg));
          if (!hasInReg) {
            state.regionMode = "ALL";
            updateRegionIndicators();
            refreshStoreOptions();
          }
        }
        state.store = targetStore;
        if (storeSelect) storeSelect.value = targetStore;
        renderDeals();
        const dealsSection = document.getElementById("dealsSection");
        if (dealsSection) dealsSection.scrollIntoView({ behavior: "smooth" });
      });
    });
  }

  function getFilteredDeals() {
    const q = state.query.toLowerCase();
    const activeRegion = getActiveRegion();

    let list = DEALS.filter((d) => {
      if (!dealMatchesRegion(d, activeRegion)) return false;
      if (state.category !== "All" && d.category !== state.category) return false;
      if (state.store !== "All" && d.store !== state.store) return false;
      if (state.savedOnly && !state.savedIds.includes(d.id)) return false;
      if (q) {
        const hay = `${d.title} ${d.store} ${d.category} ${d.summary} ${d.network}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (state.sort === "discount") {
      list = list.slice().sort((a, b) => b.discountPct - a.discountPct);
    } else if (state.sort === "price-asc") {
      list = list.slice().sort((a, b) => a.priceNow - b.priceNow);
    } else if (state.sort === "price-desc") {
      list = list.slice().sort((a, b) => b.priceNow - a.priceNow);
    } else if (state.sort === "newest") {
      list = list.slice().sort((a, b) => (a.verifiedDate === "Today" ? -1 : 1));
    } else if (activeRegion !== "ALL") {
      // Featured sort puts exact local-region deals ahead of GLOBAL deals
      list = list.slice().sort((a, b) => {
        const aLocal = Array.isArray(a.regions) && a.regions.includes(activeRegion) ? 0 : 1;
        const bLocal = Array.isArray(b.regions) && b.regions.includes(activeRegion) ? 0 : 1;
        return aLocal - bLocal;
      });
    }

    return list;
  }

  function renderDeals() {
    const grid = document.getElementById("dealsGrid");
    const meta = document.getElementById("resultsMeta");
    if (!grid) return;

    const activeRegion = getActiveRegion();
    const regionPoolCount = DEALS.filter((d) => dealMatchesRegion(d, activeRegion)).length;
    const deals = getFilteredDeals();

    if (meta) {
      const label = state.savedOnly ? "saved deals" : "verified deals";
      meta.textContent = `Showing ${deals.length} of ${regionPoolCount} ${label}`;
    }

    if (!deals.length) {
      grid.innerHTML = `
        <div class="empty-state">
          <h3>No matching deals found</h3>
          <p>Try clearing your search query, switching categories, or choosing "All Regions".</p>
          <button type="button" class="btn btn-primary btn-sm" id="resetFiltersBtn">Reset All Filters</button>
        </div>
      `;
      const resetBtn = document.getElementById("resetFiltersBtn");
      if (resetBtn) {
        resetBtn.addEventListener("click", () => {
          state.query = "";
          state.category = "All";
          state.store = "All";
          state.savedOnly = false;
          const searchInput = document.getElementById("dealSearchInput");
          const storeSelect = document.getElementById("storeSelect");
          const savedToggle = document.getElementById("savedToggleBtn");
          const clearBtn = document.getElementById("searchClearBtn");
          if (searchInput) searchInput.value = "";
          if (clearBtn) clearBtn.classList.remove("visible");
          if (storeSelect) storeSelect.value = "All";
          if (savedToggle) savedToggle.classList.remove("is-active");
          document.querySelectorAll(".cat-pill").forEach((el) => {
            el.classList.toggle("active", el.getAttribute("data-category") === "All");
          });
          renderDeals();
        });
      }
      return;
    }

    grid.innerHTML = deals.map((d) => renderDealCard(d)).join("");
  }

  function renderDealCard(d) {
    const isSaved = state.savedIds.includes(d.id);
    const detailHref = `deal.html?id=${encodeURIComponent(d.id)}`;
    const badgeClass = d.badge === "Verified" ? "deal-badge verified" : "deal-badge";

    const promoHtml = d.promoCode
      ? `<div class="promo-box">
          <span>Code: <span class="promo-code">${escapeHtml(d.promoCode)}</span></span>
          <button type="button" class="copy-code-btn" data-copy-code="${escapeHtml(d.promoCode)}">Copy</button>
        </div>`
      : "";

    const hasImage = Boolean(d.image);
    const imgHtml = hasImage
      ? `<img class="deal-visual-img" src="${escapeHtml(d.image)}" alt="${escapeHtml(d.title)}" loading="lazy" onerror="this.style.display='none';this.parentElement.classList.remove('has-image');" />`
      : "";

    const regionTag = Array.isArray(d.regions) && d.regions.includes("GLOBAL")
      ? "Global"
      : Array.isArray(d.regions) && d.regions.length
        ? d.regions.join("/")
        : "Global";

    return `
      <article class="deal-card">
        <div class="deal-visual ${hasImage ? "has-image" : ""}" data-cat="${escapeHtml(d.category)}">
          ${imgHtml}
          <div class="deal-visual-top">
            <span class="store-chip">${escapeHtml(d.store)} · ${escapeHtml(regionTag)}</span>
            <span class="${badgeClass}">${escapeHtml(d.badge || "Deal")}</span>
          </div>
          <div class="deal-visual-bottom">
            <span>${escapeHtml(d.category)}</span>
            <span>${escapeHtml(d.expiresText)}</span>
          </div>
        </div>
        <div class="deal-body">
          <h3 class="deal-title">
            <a href="${detailHref}">${escapeHtml(d.title)}</a>
          </h3>
          <p class="deal-note">${escapeHtml(d.summary)}</p>
          ${renderPriceRow(d, false)}
          ${promoHtml}
          <div class="deal-actions">
            <a class="btn btn-primary btn-sm" href="${escapeHtml(d.affiliateUrl)}" target="_blank" rel="sponsored nofollow noopener noreferrer">
              Get Deal ↗
            </a>
            <a class="btn btn-secondary btn-sm" href="${detailHref}" aria-label="View details for ${escapeHtml(d.title)}">
              Details
            </a>
            <button
              type="button"
              class="save-btn ${isSaved ? "saved" : ""}"
              data-save-id="${escapeHtml(d.id)}"
              aria-label="${isSaved ? "Remove from saved deals" : "Save deal"}"
              title="${isSaved ? "Saved" : "Save deal"}"
            >
              ${isSaved ? "♥" : "♡"}
            </button>
          </div>
        </div>
      </article>
    `;
  }

  // Event delegation for deal cards (copy code & save deal)
  function initGridDelegation() {
    document.addEventListener("click", (e) => {
      const copyBtn = e.target.closest("[data-copy-code]");
      if (copyBtn) {
        const code = copyBtn.getAttribute("data-copy-code");
        copyText(code, `Promo code "${code}" copied!`);
        return;
      }

      const saveBtn = e.target.closest("[data-save-id]");
      if (saveBtn) {
        toggleSavedDeal(saveBtn.getAttribute("data-save-id"));
      }
    });
  }

  // Deal Detail Page Hydration
  function renderDealDetail() {
    const root = document.getElementById("dealDetailRoot");
    if (!root) return;

    const params = new URLSearchParams(window.location.search);
    const id = params.get("id");
    const deal = DEALS.find((d) => d.id === id) || DEALS[0];

    if (!deal) {
      root.innerHTML = `<div class="prose-card"><h1>Deal not found</h1><p><a href="index.html">Return to all deals</a></p></div>`;
      return;
    }

    document.title = `${deal.title} — ${CONFIG.brandName || "DealsNest"}`;
    const isSaved = state.savedIds.includes(deal.id);
    const shareUrl = window.location.href;

    const promoBlock = deal.promoCode
      ? `<div class="promo-box" style="margin-top:16px">
          <span>Use Promo Code: <span class="promo-code">${escapeHtml(deal.promoCode)}</span></span>
          <button type="button" class="copy-code-btn" data-copy-code="${escapeHtml(deal.promoCode)}">Copy Code</button>
        </div>`
      : "";

    const highlightsHtml = (deal.highlights || [])
      .map((item) => `<li>${escapeHtml(item)}</li>`)
      .join("");

    const detailImgHtml = deal.image
      ? `<div class="detail-hero-media">
          <img src="${escapeHtml(deal.image)}" alt="${escapeHtml(deal.title)}" onerror="this.parentElement.style.display='none'" />
        </div>`
      : "";

    const related = DEALS.filter((d) => d.id !== deal.id && d.category === deal.category).slice(0, 3);
    const regionLabel = Array.isArray(deal.regions) ? deal.regions.join(", ") : "Global";

    root.innerHTML = `
      <div class="breadcrumb">
        <a href="index.html">Home</a> /
        <a href="index.html?category=${encodeURIComponent(deal.category)}">${escapeHtml(deal.category)}</a> /
        <span>${escapeHtml(deal.store)}</span>
      </div>

      <div class="detail-layout">
        <div>
          <div class="prose-card">
            <div class="spotlight-header">
              <span class="spotlight-badge">${escapeHtml(deal.badge || "Verified Deal")}</span>
              <span class="spotlight-store">${escapeHtml(deal.store)} (${escapeHtml(regionLabel)}) · Checked ${escapeHtml(deal.verifiedDate)}</span>
            </div>
            <h1 style="margin:0 0 12px;font-size:clamp(1.45rem,2.6vw,2rem);line-height:1.25;">${escapeHtml(deal.title)}</h1>
            ${detailImgHtml}
            <p style="color:var(--text-muted);font-size:1.02rem;">${escapeHtml(deal.summary)}</p>

            <h2>Why DealsNest Recommends This Deal</h2>
            <p style="color:var(--text-muted);">${escapeHtml(deal.editorialNote)}</p>

            <h2>Key Highlights &amp; Specs</h2>
            <ul>${highlightsHtml}</ul>

            <p style="font-size:0.84rem;color:var(--text-subtle);margin-top:18px;">
              <strong>Affiliate Transparency:</strong> Clicking the merchant button below may earn DealsNest a small commission at no added cost to you. Prices and stock can change quickly—always confirm final checkout totals on ${escapeHtml(deal.store)}.
            </p>
          </div>
        </div>

        <aside>
          <div class="prose-card" style="position:sticky;top:88px;">
            ${renderPriceRow(deal, true)}
            <p style="margin:0 0 12px;font-size:0.86rem;color:var(--text-muted);">
              Merchant: <strong>${escapeHtml(deal.store)}</strong> · Region: <strong>${escapeHtml(regionLabel)}</strong> · <strong>${escapeHtml(deal.expiresText)}</strong>
            </p>
            ${promoBlock}
            <div class="deal-actions" style="margin-top:14px;">
              <a class="btn btn-primary" href="${escapeHtml(deal.affiliateUrl)}" target="_blank" rel="sponsored nofollow noopener noreferrer">
                Go to ${escapeHtml(deal.store)} Deal ↗
              </a>
              <button
                type="button"
                class="save-btn ${isSaved ? "saved" : ""}"
                data-save-id="${escapeHtml(deal.id)}"
                aria-label="Save deal"
              >
                ${isSaved ? "♥" : "♡"}
              </button>
            </div>

            <div class="share-row">
              <button type="button" class="btn btn-secondary btn-sm" id="copyShareUrlBtn">Copy Link</button>
              <a class="btn btn-secondary btn-sm" target="_blank" rel="noopener noreferrer"
                href="https://twitter.com/intent/tweet?text=${encodeURIComponent(deal.title)}&url=${encodeURIComponent(shareUrl)}">
                Share on X
              </a>
              <a class="btn btn-secondary btn-sm" target="_blank" rel="noopener noreferrer"
                href="https://api.whatsapp.com/send?text=${encodeURIComponent(deal.title + ' ' + shareUrl)}">
                WhatsApp
              </a>
            </div>
          </div>
        </aside>
      </div>

      ${
        related.length
          ? `<section class="section-block">
              <div class="section-head">
                <div>
                  <h2>More ${escapeHtml(deal.category)} Deals</h2>
                  <p>Similar curated offers currently live on DealsNest.</p>
                </div>
              </div>
              <div class="deals-grid">${related.map(renderDealCard).join("")}</div>
            </section>`
          : ""
      }
    `;

    const copyLinkBtn = document.getElementById("copyShareUrlBtn");
    if (copyLinkBtn) {
      copyLinkBtn.addEventListener("click", () => copyText(shareUrl, "Deal link copied! Share it anywhere."));
    }

    const currencyCodeMap = { "$": "USD", "₹": "INR", "£": "GBP", "CA$": "CAD", "A$": "AUD", "€": "EUR" };
    const ld = {
      "@context": "https://schema.org",
      "@type": "Product",
      name: deal.title,
      description: deal.summary,
      brand: { "@type": "Brand", name: deal.store },
      offers: {
        "@type": "Offer",
        priceCurrency: currencyCodeMap[deal.currency] || "USD",
        price: deal.priceNow,
        availability: "https://schema.org/InStock",
        url: shareUrl
      }
    };
    const script = document.createElement("script");
    script.type = "application/ld+json";
    script.textContent = JSON.stringify(ld);
    document.head.appendChild(script);
  }

  // Newsletter & Contact/Submit Forms
  function initForms() {
    const newsletterForm = document.getElementById("newsletterForm");
    if (newsletterForm) {
      newsletterForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const emailInput = newsletterForm.querySelector('input[type="email"]');
        const statusEl = document.getElementById("newsletterStatus");
        const email = emailInput ? emailInput.value.trim() : "";
        if (!email) return;

        const endpoint = CONFIG.forms && CONFIG.forms.newsletterEndpoint;
        if (endpoint) {
          try {
            await fetch(endpoint, {
              method: "POST",
              headers: { "Content-Type": "application/json", Accept: "application/json" },
              body: JSON.stringify({ email, region: getActiveRegion(), source: "dealsnest-newsletter" })
            });
          } catch {
            // Fall through to friendly confirmation message
          }
        }
        if (statusEl) {
          statusEl.textContent = `Thanks! ${email} is queued for weekly top deal alerts.`;
        }
        if (emailInput) emailInput.value = "";
        showToast("Subscribed to DealsNest deal alerts!");
      });
    }

    const submitDealForm = document.getElementById("submitDealForm");
    if (submitDealForm) {
      submitDealForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const status = document.getElementById("submitDealStatus");
        if (status) {
          status.textContent = "Thank you! Your deal submission has been received for editorial review.";
        }
        submitDealForm.reset();
        showToast("Deal submitted for review!");
      });
    }

    const contactForm = document.getElementById("contactForm");
    if (contactForm) {
      contactForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const status = document.getElementById("contactStatus");
        if (status) {
          status.textContent = `Message received! Our team typically responds within 1–2 business days (${CONFIG.contactEmail || "deals@dealbasket.cv"}).`;
        }
        contactForm.reset();
        showToast("Message sent!");
      });
    }
  }

  // Boot
  document.addEventListener("DOMContentLoaded", () => {
    initTheme();
    initMobileNav();
    updateSavedBadges();
    initGridDelegation();
    initFilters();
    renderSpotlight();
    renderDeals();
    renderDealDetail();
    initForms();
    initAutoMonetizer();
    detectVisitorRegion();
  });
})();
