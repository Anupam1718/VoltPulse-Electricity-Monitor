/* ==========================================================================
   Electricity Usage Monitor — Vanilla JavaScript Application
   GLA University • CSE Project
   Features: localStorage persistence, exact kWh/cost formulas, CRUD appliances,
             month comparison, tariff settings, and interactive Canvas charts.
   ========================================================================== */

(() => {
  "use strict";

  // -------------------- Storage Keys & Currency Metadata --------------------
  const STORAGE_KEYS = {
    appliances: "eum_gla_appliances_v1",
    months: "eum_gla_months_v1",
    tariff: "eum_gla_tariff_v1",
    budget: "eum_gla_budget_v1"
  };

  const CURRENCIES = {
    INR: { code: "INR", symbol: "₹" },
    USD: { code: "USD", symbol: "$" },
    EUR: { code: "EUR", symbol: "€" },
    GBP: { code: "GBP", symbol: "£" }
  };

  const CHART_PALETTE = [
    "#3b82f6", // Electric Blue
    "#06b6d4", // Cyan
    "#6366f1", // Indigo
    "#10b981", // Emerald
    "#f59e0b", // Amber
    "#ec4899", // Pink
    "#8b5cf6", // Violet
    "#14b8a6"  // Teal
  ];

  // -------------------- Realistic Initial Sample Data --------------------
  const DEFAULT_APPLIANCES = [
    { id: "app-1", name: "Split Air Conditioner", watts: 1500, hours: 5, qty: 1 },
    { id: "app-2", name: "Water Heater (Demo Load)", watts: 1000, hours: 2, qty: 1 },
    { id: "app-3", name: "Refrigerator", watts: 200, hours: 12, qty: 1 },
    { id: "app-4", name: "Ceiling Fans", watts: 75, hours: 10, qty: 3 },
    { id: "app-5", name: "Laptop & Study Setup", watts: 65, hours: 6, qty: 2 },
    { id: "app-6", name: "LED Room Lights", watts: 18, hours: 6, qty: 5 }
  ];

  const DEFAULT_MONTHS = [
    { id: "m-1", month: "Jul 2026", kwh: 560 },
    { id: "m-2", month: "Aug 2026", kwh: 595 },
    { id: "m-3", month: "Sep 2026", kwh: 515 },
    { id: "m-4", month: "Oct 2026", kwh: 448 },
    { id: "m-5", month: "Nov 2026", kwh: 405 },
    { id: "m-6", month: "Dec 2026", kwh: 465 }
  ];

  const DEFAULT_TARIFF = {
    rate: 7.5,
    currency: "INR"
  };

  const DEFAULT_BUDGET = {
    amount: 4000,
    currency: "INR"
  };

  const PAGE_META = {
    dashboard: {
      title: "Usage Dashboard",
      subtitle: "Real-time electricity consumption, cost forecast & appliance analytics"
    },
    appliances: {
      title: "Appliances Manager",
      subtitle: "Add, edit, and organize electrical appliances with instant kWh calculations"
    },
    compare: {
      title: "Compare Months",
      subtitle: "Track monthly electricity trends and compare usage across billing cycles"
    },
    tariff: {
      title: "Tariff Settings",
      subtitle: "Configure electricity cost per kWh and preferred display currency"
    },
    assistant: {
      title: "BieberWatt AI (WattWise AI)",
      subtitle: "Rule-based electricity analysis, smart recommendations & interactive assistant"
    },
    simulator: {
      title: "Energy Saving Simulator",
      subtitle: "Simulate appliance runtime adjustments and preview monthly & yearly bill savings"
    },
    carbon: {
      title: "Carbon Footprint Tracker",
      subtitle: "Estimated CO₂ emissions, environmental equivalents & reduction suggestions"
    },
    calendar: {
      title: "Smart Usage Calendar",
      subtitle: "Log daily electricity readings, track color-coded usage & monitor high-load alerts"
    },
    analytics: {
      title: "Advanced Analytics",
      subtitle: "Interactive charts for consumption, expenses, efficiency score & budget utilisation"
    }
  };

  // -------------------- Application State --------------------
  let state = {
    appliances: [],
    months: [],
    tariff: { ...DEFAULT_TARIFF },
    budget: { ...DEFAULT_BUDGET },
    activeSection: "dashboard",
    shareMetric: "kwh", // "kwh" | "cost"
    searchQuery: "",
    compareA: "",
    compareB: ""
  };

  // Hover hit-regions for interactive canvas tooltips
  let chartRegions = {
    share: [],
    applianceBar: [],
    compareBar: []
  };

  // -------------------- Core Calculation Functions --------------------
  /**
   * Daily energy consumption = (Watts × Hours × Quantity) / 1000
   * Demonstration: (1000 × 2 × 1) / 1000 = 2 kWh
   */
  function calculateDailyKWh(watts, hours, qty) {
    return (Number(watts) * Number(hours) * Number(qty)) / 1000;
  }

  /**
   * Monthly consumption = Daily consumption × 30
   */
  function calculateMonthlyKWh(dailyKWh) {
    return dailyKWh * 30;
  }

  /**
   * Estimated cost = Monthly consumption × Electricity tariff
   */
  function calculateEstimatedCost(monthlyKWh, tariffRate) {
    return monthlyKWh * Number(tariffRate);
  }

  function getCurrencySymbol() {
    return (CURRENCIES[state.tariff.currency] || CURRENCIES.INR).symbol;
  }

  function formatCurrency(amount) {
    const symbol = getCurrencySymbol();
    const locale = state.tariff.currency === "INR" ? "en-IN" : "en-US";
    return `${symbol}${Number(amount).toLocaleString(locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    })}`;
  }

  function formatCurrencyWithSettings(amount, rateCurrency) {
    const symbol = (CURRENCIES[rateCurrency] || CURRENCIES.INR).symbol;
    const locale = rateCurrency === "INR" ? "en-IN" : "en-US";
    return `${symbol}${Number(amount).toLocaleString(locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    })}`;
  }

  function formatNumber(num, decimals = 2) {
    return Number(num).toLocaleString("en-IN", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });
  }

  // -------------------- LocalStorage Persistence --------------------
  function loadState() {
    try {
      const savedApps = localStorage.getItem(STORAGE_KEYS.appliances);
      const savedMonths = localStorage.getItem(STORAGE_KEYS.months);
      const savedTariff = localStorage.getItem(STORAGE_KEYS.tariff);
      const savedBudget = localStorage.getItem(STORAGE_KEYS.budget);

      state.appliances = savedApps ? JSON.parse(savedApps) : structuredClone(DEFAULT_APPLIANCES);
      state.months = savedMonths ? JSON.parse(savedMonths) : structuredClone(DEFAULT_MONTHS);
      state.tariff = savedTariff ? JSON.parse(savedTariff) : { ...DEFAULT_TARIFF };
      state.budget = parseSavedBudget(savedBudget);
    } catch (err) {
      console.warn("Could not read localStorage, using sample data:", err);
      state.appliances = structuredClone(DEFAULT_APPLIANCES);
      state.months = structuredClone(DEFAULT_MONTHS);
      state.tariff = { ...DEFAULT_TARIFF };
      state.budget = { ...DEFAULT_BUDGET };
    }

    if (state.months.length >= 2) {
      state.compareA = state.months[state.months.length - 2].id;
      state.compareB = state.months[state.months.length - 1].id;
    } else if (state.months.length === 1) {
      state.compareA = state.months[0].id;
      state.compareB = state.months[0].id;
    }
  }

  function parseSavedBudget(rawValue) {
    if (!rawValue) return { ...DEFAULT_BUDGET };
    const parsed = JSON.parse(rawValue);
    const amount = typeof parsed === "number" ? parsed : Number(parsed && parsed.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return { ...DEFAULT_BUDGET };
    }
    return { amount, currency: "INR" };
  }

  function saveAppliances() {
    localStorage.setItem(STORAGE_KEYS.appliances, JSON.stringify(state.appliances));
  }

  function saveMonths() {
    localStorage.setItem(STORAGE_KEYS.months, JSON.stringify(state.months));
  }

  function saveTariff() {
    localStorage.setItem(STORAGE_KEYS.tariff, JSON.stringify(state.tariff));
  }

  function saveBudget() {
    localStorage.setItem(STORAGE_KEYS.budget, JSON.stringify(state.budget));
  }

  // -------------------- Derived Totals --------------------
  function computeSummary() {
    const enriched = state.appliances.map((item, idx) => {
      const dailyKwh = calculateDailyKWh(item.watts, item.hours, item.qty);
      const monthlyKwh = calculateMonthlyKWh(dailyKwh);
      const monthlyCost = calculateEstimatedCost(monthlyKwh, state.tariff.rate);
      return {
        ...item,
        dailyKwh,
        monthlyKwh,
        monthlyCost,
        color: CHART_PALETTE[idx % CHART_PALETTE.length]
      };
    });

    const totalDailyKwh = enriched.reduce((sum, a) => sum + a.dailyKwh, 0);
    const totalMonthlyKwh = calculateMonthlyKWh(totalDailyKwh);
    const totalMonthlyCost = calculateEstimatedCost(totalMonthlyKwh, state.tariff.rate);
    const sorted = [...enriched].sort((a, b) => b.monthlyKwh - a.monthlyKwh);

    return {
      enriched,
      sorted,
      totalDailyKwh,
      totalMonthlyKwh,
      totalMonthlyCost,
      topConsumer: sorted[0] || null
    };
  }

  // -------------------- Toast Helper --------------------
  function showToast(message, type = "success") {
    const container = document.getElementById("toastContainer");
    const toast = document.createElement("div");
    toast.className = `toast ${type}`;
    toast.textContent = message;
    container.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = "0";
      toast.style.transform = "translateX(14px)";
      toast.style.transition = "all 0.2s ease";
      setTimeout(() => toast.remove(), 220);
    }, 2800);
  }

  // -------------------- Navigation & Sidebar --------------------
  function switchSection(sectionKey) {
    if (!PAGE_META[sectionKey]) return;
    state.activeSection = sectionKey;

    // Update section visibility
    document.querySelectorAll(".page-section").forEach((sec) => {
      sec.classList.toggle("active", sec.id === `section-${sectionKey}`);
    });

    // Update sidebar active state
    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.section === sectionKey);
    });

    // Update header title & subtitle
    document.getElementById("pageTitle").textContent = PAGE_META[sectionKey].title;
    document.getElementById("pageSubtitle").textContent = PAGE_META[sectionKey].subtitle;

    // Close mobile sidebar if open
    closeMobileSidebar();

    // Redraw visible charts on next animation frame so canvas dimensions are accurate
    requestAnimationFrame(() => {
      if (sectionKey === "dashboard") {
        const summary = computeSummary();
        drawShareDoughnutChart(summary);
        drawApplianceBarChart(summary);
      } else if (sectionKey === "compare") {
        drawCompareMonthsChart();
      }
      window.dispatchEvent(new CustomEvent("wattmonitor:sectionchange", { detail: { sectionKey } }));
    });
  }

  function openMobileSidebar() {
    document.getElementById("sidebar").classList.add("open");
    document.getElementById("sidebarBackdrop").classList.add("open");
  }

  function closeMobileSidebar() {
    document.getElementById("sidebar").classList.remove("open");
    document.getElementById("sidebarBackdrop").classList.remove("open");
  }

  // -------------------- Rendering: All Sections --------------------
  function renderAll() {
    const summary = computeSummary();

    renderSidebarMeta(summary);
    renderDashboard(summary);
    renderAppliancesTable(summary);
    renderCompareSection();
    renderTariffSection(summary);

    // Notify add-on modules (such as BieberWatt AI) when appliance or tariff data changes
    window.dispatchEvent(new CustomEvent("wattmonitor:updated", { detail: summary }));
  }

  function renderSidebarMeta() {
    document.getElementById("sidebarApplianceCount").textContent = state.appliances.length;
    document.getElementById("sidebarTariffDisplay").textContent = `${formatCurrency(state.tariff.rate)} / kWh`;
  }

  // -------- Smooth Number Count-Up Animation --------
  const metricAnimFrames = new WeakMap();
  const metricPrevValues = new WeakMap();

  function prefersReducedMotion() {
    return typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function animateMetricValue(el, targetValue, formatter, options = {}) {
    if (!el) return;
    const target = Number(targetValue) || 0;
    const existingFrame = metricAnimFrames.get(el);
    if (existingFrame) cancelAnimationFrame(existingFrame);

    if (prefersReducedMotion()) {
      el.textContent = formatter(target);
      metricPrevValues.set(el, target);
      return;
    }

    const fromValue = options.fromZero
      ? 0
      : (metricPrevValues.has(el) ? metricPrevValues.get(el) : 0);
    const duration = options.duration || 560;

    if (Math.abs(target - fromValue) < 0.001) {
      el.textContent = formatter(target);
      metricPrevValues.set(el, target);
      return;
    }

    const startTime = performance.now();
    const tick = (now) => {
      const elapsed = Math.min((now - startTime) / duration, 1);
      const eased = 1 - Math.pow(1 - elapsed, 3);
      const current = fromValue + (target - fromValue) * eased;
      el.textContent = formatter(elapsed >= 1 ? target : current);
      if (elapsed < 1) {
        metricAnimFrames.set(el, requestAnimationFrame(tick));
      } else {
        metricAnimFrames.delete(el);
        metricPrevValues.set(el, target);
      }
    };

    metricAnimFrames.set(el, requestAnimationFrame(tick));
  }

  // -------- Section 1: Usage Dashboard --------
  function renderDashboard(summary, animOptions = {}) {
    animateMetricValue(
      document.getElementById("kpiDailyKwh"),
      summary.totalDailyKwh,
      (v) => `${formatNumber(v)} kWh`,
      animOptions
    );
    document.getElementById("kpiDailySub").textContent = `Across ${state.appliances.length} registered appliance${state.appliances.length === 1 ? "" : "s"}`;
    animateMetricValue(
      document.getElementById("kpiMonthlyKwh"),
      summary.totalMonthlyKwh,
      (v) => `${formatNumber(v)} kWh`,
      animOptions
    );
    animateMetricValue(
      document.getElementById("kpiMonthlyBill"),
      summary.totalMonthlyCost,
      (v) => formatCurrency(v),
      animOptions
    );
    document.getElementById("kpiBillSub").textContent = `At ${formatCurrency(state.tariff.rate)} per kWh`;

    if (summary.topConsumer && summary.totalMonthlyKwh > 0) {
      const sharePct = (summary.topConsumer.monthlyKwh / summary.totalMonthlyKwh) * 100;
      document.getElementById("kpiTopAppliance").textContent = summary.topConsumer.name;
      document.getElementById("kpiTopShare").textContent = `${formatNumber(sharePct, 1)}% of total (${formatNumber(summary.topConsumer.monthlyKwh)} kWh/mo)`;
    } else {
      document.getElementById("kpiTopAppliance").textContent = "No Appliances";
      document.getElementById("kpiTopShare").textContent = "Add an appliance to see insights";
    }

    // Breakdown list
    const listEl = document.getElementById("applianceBreakdownList");
    document.getElementById("breakdownTotalBadge").textContent = `${state.appliances.length} Devices`;

    if (summary.sorted.length === 0) {
      listEl.innerHTML = `<div class="empty-state">No appliances added yet. Click <strong>Add Appliance</strong> to start monitoring.</div>`;
    } else {
      listEl.innerHTML = summary.sorted
        .map((item) => {
          const pct = summary.totalMonthlyKwh > 0 ? (item.monthlyKwh / summary.totalMonthlyKwh) * 100 : 0;
          return `
            <div class="breakdown-item">
              <div class="breakdown-top">
                <span class="breakdown-name">${escapeHtml(item.name)} <small style="color:var(--text-muted)">(${item.watts}W × ${item.hours}h × ${item.qty})</small></span>
                <span class="breakdown-meta">${formatNumber(item.monthlyKwh)} kWh · ${formatCurrency(item.monthlyCost)}</span>
              </div>
              <div class="progress-track">
                <div class="progress-fill" style="width:${Math.max(pct, 2).toFixed(1)}%; background:${item.color};"></div>
              </div>
            </div>
          `;
        })
        .join("");
    }

    // Live formula demonstration (1000W × 2h = 2 kWh)
    const demoDaily = calculateDailyKWh(1000, 2, 1);
    const demoMonthly = calculateMonthlyKWh(demoDaily);
    const demoCost = calculateEstimatedCost(demoMonthly, state.tariff.rate);
    document.getElementById("demoFormulaOutput").innerHTML = `
      A <strong>1000 W</strong> appliance running for <strong>2 hours/day</strong> (Qty: 1) consumes
      <strong>${formatNumber(demoDaily)} kWh/day</strong>, which equals <strong>${formatNumber(demoMonthly)} kWh/month</strong>
      (Est. bill: <strong>${formatCurrency(demoCost)}</strong> at your current tariff).
    `;

    // Legend & Charts
    renderBudgetCard(summary, animOptions);
    renderShareLegend(summary);
    if (state.activeSection === "dashboard") {
      drawShareDoughnutChart(summary);
      drawApplianceBarChart(summary);
    }
  }

  function renderBudgetCard(summary, animOptions = {}) {
    const budgetInput = document.getElementById("monthlyBudgetInput");
    const tariffBudgetInput = document.getElementById("tariffBudgetInput");
    const badgeEl = document.getElementById("budgetStatusBadge");
    const tariffBadgeEl = document.getElementById("tariffBudgetBadge");
    const pctLabelEl = document.getElementById("budgetUsagePctLabel");
    const ratioEl = document.getElementById("budgetProgressRatio");
    const progressBarEl = document.getElementById("budgetProgressBar");
    const progressFillEl = document.getElementById("budgetProgressFill");
    const limitEl = document.getElementById("budgetLimitValue");
    const billEl = document.getElementById("budgetBillValue");
    const billNoteEl = document.getElementById("budgetBillNote");
    const diffTileEl = document.getElementById("budgetDiffTile");
    const diffLabelEl = document.getElementById("budgetDiffLabel");
    const diffValueEl = document.getElementById("budgetDiffValue");
    const diffSubEl = document.getElementById("budgetDiffSub");
    const bannerEl = document.getElementById("budgetStatusBanner");
    const statusTextEl = document.getElementById("budgetStatusText");

    if (!budgetInput || !badgeEl) return;

    const budgetInr = Number(state.budget && state.budget.amount) > 0
      ? Number(state.budget.amount)
      : DEFAULT_BUDGET.amount;

    if (document.activeElement !== budgetInput) {
      budgetInput.value = budgetInr;
    }
    if (tariffBudgetInput && document.activeElement !== tariffBudgetInput) {
      tariffBudgetInput.value = budgetInr;
    }

    const formattedBudget = formatCurrencyWithSettings(budgetInr, "INR");
    animateMetricValue(
      limitEl,
      budgetInr,
      (v) => formatCurrencyWithSettings(v, "INR"),
      animOptions
    );

    const syncBadges = (className, label) => {
      badgeEl.className = className;
      badgeEl.textContent = label;
      if (tariffBadgeEl) {
        tariffBadgeEl.className = className;
        tariffBadgeEl.textContent = label;
      }
    };

    if (state.tariff.currency !== "INR") {
      const formattedForeignBill = formatCurrency(summary.totalMonthlyCost);
      billEl.textContent = formattedForeignBill;
      billNoteEl.textContent = `Tariff set in ${state.tariff.currency}`;

      syncBadges("badge badge-amber", `Currency: ${state.tariff.currency}`);

      pctLabelEl.textContent = "INR comparison paused while tariff is non-INR";
      ratioEl.textContent = `${formattedForeignBill} vs ${formattedBudget}`;
      progressBarEl.setAttribute("aria-valuenow", "0");
      progressFillEl.className = "progress-fill budget-progress-fill near";
      progressFillEl.style.width = "0%";

      diffTileEl.className = "compare-stat budget-metric-tile near";
      diffLabelEl.textContent = "Budget Status";
      diffValueEl.textContent = "Switch to INR";
      diffSubEl.textContent = `Active tariff: ${state.tariff.currency}`;

      bannerEl.className = "budget-status-banner near";
      bannerEl.setAttribute("role", "status");
      bannerEl.querySelector(".budget-banner-icon").innerHTML = getBudgetBannerIcon("near");
      statusTextEl.textContent = `Your monthly budget is saved in ₹ (INR), while Tariff Settings uses ${state.tariff.currency}. Switch currency to INR (₹) for an exact comparison.`;
      return;
    }

    const estBill = summary.totalMonthlyCost;
    const formattedBill = formatCurrencyWithSettings(estBill, "INR");
    const usedPct = budgetInr > 0 ? (estBill / budgetInr) * 100 : 0;
    const clampedPct = Math.min(Math.max(usedPct, 0), 100);
    const diff = budgetInr - estBill;

    animateMetricValue(
      billEl,
      estBill,
      (v) => formatCurrencyWithSettings(v, "INR"),
      animOptions
    );
    billNoteEl.textContent = `At ${formatCurrencyWithSettings(state.tariff.rate, "INR")} / kWh`;
    ratioEl.textContent = `${formattedBill} / ${formattedBudget}`;
    progressBarEl.setAttribute("aria-valuenow", String(Math.round(usedPct)));

    if (estBill > budgetInr) {
      const exceededBy = estBill - budgetInr;
      const overPct = budgetInr > 0 ? (exceededBy / budgetInr) * 100 : 0;
      const formattedExcess = formatCurrencyWithSettings(exceededBy, "INR");

      syncBadges("badge badge-rose", "Monthly Budget Exceeded!");

      pctLabelEl.textContent = `${formatNumber(usedPct, 1)}% of budget (+${formatNumber(overPct, 1)}% over limit)`;
      progressFillEl.className = "progress-fill budget-progress-fill over";
      progressFillEl.style.width = "100%";

      diffTileEl.className = "compare-stat budget-metric-tile over";
      diffLabelEl.textContent = "Exceeded By";
      animateMetricValue(
        diffValueEl,
        exceededBy,
        (v) => `+${formatCurrencyWithSettings(v, "INR")}`,
        animOptions
      );
      diffSubEl.textContent = `${formatNumber(overPct, 1)}% above monthly limit`;

      bannerEl.className = "budget-status-banner over";
      bannerEl.setAttribute("role", "alert");
      bannerEl.querySelector(".budget-banner-icon").innerHTML = getBudgetBannerIcon("over");
      statusTextEl.innerHTML = `<strong>Monthly Budget Exceeded!</strong> Your estimated monthly bill (${formattedBill}) exceeds your ${formattedBudget} budget by ${formattedExcess}.`;
    } else if (usedPct >= 80) {
      const formattedRemaining = formatCurrencyWithSettings(diff, "INR");

      syncBadges("badge badge-amber", "80%+ Budget Warning");

      pctLabelEl.textContent = `${formatNumber(usedPct, 1)}% of monthly budget used`;
      progressFillEl.className = "progress-fill budget-progress-fill near";
      progressFillEl.style.width = `${clampedPct.toFixed(1)}%`;

      diffTileEl.className = "compare-stat budget-metric-tile near";
      diffLabelEl.textContent = "Remaining Budget";
      animateMetricValue(
        diffValueEl,
        diff,
        (v) => formatCurrencyWithSettings(v, "INR"),
        animOptions
      );
      diffSubEl.textContent = `${formatNumber(Math.max(100 - usedPct, 0), 1)}% left under limit`;

      bannerEl.className = "budget-status-banner near";
      bannerEl.setAttribute("role", "status");
      bannerEl.querySelector(".budget-banner-icon").innerHTML = getBudgetBannerIcon("near");
      statusTextEl.innerHTML = `<strong>Budget Warning:</strong> You have reached ${formatNumber(usedPct, 1)}% of your ${formattedBudget} monthly budget (${formattedRemaining} remaining).`;
    } else {
      const formattedRemaining = formatCurrencyWithSettings(diff, "INR");

      syncBadges("badge badge-green", "Within Budget");

      pctLabelEl.textContent = `${formatNumber(usedPct, 1)}% of monthly budget used`;
      progressFillEl.className = "progress-fill budget-progress-fill safe";
      progressFillEl.style.width = `${clampedPct.toFixed(1)}%`;

      diffTileEl.className = "compare-stat budget-metric-tile safe";
      diffLabelEl.textContent = "Remaining Budget";
      animateMetricValue(
        diffValueEl,
        diff,
        (v) => formatCurrencyWithSettings(v, "INR"),
        animOptions
      );
      diffSubEl.textContent = `${formatNumber(Math.max(100 - usedPct, 0), 1)}% left under limit`;

      bannerEl.className = "budget-status-banner safe";
      bannerEl.setAttribute("role", "status");
      bannerEl.querySelector(".budget-banner-icon").innerHTML = getBudgetBannerIcon("safe");
      statusTextEl.innerHTML = `<strong>You're within your budget!</strong> You have ${formattedRemaining} remaining under your ${formattedBudget} monthly budget (${formatNumber(usedPct, 1)}% used).`;
    }
  }

  function getBudgetBannerIcon(status) {
    if (status === "over") {
      return `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path>
          <line x1="12" y1="9" x2="12" y2="13"></line>
          <line x1="12" y1="17" x2="12.01" y2="17"></line>
        </svg>
      `;
    }
    if (status === "near") {
      return `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="10"></circle>
          <line x1="12" y1="8" x2="12" y2="12"></line>
          <line x1="12" y1="16" x2="12.01" y2="16"></line>
        </svg>
      `;
    }
    return `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
        <polyline points="22 4 12 14.01 9 11.01"></polyline>
      </svg>
    `;
  }

  function renderShareLegend(summary) {
    const legendEl = document.getElementById("shareLegend");
    if (summary.sorted.length === 0) {
      legendEl.innerHTML = `<li class="legend-item"><span class="legend-name">No data to display</span></li>`;
      return;
    }

    legendEl.innerHTML = summary.sorted
      .map((item) => {
        const valueText =
          state.shareMetric === "kwh"
            ? `${formatNumber(item.monthlyKwh)} kWh`
            : formatCurrency(item.monthlyCost);
        return `
          <li class="legend-item">
            <span class="legend-left">
              <span class="legend-swatch" style="background:${item.color}"></span>
              <span class="legend-name">${escapeHtml(item.name)}</span>
            </span>
            <span class="legend-val">${valueText}</span>
          </li>
        `;
      })
      .join("");
  }

  // -------- Section 2: Appliances --------
  function renderAppliancesTable(summary) {
    const tbody = document.getElementById("applianceTableBody");
    const tfoot = document.getElementById("applianceTableFoot");
    const query = state.searchQuery.trim().toLowerCase();

    const filtered = summary.enriched.filter((item) =>
      item.name.toLowerCase().includes(query)
    );

    if (filtered.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="8" class="empty-state">
            ${state.appliances.length === 0 ? "No appliances registered yet. Use the form to add one." : "No appliances match your search filter."}
          </td>
        </tr>
      `;
      tfoot.innerHTML = "";
      return;
    }

    tbody.innerHTML = filtered
      .map(
        (item) => `
        <tr>
          <td><strong>${escapeHtml(item.name)}</strong></td>
          <td>${formatNumber(item.watts, 0)} W</td>
          <td>${formatNumber(item.hours, 1)} hrs</td>
          <td>${item.qty}</td>
          <td>${formatNumber(item.dailyKwh)} kWh</td>
          <td>${formatNumber(item.monthlyKwh)} kWh</td>
          <td>${formatCurrency(item.monthlyCost)}</td>
          <td class="text-right">
            <div class="action-group">
              <button class="btn btn-ghost btn-sm" type="button" data-action="edit" data-id="${item.id}">Edit</button>
              <button class="btn btn-danger-ghost btn-sm" type="button" data-action="delete" data-id="${item.id}">Delete</button>
            </div>
          </td>
        </tr>
      `
      )
      .join("");

    const filteredDaily = filtered.reduce((s, a) => s + a.dailyKwh, 0);
    const filteredMonthly = filtered.reduce((s, a) => s + a.monthlyKwh, 0);
    const filteredCost = filtered.reduce((s, a) => s + a.monthlyCost, 0);

    tfoot.innerHTML = `
      <tr>
        <td colspan="4">Total (${filtered.length} item${filtered.length === 1 ? "" : "s"})</td>
        <td>${formatNumber(filteredDaily)} kWh</td>
        <td>${formatNumber(filteredMonthly)} kWh</td>
        <td>${formatCurrency(filteredCost)}</td>
        <td></td>
      </tr>
    `;
  }

  function updateAddFormPreview() {
    const watts = parseFloat(document.getElementById("appWatts").value) || 0;
    const hours = parseFloat(document.getElementById("appHours").value) || 0;
    const qty = parseInt(document.getElementById("appQty").value, 10) || 0;

    const daily = calculateDailyKWh(watts, hours, qty);
    const monthly = calculateMonthlyKWh(daily);
    const cost = calculateEstimatedCost(monthly, state.tariff.rate);

    document.getElementById("previewDailyKwh").textContent = `${formatNumber(daily)} kWh`;
    document.getElementById("previewMonthlyKwh").textContent = `${formatNumber(monthly)} kWh`;
    document.getElementById("previewMonthlyCost").textContent = formatCurrency(cost);
  }

  // -------- Section 3: Compare Months --------
  function renderCompareSection() {
    const selA = document.getElementById("compareMonthA");
    const selB = document.getElementById("compareMonthB");

    if (state.months.length === 0) {
      selA.innerHTML = `<option value="">No months</option>`;
      selB.innerHTML = `<option value="">No months</option>`;
      document.getElementById("compareResultBox").innerHTML = `<div class="empty-state">Add at least two monthly records to compare.</div>`;
      document.getElementById("monthlyTableBody").innerHTML = `<tr><td colspan="5" class="empty-state">No monthly records yet.</td></tr>`;
      return;
    }

    // Ensure selected IDs still exist
    if (!state.months.some((m) => m.id === state.compareA)) {
      state.compareA = state.months[0].id;
    }
    if (!state.months.some((m) => m.id === state.compareB)) {
      state.compareB = state.months[state.months.length - 1].id;
    }

    const optionsHtml = state.months
      .map((m) => `<option value="${m.id}">${escapeHtml(m.month)} (${formatNumber(m.kwh, 1)} kWh)</option>`)
      .join("");

    selA.innerHTML = optionsHtml;
    selB.innerHTML = optionsHtml;
    selA.value = state.compareA;
    selB.value = state.compareB;

    const monthA = state.months.find((m) => m.id === state.compareA);
    const monthB = state.months.find((m) => m.id === state.compareB);

    const diffKwh = monthB.kwh - monthA.kwh;
    const pctChange = monthA.kwh > 0 ? (diffKwh / monthA.kwh) * 100 : 0;
    const diffCost = calculateEstimatedCost(diffKwh, state.tariff.rate);
    const sign = diffKwh > 0 ? "+" : "";
    const diffColor = diffKwh > 0 ? "#fda4af" : diffKwh < 0 ? "#6ee7b7" : "#93c5fd";

    document.getElementById("compareResultBox").innerHTML = `
      <div class="compare-stat">
        <span>${escapeHtml(monthA.month)}</span>
        <strong>${formatNumber(monthA.kwh, 1)} kWh</strong>
        <small>Est. ${formatCurrency(calculateEstimatedCost(monthA.kwh, state.tariff.rate))}</small>
      </div>
      <div class="compare-stat">
        <span>${escapeHtml(monthB.month)}</span>
        <strong>${formatNumber(monthB.kwh, 1)} kWh</strong>
        <small>Est. ${formatCurrency(calculateEstimatedCost(monthB.kwh, state.tariff.rate))}</small>
      </div>
      <div class="compare-stat">
        <span>Difference (B vs A)</span>
        <strong style="color:${diffColor}">${sign}${formatNumber(diffKwh, 1)} kWh (${sign}${formatNumber(pctChange, 1)}%)</strong>
        <small>${sign}${formatCurrency(diffCost)} bill impact</small>
      </div>
    `;

    const avgKwh = state.months.reduce((s, m) => s + Number(m.kwh), 0) / state.months.length;
    document.getElementById("compareAvgBadge").textContent = `Avg: ${formatNumber(avgKwh, 1)} kWh`;

    const tbody = document.getElementById("monthlyTableBody");
    tbody.innerHTML = state.months
      .map((m) => {
        const delta = m.kwh - avgKwh;
        const badgeClass = delta > 5 ? "badge-rose" : delta < -5 ? "badge-green" : "badge-blue";
        const statusText = delta > 5 ? "Above Average" : delta < -5 ? "Below Average" : "Near Average";
        return `
          <tr>
            <td><strong>${escapeHtml(m.month)}</strong></td>
            <td>${formatNumber(m.kwh, 1)} kWh</td>
            <td>${formatCurrency(calculateEstimatedCost(m.kwh, state.tariff.rate))}</td>
            <td><span class="badge ${badgeClass}">${statusText}</span></td>
            <td class="text-right">
              <button class="btn btn-danger-ghost btn-sm" type="button" data-action="delete-month" data-id="${m.id}">Delete</button>
            </td>
          </tr>
        `;
      })
      .join("");

    if (state.activeSection === "compare") {
      drawCompareMonthsChart();
    }
  }

  // -------- Section 4: Tariff Settings --------
  function renderTariffPreview(summary, rateValue, currencyCode) {
    const demoDailyCost = calculateEstimatedCost(2, rateValue); // 1000W × 2h = 2 kWh
    const currentDailyCost = calculateEstimatedCost(summary.totalDailyKwh, rateValue);
    const currentMonthlyCost = calculateEstimatedCost(summary.totalMonthlyKwh, rateValue);

    document.getElementById("tariffPreviewRate").textContent = `${formatCurrencyWithSettings(rateValue, currencyCode)} / kWh`;
    document.getElementById("tariffPreviewDemo").textContent = `${formatCurrencyWithSettings(demoDailyCost, currencyCode)} / day`;
    document.getElementById("tariffPreviewDaily").textContent = `${formatCurrencyWithSettings(currentDailyCost, currencyCode)} / day`;
    document.getElementById("tariffPreviewMonthly").textContent = `${formatCurrencyWithSettings(currentMonthlyCost, currencyCode)} / month`;
  }

  function renderTariffSection(summary) {
    document.getElementById("tariffRate").value = state.tariff.rate;
    document.getElementById("tariffCurrency").value = state.tariff.currency;
    renderTariffPreview(summary, state.tariff.rate, state.tariff.currency);
  }

  // -------------------- Interactive Canvas Charts --------------------
  function prepareCanvas(canvas) {
    const rect = canvas.parentElement.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(rect.width, 220);
    const height = Math.max(rect.height, 180);

    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);

    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    return { ctx, width, height };
  }

  function drawShareDoughnutChart(summary) {
    const canvas = document.getElementById("shareChartCanvas");
    const { ctx, width, height } = prepareCanvas(canvas);
    chartRegions.share = [];

    const items = summary.sorted;
    const total = items.reduce(
      (s, a) => s + (state.shareMetric === "kwh" ? a.monthlyKwh : a.monthlyCost),
      0
    );

    const cx = width / 2;
    const cy = height / 2;
    const outerR = Math.min(width, height) * 0.43;
    const innerR = outerR * 0.62;

    if (items.length === 0 || total <= 0) {
      ctx.strokeStyle = "rgba(148,163,184,0.2)";
      ctx.lineWidth = outerR - innerR;
      ctx.beginPath();
      ctx.arc(cx, cy, (outerR + innerR) / 2, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = "#94a3b8";
      ctx.font = "600 13px Inter, Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("No Data", cx, cy);
      return;
    }

    let startAngle = -Math.PI / 2;
    items.forEach((item) => {
      const value = state.shareMetric === "kwh" ? item.monthlyKwh : item.monthlyCost;
      const sliceAngle = (value / total) * Math.PI * 2;
      const endAngle = startAngle + sliceAngle;

      ctx.beginPath();
      ctx.arc(cx, cy, outerR, startAngle, endAngle);
      ctx.arc(cx, cy, innerR, endAngle, startAngle, true);
      ctx.closePath();
      ctx.fillStyle = item.color;
      ctx.fill();

      // Thin dark navy separator between segments
      ctx.strokeStyle = "#0f1930";
      ctx.lineWidth = 2;
      ctx.stroke();

      chartRegions.share.push({
        cx,
        cy,
        innerR,
        outerR,
        startAngle,
        endAngle,
        label: item.name,
        valueText:
          state.shareMetric === "kwh"
            ? `${formatNumber(item.monthlyKwh)} kWh (${formatNumber((value / total) * 100, 1)}%)`
            : `${formatCurrency(item.monthlyCost)} (${formatNumber((value / total) * 100, 1)}%)`
      });

      startAngle = endAngle;
    });

    // Center Total Label
    ctx.fillStyle = "#94a3b8";
    ctx.font = "500 11px Inter, Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(state.shareMetric === "kwh" ? "Monthly Total" : "Est. Bill", cx, cy - 11);

    ctx.fillStyle = "#f1f5f9";
    ctx.font = "700 15px Inter, Segoe UI, sans-serif";
    const centerText =
      state.shareMetric === "kwh" ? `${formatNumber(total, 1)} kWh` : formatCurrency(total);
    ctx.fillText(centerText, cx, cy + 10);
  }

  function drawApplianceBarChart(summary) {
    const canvas = document.getElementById("applianceBarCanvas");
    const { ctx, width, height } = prepareCanvas(canvas);
    chartRegions.applianceBar = [];

    const items = summary.sorted.slice(0, 7);
    if (items.length === 0) {
      ctx.fillStyle = "#94a3b8";
      ctx.font = "500 13px Inter, Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Add appliances to visualize consumption", width / 2, height / 2);
      return;
    }

    const pad = { top: 20, right: 16, bottom: 42, left: 48 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const maxVal = Math.max(...items.map((i) => i.monthlyKwh), 10) * 1.15;

    // Horizontal gridlines
    ctx.strokeStyle = "rgba(148, 163, 184, 0.12)";
    ctx.lineWidth = 1;
    ctx.fillStyle = "#64748b";
    ctx.font = "500 11px Inter, Segoe UI, sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";

    const steps = 4;
    for (let i = 0; i <= steps; i++) {
      const y = pad.top + (plotH * i) / steps;
      const val = maxVal * (1 - i / steps);
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(width - pad.right, y);
      ctx.stroke();
      ctx.fillText(Math.round(val).toString(), pad.left - 8, y);
    }

    const slotW = plotW / items.length;
    const barW = Math.min(42, slotW * 0.56);

    items.forEach((item, idx) => {
      const barH = Math.max((item.monthlyKwh / maxVal) * plotH, 3);
      const x = pad.left + idx * slotW + (slotW - barW) / 2;
      const y = pad.top + plotH - barH;

      const grad = ctx.createLinearGradient(x, y, x, pad.top + plotH);
      grad.addColorStop(0, item.color);
      grad.addColorStop(1, "rgba(37, 99, 235, 0.35)");

      drawRoundedTopRect(ctx, x, y, barW, barH, 6, grad);

      // X-axis label (truncated cleanly)
      ctx.fillStyle = "#94a3b8";
      ctx.font = "500 11px Inter, Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      const shortName = item.name.length > 10 ? item.name.slice(0, 9) + "…" : item.name;
      ctx.fillText(shortName, x + barW / 2, pad.top + plotH + 10);

      chartRegions.applianceBar.push({
        x,
        y,
        w: barW,
        h: barH,
        label: item.name,
        valueText: `${formatNumber(item.monthlyKwh)} kWh/mo · ${formatCurrency(item.monthlyCost)}`
      });
    });
  }

  function drawCompareMonthsChart() {
    const canvas = document.getElementById("compareChartCanvas");
    const { ctx, width, height } = prepareCanvas(canvas);
    chartRegions.compareBar = [];

    if (state.months.length === 0) {
      ctx.fillStyle = "#94a3b8";
      ctx.font = "500 13px Inter, Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("No monthly data available", width / 2, height / 2);
      return;
    }

    const pad = { top: 24, right: 20, bottom: 44, left: 52 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const maxVal = Math.max(...state.months.map((m) => Number(m.kwh)), 50) * 1.15;
    const avgVal = state.months.reduce((s, m) => s + Number(m.kwh), 0) / state.months.length;

    // Gridlines
    ctx.strokeStyle = "rgba(148, 163, 184, 0.12)";
    ctx.lineWidth = 1;
    ctx.fillStyle = "#64748b";
    ctx.font = "500 11px Inter, Segoe UI, sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";

    for (let i = 0; i <= 4; i++) {
      const y = pad.top + (plotH * i) / 4;
      const val = maxVal * (1 - i / 4);
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(width - pad.right, y);
      ctx.stroke();
      ctx.fillText(Math.round(val).toString(), pad.left - 8, y);
    }

    // Bars
    const slotW = plotW / state.months.length;
    const barW = Math.min(48, slotW * 0.56);

    state.months.forEach((m, idx) => {
      const barH = Math.max((m.kwh / maxVal) * plotH, 3);
      const x = pad.left + idx * slotW + (slotW - barW) / 2;
      const y = pad.top + plotH - barH;

      const barGrad = ctx.createLinearGradient(x, y, x, pad.top + plotH);
      if (m.id === state.compareB) {
        barGrad.addColorStop(0, "#60a5fa");
        barGrad.addColorStop(1, "rgba(37, 99, 235, 0.45)");
      } else if (m.id === state.compareA) {
        barGrad.addColorStop(0, "#22d3ee");
        barGrad.addColorStop(1, "rgba(6, 182, 212, 0.4)");
      } else {
        barGrad.addColorStop(0, "rgba(96, 165, 250, 0.52)");
        barGrad.addColorStop(1, "rgba(37, 99, 235, 0.16)");
      }

      drawRoundedTopRect(ctx, x, y, barW, barH, 6, barGrad);

      // Value above bar
      ctx.fillStyle = "#cbd5e1";
      ctx.font = "600 11px Inter, Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText(`${Math.round(m.kwh)}`, x + barW / 2, y - 5);

      // Month label below
      ctx.fillStyle = m.id === state.compareA || m.id === state.compareB ? "#f1f5f9" : "#94a3b8";
      ctx.font = "500 11px Inter, Segoe UI, sans-serif";
      ctx.textBaseline = "top";
      ctx.fillText(m.month, x + barW / 2, pad.top + plotH + 10);

      chartRegions.compareBar.push({
        x,
        y,
        w: barW,
        h: barH,
        label: m.month,
        valueText: `${formatNumber(m.kwh, 1)} kWh · Est. ${formatCurrency(calculateEstimatedCost(m.kwh, state.tariff.rate))}`
      });
    });

    // Average Reference Dashed Line
    const avgY = pad.top + plotH - (avgVal / maxVal) * plotH;
    ctx.save();
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = "#f59e0b";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(pad.left, avgY);
    ctx.lineTo(width - pad.right, avgY);
    ctx.stroke();
    ctx.restore();
  }

  function drawRoundedTopRect(ctx, x, y, w, h, r, fillStyle) {
    const radius = Math.min(r, w / 2, h);
    ctx.beginPath();
    ctx.moveTo(x, y + h);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
    ctx.fillStyle = fillStyle;
    ctx.fill();
  }

  // -------------------- Canvas Hover Tooltips --------------------
  function attachCanvasTooltips() {
    const tooltip = document.getElementById("chartTooltip");

    const showTip = (e, title, detail) => {
      tooltip.innerHTML = `<strong>${escapeHtml(title)}</strong><br><span style="color:#93c5fd">${escapeHtml(detail)}</span>`;
      tooltip.hidden = false;
      tooltip.style.left = `${Math.min(e.clientX + 14, window.innerWidth - 220)}px`;
      tooltip.style.top = `${Math.max(e.clientY - 46, 10)}px`;
    };

    const hideTip = () => {
      tooltip.hidden = true;
    };

    // Doughnut hover
    const shareCanvas = document.getElementById("shareChartCanvas");
    shareCanvas.addEventListener("mousemove", (e) => {
      const rect = shareCanvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;

      let hit = null;
      for (const seg of chartRegions.share) {
        const dx = mx - seg.cx;
        const dy = my - seg.cy;
        const dist = Math.hypot(dx, dy);
        if (dist >= seg.innerR && dist <= seg.outerR) {
          let angle = Math.atan2(dy, dx);
          if (angle < -Math.PI / 2) angle += Math.PI * 2;
          if (angle >= seg.startAngle && angle <= seg.endAngle) {
            hit = seg;
            break;
          }
        }
      }
      if (hit) showTip(e, hit.label, hit.valueText);
      else hideTip();
    });
    shareCanvas.addEventListener("mouseleave", hideTip);

    // Bar chart hovers
    const bindBarHover = (canvasId, regionKey) => {
      const canvas = document.getElementById(canvasId);
      canvas.addEventListener("mousemove", (e) => {
        const rect = canvas.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        const hit = chartRegions[regionKey].find(
          (b) => mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h
        );
        if (hit) showTip(e, hit.label, hit.valueText);
        else hideTip();
      });
      canvas.addEventListener("mouseleave", hideTip);
    };

    bindBarHover("applianceBarCanvas", "applianceBar");
    bindBarHover("compareChartCanvas", "compareBar");
  }

  // -------------------- Edit Modal Helpers --------------------
  function openEditModal(applianceId) {
    const item = state.appliances.find((a) => a.id === applianceId);
    if (!item) return;

    document.getElementById("editAppId").value = item.id;
    document.getElementById("editAppName").value = item.name;
    document.getElementById("editAppWatts").value = item.watts;
    document.getElementById("editAppHours").value = item.hours;
    document.getElementById("editAppQty").value = item.qty;

    document.getElementById("editModal").hidden = false;
    document.getElementById("editAppName").focus();
  }

  function closeEditModal() {
    document.getElementById("editModal").hidden = true;
  }

  // -------------------- Security / Escaping --------------------
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // -------------------- Event Listeners --------------------
  function bindEvents() {
    // Sidebar section links
    document.querySelectorAll(".nav-item[data-section]").forEach((btn) => {
      btn.addEventListener("click", () => switchSection(btn.dataset.section));
    });

    // Cross-page action buttons
    document.querySelectorAll("[data-goto]").forEach((btn) => {
      btn.addEventListener("click", () => switchSection(btn.dataset.goto));
    });

    // Quick Add Appliance button in topbar
    document.getElementById("quickAddBtn").addEventListener("click", () => {
      switchSection("appliances");
      setTimeout(() => document.getElementById("appName").focus(), 120);
    });

    // Mobile drawer controls
    document.getElementById("menuToggleBtn").addEventListener("click", openMobileSidebar);
    document.getElementById("closeSidebarBtn").addEventListener("click", closeMobileSidebar);
    document.getElementById("sidebarBackdrop").addEventListener("click", closeMobileSidebar);

    // Chart metric toggle (kWh vs Cost)
    document.getElementById("shareMetricKwh").addEventListener("click", () => {
      state.shareMetric = "kwh";
      document.getElementById("shareMetricKwh").classList.add("active");
      document.getElementById("shareMetricCost").classList.remove("active");
      const summary = computeSummary();
      renderShareLegend(summary);
      drawShareDoughnutChart(summary);
    });

    document.getElementById("shareMetricCost").addEventListener("click", () => {
      state.shareMetric = "cost";
      document.getElementById("shareMetricCost").classList.add("active");
      document.getElementById("shareMetricKwh").classList.remove("active");
      const summary = computeSummary();
      renderShareLegend(summary);
      drawShareDoughnutChart(summary);
    });

    // Add Appliance Form
    const applianceForm = document.getElementById("applianceForm");
    ["appWatts", "appHours", "appQty"].forEach((id) => {
      document.getElementById(id).addEventListener("input", updateAddFormPreview);
    });

    applianceForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const name = document.getElementById("appName").value.trim();
      const watts = parseFloat(document.getElementById("appWatts").value);
      const hours = parseFloat(document.getElementById("appHours").value);
      const qty = parseInt(document.getElementById("appQty").value, 10);

      if (!name || watts <= 0 || hours <= 0 || hours > 24 || qty < 1) {
        showToast("Please enter valid appliance details (Hours between 0.1 and 24).", "warn");
        return;
      }

      state.appliances.unshift({
        id: `app-${Date.now()}`,
        name,
        watts,
        hours,
        qty
      });

      saveAppliances();
      applianceForm.reset();
      document.getElementById("appQty").value = 1;
      updateAddFormPreview();
      renderAll();
      showToast(`Added "${name}" to appliances.`);
    });

    document.getElementById("clearApplianceFormBtn").addEventListener("click", () => {
      applianceForm.reset();
      document.getElementById("appQty").value = 1;
      updateAddFormPreview();
    });

    // Search Appliances
    document.getElementById("applianceSearch").addEventListener("input", (e) => {
      state.searchQuery = e.target.value;
      renderAppliancesTable(computeSummary());
    });

    // Edit & Delete Appliances (Event Delegation)
    document.getElementById("applianceTableBody").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-action]");
      if (!btn) return;

      const { action, id } = btn.dataset;
      if (action === "edit") {
        openEditModal(id);
      } else if (action === "delete") {
        const target = state.appliances.find((a) => a.id === id);
        state.appliances = state.appliances.filter((a) => a.id !== id);
        saveAppliances();
        renderAll();
        showToast(`Removed "${target ? target.name : "appliance"}".`, "warn");
      }
    });

    // Edit Modal Submit & Close
    document.getElementById("editApplianceForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const id = document.getElementById("editAppId").value;
      const name = document.getElementById("editAppName").value.trim();
      const watts = parseFloat(document.getElementById("editAppWatts").value);
      const hours = parseFloat(document.getElementById("editAppHours").value);
      const qty = parseInt(document.getElementById("editAppQty").value, 10);

      if (!name || watts <= 0 || hours <= 0 || hours > 24 || qty < 1) {
        showToast("Please enter valid values.", "warn");
        return;
      }

      const idx = state.appliances.findIndex((a) => a.id === id);
      if (idx !== -1) {
        state.appliances[idx] = { id, name, watts, hours, qty };
        saveAppliances();
        renderAll();
        closeEditModal();
        showToast(`Updated "${name}".`);
      }
    });

    document.getElementById("closeEditModalBtn").addEventListener("click", closeEditModal);
    document.getElementById("cancelEditBtn").addEventListener("click", closeEditModal);
    document.getElementById("editModal").addEventListener("click", (e) => {
      if (e.target.id === "editModal") closeEditModal();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !document.getElementById("editModal").hidden) {
        closeEditModal();
      }
    });

    // Compare Months Selectors
    document.getElementById("compareMonthA").addEventListener("change", (e) => {
      state.compareA = e.target.value;
      renderCompareSection();
    });

    document.getElementById("compareMonthB").addEventListener("change", (e) => {
      state.compareB = e.target.value;
      renderCompareSection();
    });

    // Save / Update Monthly Record
    document.getElementById("monthLogForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const monthName = document.getElementById("logMonthName").value.trim();
      const kwh = parseFloat(document.getElementById("logMonthKwh").value);

      if (!monthName || Number.isNaN(kwh) || kwh < 0) {
        showToast("Enter a valid month name and kWh reading.", "warn");
        return;
      }

      const existing = state.months.find(
        (m) => m.month.toLowerCase() === monthName.toLowerCase()
      );
      if (existing) {
        existing.kwh = kwh;
        state.compareB = existing.id;
        showToast(`Updated ${existing.month} to ${formatNumber(kwh, 1)} kWh.`);
      } else {
        const newEntry = { id: `m-${Date.now()}`, month: monthName, kwh };
        state.months.push(newEntry);
        state.compareB = newEntry.id;
        showToast(`Saved reading for ${monthName}.`);
      }

      saveMonths();
      document.getElementById("monthLogForm").reset();
      renderCompareSection();
    });

    // Fill Monthly Input with Current Dashboard Estimate
    document.getElementById("useCurrentEstimateBtn").addEventListener("click", () => {
      const summary = computeSummary();
      document.getElementById("logMonthKwh").value = summary.totalMonthlyKwh.toFixed(2);
      if (!document.getElementById("logMonthName").value.trim()) {
        const now = new Date();
        const label = now.toLocaleString("en-US", { month: "short", year: "numeric" });
        document.getElementById("logMonthName").value = label;
      }
      showToast("Filled with current 30-day appliance estimate.");
    });

    // Delete Monthly Row
    document.getElementById("monthlyTableBody").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-action='delete-month']");
      if (!btn) return;
      if (state.months.length <= 1) {
        showToast("Keep at least one month record for comparison.", "warn");
        return;
      }
      state.months = state.months.filter((m) => m.id !== btn.dataset.id);
      saveMonths();
      renderCompareSection();
      showToast("Monthly record deleted.", "warn");
    });

    // Tariff Settings Form (Live Preview + Save)
    const handleTariffInput = () => {
      const rate = parseFloat(document.getElementById("tariffRate").value) || 0;
      const currency = document.getElementById("tariffCurrency").value;
      renderTariffPreview(computeSummary(), rate, currency);
    };
    document.getElementById("tariffRate").addEventListener("input", handleTariffInput);
    document.getElementById("tariffCurrency").addEventListener("change", handleTariffInput);

    document.getElementById("tariffForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const rate = parseFloat(document.getElementById("tariffRate").value);
      const currency = document.getElementById("tariffCurrency").value;

      if (Number.isNaN(rate) || rate <= 0) {
        showToast("Tariff rate must be greater than zero.", "warn");
        return;
      }

      state.tariff = { rate, currency };
      saveTariff();
      renderAll();
      updateAddFormPreview();
      showToast(`Tariff saved: ${formatCurrency(rate)} / kWh`);
    });

    document.getElementById("resetTariffBtn").addEventListener("click", () => {
      state.tariff = { ...DEFAULT_TARIFF };
      saveTariff();
      renderAll();
      updateAddFormPreview();
      showToast("Tariff reset to ₹7.50 INR / kWh.");
    });

    // Monthly Electricity Budget Forms (Dashboard & Tariff Settings)
    const saveBudgetAmount = (amount) => {
      if (Number.isNaN(amount) || amount <= 0) {
        showToast("Monthly budget must be greater than ₹0.", "warn");
        return;
      }
      state.budget = { amount, currency: "INR" };
      saveBudget();
      renderAll();
      showToast(`Monthly budget saved: ${formatCurrencyWithSettings(amount, "INR")}`);
    };

    const budgetForm = document.getElementById("budgetForm");
    if (budgetForm) {
      budgetForm.addEventListener("submit", (e) => {
        e.preventDefault();
        saveBudgetAmount(parseFloat(document.getElementById("monthlyBudgetInput").value));
      });
    }

    const tariffBudgetForm = document.getElementById("tariffBudgetForm");
    if (tariffBudgetForm) {
      tariffBudgetForm.addEventListener("submit", (e) => {
        e.preventDefault();
        saveBudgetAmount(parseFloat(document.getElementById("tariffBudgetInput").value));
      });
    }

    const resetBudgetBtn = document.getElementById("resetBudgetBtn");
    if (resetBudgetBtn) {
      resetBudgetBtn.addEventListener("click", () => {
        saveBudgetAmount(DEFAULT_BUDGET.amount);
      });
    }

    // Reset All Sample Data
    document.getElementById("resetDemoBtn").addEventListener("click", () => {
      state.appliances = structuredClone(DEFAULT_APPLIANCES);
      state.months = structuredClone(DEFAULT_MONTHS);
      state.tariff = { ...DEFAULT_TARIFF };
      state.budget = { ...DEFAULT_BUDGET };
      state.compareA = state.months[state.months.length - 2].id;
      state.compareB = state.months[state.months.length - 1].id;

      saveAppliances();
      saveMonths();
      saveTariff();
      saveBudget();
      renderAll();
      updateAddFormPreview();
      showToast("Sample data restored.");
    });

    // Responsive Chart Redraw on Resize
    window.addEventListener("resize", () => {
      if (state.activeSection === "dashboard") {
        const summary = computeSummary();
        drawShareDoughnutChart(summary);
        drawApplianceBarChart(summary);
      } else if (state.activeSection === "compare") {
        drawCompareMonthsChart();
      }
    });
  }

  // Expose read-only state & existing calculation helpers for BieberWatt AI & VoltPulse modules
  window.WattMonitorApp = {
    getState: () => state,
    computeSummary,
    calculateDailyKWh,
    calculateMonthlyKWh,
    calculateEstimatedCost,
    formatCurrency,
    formatCurrencyWithSettings,
    formatNumber,
    escapeHtml,
    showToast,
    switchSection,
    DEFAULT_BUDGET,
    CHART_PALETTE
  };

  // -------------------- Cinematic Opening Screen --------------------
  function initIntroScreen() {
    const intro = document.getElementById("introScreen");
    const enterBtn = document.getElementById("enterDashboardBtn");
    const skipBtn = document.getElementById("skipIntroBtn");
    if (!intro) {
      document.body.classList.remove("intro-locked");
      return;
    }

    let dismissed = false;
    const onIntroKeyDown = (e) => {
      if (!dismissed && !intro.hidden && (e.key === "Escape" || e.key === "Enter")) {
        e.preventDefault();
        dismissIntro();
      }
    };

    const dismissIntro = () => {
      if (dismissed) return;
      dismissed = true;
      document.removeEventListener("keydown", onIntroKeyDown);
      intro.classList.add("is-leaving");
      document.body.classList.remove("intro-locked");
      renderDashboard(computeSummary(), { fromZero: true, duration: 760 });

      const finish = () => {
        intro.hidden = true;
      };

      if (prefersReducedMotion()) {
        finish();
      } else {
        setTimeout(finish, 450);
      }
    };

    if (enterBtn) enterBtn.addEventListener("click", dismissIntro);
    if (skipBtn) skipBtn.addEventListener("click", dismissIntro);
    document.addEventListener("keydown", onIntroKeyDown);
  }

  // -------------------- App Initialization --------------------
  function init() {
    loadState();
    bindEvents();
    attachCanvasTooltips();
    updateAddFormPreview();
    renderAll();
    switchSection("dashboard");
    initIntroScreen();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
