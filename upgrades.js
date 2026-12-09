/* ==========================================================================
   VoltPulse Platform Upgrades
   Features:
     1. Energy Saving Simulator
     2. Carbon Footprint Tracker
     3. Smart Usage Calendar (actual logged readings only — zero fake history)
     4. PDF Report Generator (client-side PDF 1.4 builder + preview modal)
     5. Energy Efficiency Score (0-100 gauge & personalised suggestions)
     6. Advanced Analytics (interactive Canvas 2D charts & budget trend)
   Reuses window.WattMonitorApp formulas without touching existing localStorage.
   ========================================================================== */

(() => {
  "use strict";

  const UPGRADE_KEYS = {
    carbonFactor: "voltPulse_carbon_factor_v1",
    dailyLogs: "voltPulse_daily_logs_v1",
    dailyLimit: "voltPulse_daily_limit_v1"
  };

  // Standard approximate emission equivalents (clearly labelled in UI)
  const TREE_KG_CO2_PER_MONTH = 1.75; // ~21 kg CO2/year per mature tree
  const CAR_KG_CO2_PER_KM = 0.192; // ~192 g CO2/km average passenger vehicle

  let simHoursMap = new Map();
  let carbonFactor = 0.82;
  let dailyLogs = {};
  let customDailyLimit = null;
  let calendarViewDate = new Date();
  let selectedDateIso = toIsoDate(new Date());
  let analyticsPeriod = "monthly"; // "daily" | "monthly"

  const upgradeChartRegions = {
    sim: [],
    carbon: [],
    anConsumption: [],
    anExpense: [],
    anBudgetTrend: []
  };

  function getApi() {
    return window.WattMonitorApp;
  }

  function toIsoDate(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function parseIsoDate(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  }

  // -------------------- Optional Upgrade Storage --------------------
  function loadUpgradeStorage() {
    try {
      const savedFactor = parseFloat(localStorage.getItem(UPGRADE_KEYS.carbonFactor));
      if (Number.isFinite(savedFactor) && savedFactor > 0) {
        carbonFactor = savedFactor;
      }
      const savedLogs = localStorage.getItem(UPGRADE_KEYS.dailyLogs);
      if (savedLogs) {
        const parsed = JSON.parse(savedLogs);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          dailyLogs = parsed;
        }
      }
      const savedLimit = parseFloat(localStorage.getItem(UPGRADE_KEYS.dailyLimit));
      if (Number.isFinite(savedLimit) && savedLimit > 0) {
        customDailyLimit = savedLimit;
      }
    } catch (err) {
      console.warn("Could not read VoltPulse upgrade storage:", err);
    }
  }

  function saveDailyLogs() {
    try {
      localStorage.setItem(UPGRADE_KEYS.dailyLogs, JSON.stringify(dailyLogs));
    } catch (err) {
      console.warn("Could not save daily logs:", err);
    }
  }

  function saveCarbonFactor() {
    try {
      localStorage.setItem(UPGRADE_KEYS.carbonFactor, String(carbonFactor));
    } catch (err) {
      console.warn("Could not save carbon factor:", err);
    }
  }

  function saveDailyLimit(val) {
    try {
      if (val && val > 0) {
        localStorage.setItem(UPGRADE_KEYS.dailyLimit, String(val));
      } else {
        localStorage.removeItem(UPGRADE_KEYS.dailyLimit);
      }
    } catch (err) {
      console.warn("Could not save daily limit:", err);
    }
  }

  // -------------------- Canvas Helper --------------------
  function prepareUpgradeCanvas(canvas) {
    if (!canvas || !canvas.parentElement) return null;
    const rect = canvas.parentElement.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(rect.width, 220);
    const height = Math.max(rect.height, 190);

    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);

    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    return { ctx, width, height };
  }

  function drawRoundedTopBar(ctx, x, y, w, h, r, fillStyle) {
    const radius = Math.min(r, w / 2, Math.max(h, 0));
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

  function drawEmptyCanvasMsg(ctx, width, height, text) {
    ctx.fillStyle = "#94a3b8";
    ctx.font = "500 13px Inter, Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, width / 2, height / 2);
  }

  function attachUpgradeTooltips() {
    const api = getApi();
    const tooltip = document.getElementById("chartTooltip");
    if (!tooltip || !api) return;

    const bind = (canvasId, regionKey) => {
      const canvas = document.getElementById(canvasId);
      if (!canvas) return;
      canvas.addEventListener("mousemove", (e) => {
        const rect = canvas.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        const hit = (upgradeChartRegions[regionKey] || []).find(
          (b) => mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h
        );
        if (hit) {
          tooltip.innerHTML = `<strong>${api.escapeHtml(hit.label)}</strong><br><span style="color:#93c5fd">${api.escapeHtml(hit.valueText)}</span>`;
          tooltip.hidden = false;
          tooltip.style.left = `${Math.min(e.clientX + 14, window.innerWidth - 230)}px`;
          tooltip.style.top = `${Math.max(e.clientY - 46, 10)}px`;
        } else {
          tooltip.hidden = true;
        }
      });
      canvas.addEventListener("mouseleave", () => {
        tooltip.hidden = true;
      });
    };

    bind("simCompareCanvas", "sim");
    bind("carbonChartCanvas", "carbon");
    bind("anConsumptionCanvas", "anConsumption");
    bind("anExpenseCanvas", "anExpense");
    bind("anBudgetTrendCanvas", "anBudgetTrend");
  }

  // -------------------- Feature 5: Energy Efficiency Score --------------------
  function computeEfficiencyProfile(summary, state) {
    const api = getApi();
    if (!summary || summary.sorted.length === 0 || summary.totalMonthlyKwh <= 0) {
      return {
        score: 0,
        grade: "No Data",
        badgeClass: "badge-blue",
        verdict: "Add appliances to calculate your 0–100 Energy Efficiency Score.",
        pillars: [
          { label: "Budget Health", value: 0, max: 35 },
          { label: "Load Balance", value: 0, max: 25 },
          { label: "Runtime Discipline", value: 0, max: 25 },
          { label: "Daily Intensity", value: 0, max: 15 }
        ],
        tips: ["Register your electrical appliances to unlock personalised efficiency scoring."]
      };
    }

    const budgetAmount = Number(state.budget && state.budget.amount) || api.DEFAULT_BUDGET.amount;
    let budgetPts = 24;
    if (state.tariff.currency === "INR" && budgetAmount > 0) {
      const ratio = summary.totalMonthlyCost / budgetAmount;
      if (ratio <= 0.7) budgetPts = 35;
      else if (ratio <= 1.0) budgetPts = Math.round(35 - ((ratio - 0.7) / 0.3) * 17);
      else budgetPts = Math.max(0, Math.round(18 - (ratio - 1.0) * 36));
    }

    const top = summary.topConsumer;
    const topShare = top ? (top.monthlyKwh / summary.totalMonthlyKwh) * 100 : 0;
    let balancePts = 25;
    if (summary.sorted.length === 1) {
      balancePts = 15;
    } else if (topShare > 35) {
      balancePts = Math.max(5, Math.round(25 - (topShare - 35) * 0.45));
    }

    let runtimePenalty = 0;
    summary.sorted.forEach((item) => {
      if (item.watts >= 1000 && item.hours > 3) {
        runtimePenalty += Math.min(7, Math.round((item.hours - 3) * 1.5 + 2));
      } else if (item.hours >= 10 && item.watts >= 120) {
        runtimePenalty += 3;
      }
    });
    const runtimePts = Math.max(5, 25 - runtimePenalty);

    let intensityPts = 15;
    if (summary.totalDailyKwh > 30) intensityPts = 3;
    else if (summary.totalDailyKwh > 22) intensityPts = 6;
    else if (summary.totalDailyKwh > 15) intensityPts = 9;
    else if (summary.totalDailyKwh > 8) intensityPts = 12;

    const score = Math.max(0, Math.min(100, budgetPts + balancePts + runtimePts + intensityPts));

    let grade = "D · Needs Optimization";
    let badgeClass = "badge-rose";
    let verdict = "High load or budget strain detected. Use the Saving Simulator to test runtime trims.";
    if (score >= 85) {
      grade = "A+ · Optimal";
      badgeClass = "badge-green";
      verdict = "Excellent energy discipline—your appliance schedule is well balanced and budget-safe.";
    } else if (score >= 70) {
      grade = "A · Efficient";
      badgeClass = "badge-cyan";
      verdict = "Strong efficiency profile. Small runtime reductions on top loads can push you above 85.";
    } else if (score >= 52) {
      grade = "B · Moderate";
      badgeClass = "badge-amber";
      verdict = "Moderate efficiency. One or two high-wattage appliances are driving most of your bill.";
    }

    const tips = [];
    if (top) {
      const cutHr = top.hours >= 1 ? 1 : Number((top.hours * 0.25).toFixed(2));
      const savedMo = api.calculateMonthlyKWh(api.calculateDailyKWh(top.watts, cutHr, top.qty));
      const savedCost = api.calculateEstimatedCost(savedMo, state.tariff.rate);
      tips.push(
        `Trim ${top.name} (${api.formatNumber(topShare, 1)}% of load) by ${cutHr} hr/day to save ${api.formatNumber(savedMo)} kWh (${api.formatCurrency(savedCost)}/mo).`
      );
    }
    if (state.tariff.currency === "INR" && summary.totalMonthlyCost > budgetAmount * 0.8) {
      const over80 = Math.max(0, summary.totalMonthlyCost - budgetAmount * 0.75);
      tips.push(
        `Monthly bill is at ${api.formatNumber((summary.totalMonthlyCost / budgetAmount) * 100, 1)}% of your ₹${api.formatNumber(budgetAmount, 0)} budget. Saving ~${api.formatCurrency(over80)} restores comfortable headroom.`
      );
    }
    const multiUnit = summary.sorted.find((a) => a.qty >= 2 && a.monthlyKwh >= 5);
    if (multiUnit) {
      const savedUnitMo = api.calculateMonthlyKWh(api.calculateDailyKWh(multiUnit.watts, Math.min(2, multiUnit.hours), 1));
      tips.push(
        `Switch off 1 idle unit of ${multiUnit.name} (${multiUnit.qty} units) for ${Math.min(2, multiUnit.hours)} hrs/day to save ${api.formatNumber(savedUnitMo)} kWh/month.`
      );
    }
    if (tips.length < 3) {
      tips.push("Log daily meter readings in the Smart Usage Calendar to catch unexpected peak consumption days early.");
    }

    return {
      score,
      grade,
      badgeClass,
      verdict,
      pillars: [
        { label: "Budget Health", value: budgetPts, max: 35 },
        { label: "Load Balance", value: balancePts, max: 25 },
        { label: "Runtime Discipline", value: runtimePts, max: 25 },
        { label: "Daily Intensity", value: intensityPts, max: 15 }
      ],
      tips
    };
  }

  function renderEfficiencyCard(summary, state) {
    const api = getApi();
    const scoreEl = document.getElementById("efficiencyScoreValue");
    const arcEl = document.getElementById("efficiencyGaugeArc");
    const badgeEl = document.getElementById("efficiencyGradeBadge");
    const verdictEl = document.getElementById("efficiencyVerdictText");
    const pillarsEl = document.getElementById("efficiencyPillarsList");
    const tipsEl = document.getElementById("efficiencyTipsList");
    if (!scoreEl || !arcEl) return;

    const eff = computeEfficiencyProfile(summary, state);
    scoreEl.textContent = String(eff.score);
    const circumference = 2 * Math.PI * 64;
    arcEl.style.strokeDasharray = circumference.toFixed(2);
    arcEl.style.strokeDashoffset = (circumference * (1 - eff.score / 100)).toFixed(2);

    badgeEl.className = `badge ${eff.badgeClass}`;
    badgeEl.textContent = eff.grade;
    verdictEl.textContent = eff.verdict;

    pillarsEl.innerHTML = eff.pillars
      .map((p) => {
        const pct = p.max > 0 ? Math.round((p.value / p.max) * 100) : 0;
        return `
          <div class="eff-pillar">
            <div class="eff-pillar-top">
              <span>${api.escapeHtml(p.label)}</span>
              <strong>${p.value} / ${p.max}</strong>
            </div>
            <div class="progress-track">
              <div class="progress-fill" style="width: ${pct}%;"></div>
            </div>
          </div>
        `;
      })
      .join("");

    tipsEl.innerHTML = eff.tips.map((tip) => `<li>${api.escapeHtml(tip)}</li>`).join("");
  }

  // -------------------- Feature 1: Energy Saving Simulator --------------------
  function syncSimulatorMap(state) {
    const nextMap = new Map();
    state.appliances.forEach((item) => {
      if (simHoursMap.has(item.id)) {
        nextMap.set(item.id, simHoursMap.get(item.id));
      } else {
        nextMap.set(item.id, Number(item.hours));
      }
    });
    simHoursMap = nextMap;
  }

  function computeSimulation(summary, state) {
    const api = getApi();
    syncSimulatorMap(state);

    const simItems = summary.sorted.map((item) => {
      const simHours = simHoursMap.has(item.id) ? simHoursMap.get(item.id) : Number(item.hours);
      const simDaily = api.calculateDailyKWh(item.watts, simHours, item.qty);
      const simMonthly = api.calculateMonthlyKWh(simDaily);
      const simCost = api.calculateEstimatedCost(simMonthly, state.tariff.rate);
      return {
        ...item,
        simHours,
        simDaily,
        simMonthly,
        simCost
      };
    });

    const simDailyKwh = simItems.reduce((s, a) => s + a.simDaily, 0);
    const simMonthlyKwh = api.calculateMonthlyKWh(simDailyKwh);
    const simMonthlyCost = api.calculateEstimatedCost(simMonthlyKwh, state.tariff.rate);
    const savedMonthlyKwh = summary.totalMonthlyKwh - simMonthlyKwh;
    const savedMonthlyCost = summary.totalMonthlyCost - simMonthlyCost;
    const savedYearlyKwh = savedMonthlyKwh * 12;
    const savedYearlyCost = savedMonthlyCost * 12;
    const savedPct = summary.totalMonthlyKwh > 0 ? (savedMonthlyKwh / summary.totalMonthlyKwh) * 100 : 0;

    return {
      simItems,
      simDailyKwh,
      simMonthlyKwh,
      simMonthlyCost,
      savedMonthlyKwh,
      savedMonthlyCost,
      savedYearlyKwh,
      savedYearlyCost,
      savedPct
    };
  }

  function renderSimulator(summary, state) {
    const api = getApi();
    const listEl = document.getElementById("simSlidersList");
    if (!listEl) return;

    const sim = computeSimulation(summary, state);

    document.getElementById("simCurrentBill").textContent = api.formatCurrency(summary.totalMonthlyCost);
    document.getElementById("simCurrentKwh").textContent = `${api.formatNumber(summary.totalMonthlyKwh)} kWh / month (30 days)`;
    document.getElementById("simOptBill").textContent = api.formatCurrency(sim.simMonthlyCost);
    document.getElementById("simOptKwh").textContent = `${api.formatNumber(sim.simMonthlyKwh)} kWh / month (simulated)`;

    const sign = sim.savedMonthlyCost >= 0 ? "" : "+";
    document.getElementById("simMonthlySavings").textContent =
      sim.savedMonthlyCost >= 0
        ? api.formatCurrency(sim.savedMonthlyCost)
        : `-${api.formatCurrency(Math.abs(sim.savedMonthlyCost))}`;
    document.getElementById("simSavingsKwhPct").textContent =
      sim.savedMonthlyKwh >= 0
        ? `${api.formatNumber(sim.savedMonthlyKwh)} kWh saved (${api.formatNumber(sim.savedPct, 1)}%)`
        : `${sign}${api.formatNumber(Math.abs(sim.savedMonthlyKwh))} kWh added`;

    document.getElementById("simYearlySavings").textContent =
      sim.savedYearlyCost >= 0
        ? api.formatCurrency(sim.savedYearlyCost)
        : `-${api.formatCurrency(Math.abs(sim.savedYearlyCost))}`;
    document.getElementById("simYearlyKwh").textContent =
      `Est. 12-mo projection (${api.formatNumber(sim.savedYearlyKwh, 1)} kWh)`;

    const simBadge = document.getElementById("simBudgetStatusBadge");
    const budgetInr = Number(state.budget && state.budget.amount) || api.DEFAULT_BUDGET.amount;
    if (state.tariff.currency !== "INR") {
      simBadge.className = "badge badge-amber";
      simBadge.textContent = `Tariff: ${state.tariff.currency}`;
    } else if (sim.simMonthlyCost > budgetInr) {
      simBadge.className = "badge badge-rose";
      simBadge.textContent = "Simulated: Over Budget";
    } else if (sim.simMonthlyCost >= budgetInr * 0.8) {
      simBadge.className = "badge badge-amber";
      simBadge.textContent = "Simulated: 80%+ Warning";
    } else {
      simBadge.className = "badge badge-green";
      simBadge.textContent = "Simulated: Within Budget";
    }

    if (sim.simItems.length === 0) {
      listEl.innerHTML = `<div class="empty-state">Add appliances first to simulate energy savings.</div>`;
    } else {
      listEl.innerHTML = sim.simItems
        .map((item) => {
          const isModified = Math.abs(item.simHours - Number(item.hours)) > 0.01;
          const diffCost = item.monthlyCost - item.simCost;
          const deltaLabel =
            diffCost > 0.01
              ? `Saves ${api.formatCurrency(diffCost)}/mo`
              : diffCost < -0.01
                ? `+${api.formatCurrency(Math.abs(diffCost))}/mo`
                : "At current usage";
          return `
            <div class="sim-slider-card ${isModified ? "modified" : ""}">
              <div class="sim-slider-top">
                <span class="sim-slider-title">${api.escapeHtml(item.name)}</span>
                <span class="sim-slider-meta">${item.watts}W × Qty ${item.qty} (Current: ${item.hours} hrs)</span>
              </div>
              <div class="sim-slider-controls">
                <input
                  class="sim-range"
                  type="range"
                  min="0"
                  max="24"
                  step="0.1"
                  value="${item.simHours}"
                  data-sim-id="${item.id}"
                  aria-label="Simulated daily hours for ${api.escapeHtml(item.name)}"
                />
                <span class="sim-hours-pill">${api.formatNumber(item.simHours, 1)} hrs/d</span>
              </div>
              <div class="sim-slider-foot">
                <span>${api.formatNumber(item.simMonthly)} kWh/mo · ${api.formatCurrency(item.simCost)}</span>
                <strong>${deltaLabel}</strong>
              </div>
            </div>
          `;
        })
        .join("");
    }

    const impactEl = document.getElementById("simImpactSummary");
    if (sim.savedMonthlyKwh > 0.05) {
      const co2SavedMo = sim.savedMonthlyKwh * carbonFactor;
      impactEl.innerHTML = `Optimised schedule reduces daily load from <strong>${api.formatNumber(summary.totalDailyKwh)} kWh</strong> to <strong>${api.formatNumber(sim.simDailyKwh)} kWh</strong>, saving <strong>${api.formatCurrency(sim.savedMonthlyCost)}/month</strong> (<strong>${api.formatCurrency(sim.savedYearlyCost)}/year est.</strong>) and cutting ~<strong>${api.formatNumber(co2SavedMo, 1)} kg CO₂/month</strong>.`;
    } else if (sim.savedMonthlyKwh < -0.05) {
      impactEl.innerHTML = `Simulated runtime increases consumption by <strong>${api.formatNumber(Math.abs(sim.savedMonthlyKwh))} kWh/month</strong> (+<strong>${api.formatCurrency(Math.abs(sim.savedMonthlyCost))}/month</strong>). Move sliders left to test savings.`;
    } else {
      impactEl.innerHTML = `Sliders match your current saved schedule (<strong>${api.formatNumber(summary.totalMonthlyKwh)} kWh/month</strong>). Drag any slider or click <strong>Eco Mode (-20% Hours)</strong> to preview savings.`;
    }

    if (state.activeSection === "simulator") {
      drawSimulatorChart(sim);
    }
  }

  function drawSimulatorChart(sim) {
    const api = getApi();
    const canvas = document.getElementById("simCompareCanvas");
    const prep = prepareUpgradeCanvas(canvas);
    if (!prep) return;
    const { ctx, width, height } = prep;
    upgradeChartRegions.sim = [];

    const items = sim.simItems.slice(0, 5);
    if (items.length === 0) {
      drawEmptyCanvasMsg(ctx, width, height, "Add appliances to compare current vs optimised load");
      return;
    }

    const pad = { top: 26, right: 16, bottom: 42, left: 48 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const maxVal = Math.max(...items.map((i) => Math.max(i.monthlyKwh, i.simMonthly)), 10) * 1.18;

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

    // Legend top-right
    ctx.textAlign = "left";
    ctx.fillStyle = "#60a5fa";
    ctx.fillRect(width - 175, 6, 10, 10);
    ctx.fillStyle = "#cbd5e1";
    ctx.fillText("Current", width - 160, 11);
    ctx.fillStyle = "#10b981";
    ctx.fillRect(width - 100, 6, 10, 10);
    ctx.fillStyle = "#cbd5e1";
    ctx.fillText("Optimised", width - 85, 11);

    const slotW = plotW / items.length;
    const barW = Math.min(24, slotW * 0.34);
    const gap = 4;

    items.forEach((item, idx) => {
      const centerX = pad.left + idx * slotW + slotW / 2;
      const x1 = centerX - barW - gap / 2;
      const x2 = centerX + gap / 2;

      const h1 = Math.max((item.monthlyKwh / maxVal) * plotH, 3);
      const y1 = pad.top + plotH - h1;
      drawRoundedTopBar(ctx, x1, y1, barW, h1, 4, "#3b82f6");

      const h2 = Math.max((item.simMonthly / maxVal) * plotH, 3);
      const y2 = pad.top + plotH - h2;
      drawRoundedTopBar(ctx, x2, y2, barW, h2, 4, "#10b981");

      ctx.fillStyle = "#94a3b8";
      ctx.font = "500 11px Inter, Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      const shortName = item.name.length > 10 ? `${item.name.slice(0, 9)}…` : item.name;
      ctx.fillText(shortName, centerX, pad.top + plotH + 10);

      upgradeChartRegions.sim.push(
        {
          x: x1,
          y: y1,
          w: barW,
          h: h1,
          label: `${item.name} (Current)`,
          valueText: `${api.formatNumber(item.monthlyKwh)} kWh/mo · ${api.formatCurrency(item.monthlyCost)}`
        },
        {
          x: x2,
          y: y2,
          w: barW,
          h: h2,
          label: `${item.name} (Simulated)`,
          valueText: `${api.formatNumber(item.simMonthly)} kWh/mo · ${api.formatCurrency(item.simCost)}`
        }
      );
    });
  }

  // -------------------- Feature 2: Carbon Footprint Tracker --------------------
  function computeCarbonProfile(summary) {
    const dailyKg = summary.totalDailyKwh * carbonFactor;
    const monthlyKg = summary.totalMonthlyKwh * carbonFactor;
    const yearlyKg = monthlyKg * 12;
    const yearlyTonnes = yearlyKg / 1000;
    const treesNeeded = monthlyKg > 0 ? Math.ceil(monthlyKg / TREE_KG_CO2_PER_MONTH) : 0;
    const carKmEq = monthlyKg / CAR_KG_CO2_PER_KM;
    return { dailyKg, monthlyKg, yearlyKg, yearlyTonnes, treesNeeded, carKmEq };
  }

  function renderCarbonTracker(summary, state) {
    const api = getApi();
    const selectEl = document.getElementById("carbonRegionSelect");
    if (!selectEl) return;

    selectEl.value = String(carbonFactor);
    const carbon = computeCarbonProfile(summary);

    document.getElementById("carbonDailyKg").textContent = `${api.formatNumber(carbon.dailyKg, 2)} kg`;
    document.getElementById("carbonDailySub").textContent = `From ${api.formatNumber(summary.totalDailyKwh)} kWh/day (est.)`;
    document.getElementById("carbonMonthlyKg").textContent = `${api.formatNumber(carbon.monthlyKg, 2)} kg`;
    document.getElementById("carbonMonthlySub").textContent = `Using ${carbonFactor} kg CO₂/kWh factor`;
    document.getElementById("carbonYearlyTonnes").textContent = `${api.formatNumber(carbon.yearlyTonnes, 2)} t`;
    document.getElementById("carbonYearlyKgSub").textContent = `${api.formatNumber(carbon.yearlyKg, 0)} kg CO₂/year (12×30d est.)`;
    document.getElementById("carbonTreesNeeded").textContent = `${carbon.treesNeeded} trees`;
    document.getElementById("carbonCarEqSub").textContent = `≈ ${api.formatNumber(carbon.carKmEq, 0)} km car travel/mo`;

    const suggEl = document.getElementById("carbonSuggestionsList");
    const recBadge = document.getElementById("carbonRecBadge");
    if (summary.sorted.length === 0) {
      recBadge.textContent = "No Devices";
      suggEl.innerHTML = `<div class="ai-rec-item info"><div class="ai-rec-body"><span class="ai-rec-badge">Getting Started</span><h4>Add appliances to compute CO₂ footprint</h4><p>Once appliances are added, VoltPulse estimates emissions directly from your kWh usage.</p></div></div>`;
    } else {
      const top = summary.sorted[0];
      const topCo2 = top.monthlyKwh * carbonFactor;
      const cutHr = top.hours >= 1 ? 1 : Number((top.hours * 0.25).toFixed(2));
      const cutKwhMo = api.calculateMonthlyKWh(api.calculateDailyKWh(top.watts, cutHr, top.qty));
      const cutCo2Mo = cutKwhMo * carbonFactor;

      const items = [
        {
          type: "alert",
          badge: "Primary Emitter",
          title: `${top.name} emits ~${api.formatNumber(topCo2, 1)} kg CO₂/month`,
          body: `Reducing ${top.name} by ${cutHr} hr/day cuts ${api.formatNumber(cutCo2Mo, 1)} kg CO₂/month (${api.formatNumber(cutCo2Mo * 12, 0)} kg/year est.) and saves ${api.formatCurrency(api.calculateEstimatedCost(cutKwhMo, state.tariff.rate))}/month.`
        },
        {
          type: "saving",
          badge: "Standby & Thermostat",
          title: "Raise AC setpoint by 1–2°C or enable Eco timers",
          body: "Avoiding unnecessary compressor cycles on cooling/heating loads delivers the fastest kWh and CO₂ drop without sacrificing comfort."
        },
        {
          type: "info",
          badge: "Methodology Note",
          title: "Transparent Grid Emission Estimate",
          body: `Emissions are estimated as kWh × ${carbonFactor} kg CO₂/kWh (trees ≈ ${TREE_KG_CO2_PER_MONTH} kg/mo, car ≈ ${CAR_KG_CO2_PER_KM} kg/km). Switch region above for local accuracy.`
        }
      ];

      recBadge.textContent = `${items.length} Insights`;
      suggEl.innerHTML = items
        .map(
          (r) => `
            <article class="ai-rec-item ${r.type}">
              <div class="ai-rec-body">
                <span class="ai-rec-badge">${api.escapeHtml(r.badge)}</span>
                <h4>${api.escapeHtml(r.title)}</h4>
                <p>${api.escapeHtml(r.body)}</p>
              </div>
            </article>
          `
        )
        .join("");
    }

    if (state.activeSection === "carbon") {
      drawCarbonChart(summary);
    }
  }

  function drawCarbonChart(summary) {
    const api = getApi();
    const canvas = document.getElementById("carbonChartCanvas");
    const prep = prepareUpgradeCanvas(canvas);
    if (!prep) return;
    const { ctx, width, height } = prep;
    upgradeChartRegions.carbon = [];

    const items = summary.sorted.slice(0, 7);
    if (items.length === 0) {
      drawEmptyCanvasMsg(ctx, width, height, "Add appliances to visualize CO₂ emissions");
      return;
    }

    const pad = { top: 20, right: 16, bottom: 42, left: 48 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const maxVal = Math.max(...items.map((i) => i.monthlyKwh * carbonFactor), 10) * 1.15;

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
      ctx.fillText(`${Math.round(val)}`, pad.left - 8, y);
    }

    const slotW = plotW / items.length;
    const barW = Math.min(42, slotW * 0.56);

    items.forEach((item, idx) => {
      const co2 = item.monthlyKwh * carbonFactor;
      const barH = Math.max((co2 / maxVal) * plotH, 3);
      const x = pad.left + idx * slotW + (slotW - barW) / 2;
      const y = pad.top + plotH - barH;

      const grad = ctx.createLinearGradient(x, y, x, pad.top + plotH);
      grad.addColorStop(0, "#10b981");
      grad.addColorStop(1, "rgba(6, 182, 212, 0.35)");
      drawRoundedTopBar(ctx, x, y, barW, barH, 6, grad);

      ctx.fillStyle = "#94a3b8";
      ctx.font = "500 11px Inter, Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      const shortName = item.name.length > 10 ? `${item.name.slice(0, 9)}…` : item.name;
      ctx.fillText(shortName, x + barW / 2, pad.top + plotH + 10);

      upgradeChartRegions.carbon.push({
        x,
        y,
        w: barW,
        h: barH,
        label: item.name,
        valueText: `${api.formatNumber(co2, 2)} kg CO₂/mo (${api.formatNumber(item.monthlyKwh)} kWh)`
      });
    });
  }

  // -------------------- Feature 3: Smart Usage Calendar --------------------
  function getEffectiveDailyLimit(summary, state) {
    if (customDailyLimit && customDailyLimit > 0) return customDailyLimit;
    const api = getApi();
    const budgetInr = Number(state.budget && state.budget.amount) || api.DEFAULT_BUDGET.amount;
    if (state.tariff.currency === "INR" && state.tariff.rate > 0 && budgetInr > 0) {
      return Number((budgetInr / state.tariff.rate / 30).toFixed(2));
    }
    return summary.totalDailyKwh > 0 ? Number((summary.totalDailyKwh * 1.1).toFixed(2)) : 15;
  }

  function renderUsageCalendar(summary, state) {
    const api = getApi();
    const gridEl = document.getElementById("calendarGrid");
    if (!gridEl) return;

    const year = calendarViewDate.getFullYear();
    const month = calendarViewDate.getMonth();
    const monthTitle = calendarViewDate.toLocaleString("en-US", { month: "long", year: "numeric" });
    document.getElementById("calendarMonthTitle").textContent = monthTitle;

    const dailyLimit = getEffectiveDailyLimit(summary, state);
    document.getElementById("calDailyLimitLabel").textContent = `Daily Alert Limit: ${api.formatNumber(dailyLimit, 2)} kWh`;

    const limitInput = document.getElementById("calAlertLimitInput");
    if (limitInput && document.activeElement !== limitInput) {
      limitInput.value = dailyLimit;
    }

    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const todayIso = toIsoDate(new Date());

    let html = "";
    for (let i = 0; i < firstDay; i++) {
      html += `<div class="cal-spacer" aria-hidden="true"></div>`;
    }

    const highAlertDays = [];
    let loggedCount = 0;

    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const hasLog = Object.prototype.hasOwnProperty.call(dailyLogs, iso);
      const val = hasLog ? Number(dailyLogs[iso]) : null;

      let statusClass = "unlogged";
      let tagText = "No log";
      let valueText = "—";

      if (hasLog && Number.isFinite(val)) {
        loggedCount += 1;
        valueText = `${api.formatNumber(val, 1)} kWh`;
        if (val > dailyLimit) {
          statusClass = "high";
          tagText = "High Alert";
          highAlertDays.push({ iso, val });
        } else if (val >= dailyLimit * 0.75) {
          statusClass = "normal";
          tagText = "Normal";
        } else {
          statusClass = "low";
          tagText = "Low";
        }
      }

      const isToday = iso === todayIso;
      const isSelected = iso === selectedDateIso;

      html += `
        <button
          type="button"
          class="cal-day ${statusClass} ${isToday ? "today" : ""} ${isSelected ? "selected" : ""}"
          data-cal-date="${iso}"
          role="gridcell"
          aria-label="${iso}: ${hasLog ? valueText : "No reading logged"}"
        >
          <span class="cal-day-num">${day}</span>
          <span class="cal-day-kwh">${valueText}</span>
          <span class="cal-day-tag">${tagText}</span>
        </button>
      `;
    }

    gridEl.innerHTML = html;

    // Sync right-hand Day Editor form
    const dateInput = document.getElementById("calDateInput");
    const kwhInput = document.getElementById("calKwhInput");
    if (dateInput && document.activeElement !== dateInput) {
      dateInput.value = selectedDateIso;
    }
    const selHasLog = Object.prototype.hasOwnProperty.call(dailyLogs, selectedDateIso);
    document.getElementById("calSelectedDateTitle").textContent = `Log Reading · ${selectedDateIso}`;
    if (kwhInput && document.activeElement !== kwhInput) {
      kwhInput.value = selHasLog ? dailyLogs[selectedDateIso] : "";
    }

    // Alerts list
    const alertsEl = document.getElementById("calAlertsList");
    const alertBadge = document.getElementById("calAlertCountBadge");
    const baselineExceeded = summary.totalDailyKwh > dailyLimit;
    const totalAlertCount = highAlertDays.length + (baselineExceeded ? 1 : 0);

    if (totalAlertCount === 0) {
      alertBadge.className = "badge badge-green";
      alertBadge.textContent = "0 Alerts";
    } else {
      alertBadge.className = "badge badge-rose";
      alertBadge.textContent = `${totalAlertCount} Alert${totalAlertCount === 1 ? "" : "s"}`;
    }

    const alertsHtml = [];
    if (baselineExceeded) {
      alertsHtml.push(`
        <div class="cal-alert-item">
          <strong>Current Appliance Baseline Exceeds Limit:</strong> Your registered appliances draw <strong>${api.formatNumber(summary.totalDailyKwh)} kWh/day</strong> vs your <strong>${api.formatNumber(dailyLimit)} kWh/day</strong> alert threshold.
        </div>
      `);
    }
    highAlertDays.forEach((item) => {
      alertsHtml.push(`
        <div class="cal-alert-item">
          <strong>${item.iso}:</strong> Logged <strong>${api.formatNumber(item.val, 2)} kWh</strong> (+${api.formatNumber(item.val - dailyLimit, 2)} kWh above daily limit).
        </div>
      `);
    });

    if (alertsHtml.length === 0) {
      alertsHtml.push(`
        <div class="cal-alert-item safe">
          ${loggedCount === 0
            ? `No daily readings logged in ${monthTitle} yet. Select a date and click <strong>Save Day Log</strong> or <strong>Log Current Est.</strong> to start tracking real usage.`
            : `All ${loggedCount} logged day${loggedCount === 1 ? "" : "s"} in ${monthTitle} are within your ${api.formatNumber(dailyLimit, 2)} kWh/day threshold.`}
        </div>
      `);
    }

    alertsEl.innerHTML = alertsHtml.join("");
  }

  // -------------------- Feature 6: Advanced Analytics --------------------
  function renderAdvancedAnalytics(summary, state) {
    const api = getApi();
    const peakEl = document.getElementById("anPeakWatts");
    if (!peakEl) return;

    const peakWatts = state.appliances.reduce((s, a) => s + Number(a.watts) * Number(a.qty), 0);
    const dailyCost = api.calculateEstimatedCost(summary.totalDailyKwh, state.tariff.rate);
    const annualBill = summary.totalMonthlyCost * 12;
    const annualKwh = summary.totalMonthlyKwh * 12;
    const eff = computeEfficiencyProfile(summary, state);

    peakEl.textContent = `${api.formatNumber(peakWatts, 0)} W`;
    document.getElementById("anDailyCost").textContent = api.formatCurrency(dailyCost);
    document.getElementById("anDailyKwhFoot").textContent = `${api.formatNumber(summary.totalDailyKwh)} kWh / day`;
    document.getElementById("anAnnualBill").textContent = api.formatCurrency(annualBill);
    document.getElementById("anAnnualKwhFoot").textContent = `${api.formatNumber(annualKwh, 0)} kWh/yr (12×30d est.)`;
    document.getElementById("anEfficiencyScore").textContent = `${eff.score} / 100`;
    document.getElementById("anEfficiencyGrade").textContent = eff.grade;

    document.getElementById("anExpenseTotalBadge").textContent = api.formatCurrency(summary.totalMonthlyCost);

    const budgetInr = Number(state.budget && state.budget.amount) || api.DEFAULT_BUDGET.amount;
    const budgetPctBadge = document.getElementById("anBudgetPctBadge");
    if (state.tariff.currency === "INR" && budgetInr > 0) {
      const usedPct = (summary.totalMonthlyCost / budgetInr) * 100;
      budgetPctBadge.className = usedPct > 100 ? "badge badge-rose" : usedPct >= 80 ? "badge badge-amber" : "badge badge-green";
      budgetPctBadge.textContent = `${api.formatNumber(usedPct, 1)}% Used`;
    } else {
      budgetPctBadge.className = "badge badge-amber";
      budgetPctBadge.textContent = `Tariff: ${state.tariff.currency}`;
    }

    const carbon = computeCarbonProfile(summary);
    document.getElementById("anQuickSummaryList").innerHTML = `
      <div class="tariff-preview-row">
        <span>Registered Appliances</span>
        <strong>${state.appliances.length} devices</strong>
      </div>
      <div class="tariff-preview-row">
        <span>Energy Efficiency Score</span>
        <strong>${eff.score} / 100 (${api.escapeHtml(eff.grade)})</strong>
      </div>
      <div class="tariff-preview-row">
        <span>Est. Monthly CO₂ Footprint</span>
        <strong>${api.formatNumber(carbon.monthlyKg, 1)} kg CO₂</strong>
      </div>
      <div class="tariff-preview-row total">
        <span>Estimated Monthly Bill</span>
        <strong>${api.formatCurrency(summary.totalMonthlyCost)}</strong>
      </div>
    `;

    if (state.activeSection === "analytics") {
      drawAnalyticsConsumptionChart(summary);
      drawAnalyticsExpenseChart(summary);
      drawAnalyticsBudgetTrendChart(state);
    }
  }

  function drawAnalyticsConsumptionChart(summary) {
    const api = getApi();
    const canvas = document.getElementById("anConsumptionCanvas");
    const prep = prepareUpgradeCanvas(canvas);
    if (!prep) return;
    const { ctx, width, height } = prep;
    upgradeChartRegions.anConsumption = [];

    const items = summary.sorted.slice(0, 7);
    if (items.length === 0) {
      drawEmptyCanvasMsg(ctx, width, height, "Add appliances to view consumption analytics");
      return;
    }

    const isDaily = analyticsPeriod === "daily";
    const values = items.map((i) => (isDaily ? i.dailyKwh : i.monthlyKwh));
    const pad = { top: 20, right: 16, bottom: 42, left: 48 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const maxVal = Math.max(...values, 1) * 1.18;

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
      ctx.fillText(val >= 10 ? Math.round(val).toString() : val.toFixed(1), pad.left - 8, y);
    }

    const slotW = plotW / items.length;
    const barW = Math.min(42, slotW * 0.56);

    items.forEach((item, idx) => {
      const v = isDaily ? item.dailyKwh : item.monthlyKwh;
      const barH = Math.max((v / maxVal) * plotH, 3);
      const x = pad.left + idx * slotW + (slotW - barW) / 2;
      const y = pad.top + plotH - barH;

      const grad = ctx.createLinearGradient(x, y, x, pad.top + plotH);
      grad.addColorStop(0, isDaily ? "#22d3ee" : item.color);
      grad.addColorStop(1, "rgba(37, 99, 235, 0.3)");
      drawRoundedTopBar(ctx, x, y, barW, barH, 6, grad);

      ctx.fillStyle = "#94a3b8";
      ctx.font = "500 11px Inter, Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      const shortName = item.name.length > 10 ? `${item.name.slice(0, 9)}…` : item.name;
      ctx.fillText(shortName, x + barW / 2, pad.top + plotH + 10);

      upgradeChartRegions.anConsumption.push({
        x,
        y,
        w: barW,
        h: barH,
        label: item.name,
        valueText: isDaily ? `${api.formatNumber(v)} kWh/day` : `${api.formatNumber(v)} kWh/month`
      });
    });
  }

  function drawAnalyticsExpenseChart(summary) {
    const api = getApi();
    const canvas = document.getElementById("anExpenseCanvas");
    const prep = prepareUpgradeCanvas(canvas);
    if (!prep) return;
    const { ctx, width, height } = prep;
    upgradeChartRegions.anExpense = [];

    const items = summary.sorted.slice(0, 6);
    if (items.length === 0) {
      drawEmptyCanvasMsg(ctx, width, height, "Add appliances to view expense breakdown");
      return;
    }

    const pad = { top: 14, right: 74, bottom: 16, left: 112 };
    const plotW = Math.max(width - pad.left - pad.right, 60);
    const plotH = height - pad.top - pad.bottom;
    const maxCost = Math.max(...items.map((i) => i.monthlyCost), 10) * 1.1;
    const rowH = plotH / items.length;
    const barH = Math.min(22, rowH * 0.56);

    items.forEach((item, idx) => {
      const y = pad.top + idx * rowH + (rowH - barH) / 2;
      const w = Math.max((item.monthlyCost / maxCost) * plotW, 4);

      ctx.fillStyle = "#cbd5e1";
      ctx.font = "500 11px Inter, Segoe UI, sans-serif";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      const label = item.name.length > 14 ? `${item.name.slice(0, 13)}…` : item.name;
      ctx.fillText(label, pad.left - 10, y + barH / 2);

      const grad = ctx.createLinearGradient(pad.left, y, pad.left + w, y);
      grad.addColorStop(0, "#2563eb");
      grad.addColorStop(1, item.color);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(pad.left, y, w, barH, 5) : ctx.rect(pad.left, y, w, barH);
      ctx.fill();

      ctx.fillStyle = "#93c5fd";
      ctx.textAlign = "left";
      ctx.fillText(api.formatCurrency(item.monthlyCost), pad.left + w + 8, y + barH / 2);

      upgradeChartRegions.anExpense.push({
        x: pad.left,
        y,
        w,
        h: barH,
        label: item.name,
        valueText: `${api.formatCurrency(item.monthlyCost)} / month (${api.formatNumber(item.monthlyKwh)} kWh)`
      });
    });
  }

  function drawAnalyticsBudgetTrendChart(state) {
    const api = getApi();
    const canvas = document.getElementById("anBudgetTrendCanvas");
    const prep = prepareUpgradeCanvas(canvas);
    if (!prep) return;
    const { ctx, width, height } = prep;
    upgradeChartRegions.anBudgetTrend = [];

    if (!state.months || state.months.length === 0) {
      drawEmptyCanvasMsg(ctx, width, height, "Record months in Compare Months to plot bill trends");
      return;
    }

    const budgetInr = Number(state.budget && state.budget.amount) || api.DEFAULT_BUDGET.amount;
    const showBudgetLine = state.tariff.currency === "INR" && budgetInr > 0;
    const bills = state.months.map((m) => ({
      month: m.month,
      kwh: Number(m.kwh),
      bill: api.calculateEstimatedCost(m.kwh, state.tariff.rate)
    }));

    const maxVal = Math.max(...bills.map((b) => b.bill), showBudgetLine ? budgetInr : 0, 100) * 1.15;
    const pad = { top: 24, right: 20, bottom: 42, left: 56 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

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

    const slotW = plotW / bills.length;
    const barW = Math.min(38, slotW * 0.56);

    bills.forEach((b, idx) => {
      const barH = Math.max((b.bill / maxVal) * plotH, 3);
      const x = pad.left + idx * slotW + (slotW - barW) / 2;
      const y = pad.top + plotH - barH;
      const over = showBudgetLine && b.bill > budgetInr;

      const grad = ctx.createLinearGradient(x, y, x, pad.top + plotH);
      grad.addColorStop(0, over ? "#f43f5e" : "#38bdf8");
      grad.addColorStop(1, over ? "rgba(244, 63, 94, 0.25)" : "rgba(37, 99, 235, 0.28)");
      drawRoundedTopBar(ctx, x, y, barW, barH, 6, grad);

      ctx.fillStyle = "#94a3b8";
      ctx.font = "500 11px Inter, Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(b.month, x + barW / 2, pad.top + plotH + 10);

      upgradeChartRegions.anBudgetTrend.push({
        x,
        y,
        w: barW,
        h: barH,
        label: b.month,
        valueText: `${api.formatCurrency(b.bill)} (${api.formatNumber(b.kwh, 1)} kWh)`
      });
    });

    if (showBudgetLine) {
      const budgetY = pad.top + plotH - (budgetInr / maxVal) * plotH;
      ctx.save();
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = "#f59e0b";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(pad.left, budgetY);
      ctx.lineTo(width - pad.right, budgetY);
      ctx.stroke();
      ctx.fillStyle = "#fbbf24";
      ctx.font = "600 10px Inter, Segoe UI, sans-serif";
      ctx.textAlign = "right";
      ctx.textBaseline = "bottom";
      ctx.fillText(`Budget: ${api.formatCurrencyWithSettings(budgetInr, "INR")}`, width - pad.right, budgetY - 4);
      ctx.restore();
    }
  }

  // -------------------- Feature 4: PDF Report Preview & Pure-JS PDF 1.4 Writer --------------------
  function getBudgetStatusSummary(summary, state) {
    const api = getApi();
    const budgetInr = Number(state.budget && state.budget.amount) || api.DEFAULT_BUDGET.amount;
    if (state.tariff.currency !== "INR") {
      return `Budget saved in INR (${api.formatCurrencyWithSettings(budgetInr, "INR")}), active tariff in ${state.tariff.currency}`;
    }
    const pct = budgetInr > 0 ? (summary.totalMonthlyCost / budgetInr) * 100 : 0;
    if (summary.totalMonthlyCost > budgetInr) {
      return `Exceeded (${api.formatNumber(pct, 1)}% of ${api.formatCurrencyWithSettings(budgetInr, "INR")} limit)`;
    }
    if (pct >= 80) {
      return `80%+ Warning (${api.formatNumber(pct, 1)}% of ${api.formatCurrencyWithSettings(budgetInr, "INR")} limit)`;
    }
    return `Within Budget (${api.formatNumber(pct, 1)}% of ${api.formatCurrencyWithSettings(budgetInr, "INR")} limit)`;
  }

  function renderPdfReportPreview() {
    const api = getApi();
    const container = document.getElementById("pdfReportPreviewBody");
    if (!container) return;

    const state = api.getState();
    const summary = api.computeSummary();
    const eff = computeEfficiencyProfile(summary, state);
    const carbon = computeCarbonProfile(summary);
    const budgetStatusText = getBudgetStatusSummary(summary, state);
    const nowStr = new Date().toLocaleString();

    const rowsHtml = summary.sorted.length === 0
      ? `<tr><td colspan="6" class="empty-state">No appliances registered.</td></tr>`
      : summary.sorted
          .map(
            (a) => `
          <tr>
            <td><strong>${api.escapeHtml(a.name)}</strong></td>
            <td>${a.watts} W</td>
            <td>${a.hours} h × ${a.qty}</td>
            <td>${api.formatNumber(a.dailyKwh)} kWh</td>
            <td>${api.formatNumber(a.monthlyKwh)} kWh</td>
            <td>${api.formatCurrency(a.monthlyCost)}</td>
          </tr>
        `
          )
          .join("");

    container.innerHTML = `
      <div class="report-sheet">
        <div class="report-sheet-head">
          <div>
            <h4>VoltPulse — Smart Electricity Usage Report</h4>
            <p>Generated on ${api.escapeHtml(nowStr)} · Tariff: ${api.formatCurrency(state.tariff.rate)} / kWh (${state.tariff.currency})</p>
          </div>
          <span class="badge ${eff.badgeClass}">Efficiency: ${eff.score}/100</span>
        </div>

        <div class="report-kpi-row">
          <div class="report-mini-stat">
            <span>Total Daily Usage</span>
            <strong>${api.formatNumber(summary.totalDailyKwh)} kWh</strong>
          </div>
          <div class="report-mini-stat">
            <span>Est. Monthly (30d)</span>
            <strong>${api.formatNumber(summary.totalMonthlyKwh)} kWh</strong>
          </div>
          <div class="report-mini-stat">
            <span>Estimated Bill</span>
            <strong>${api.formatCurrency(summary.totalMonthlyCost)}</strong>
          </div>
          <div class="report-mini-stat">
            <span>Est. Monthly CO₂</span>
            <strong>${api.formatNumber(carbon.monthlyKg, 1)} kg</strong>
          </div>
        </div>

        <div>
          <p class="report-subhead">Budget Status</p>
          <p style="font-size:0.84rem;color:var(--text-secondary);">${api.escapeHtml(budgetStatusText)}</p>
        </div>

        <div>
          <p class="report-subhead">Registered Appliances (${summary.sorted.length})</p>
          <div class="table-responsive">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Appliance</th>
                  <th>Watts</th>
                  <th>Usage</th>
                  <th>Daily</th>
                  <th>Monthly</th>
                  <th>Est. Cost</th>
                </tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>
        </div>

        <div>
          <p class="report-subhead">Efficiency &amp; Energy-Saving Recommendations</p>
          <ul class="efficiency-tips-list">
            ${eff.tips.map((t) => `<li>${api.escapeHtml(t)}</li>`).join("")}
          </ul>
        </div>
      </div>
    `;
  }

  function sanitizePdfText(str) {
    // Map Unicode glyphs outside standard WinAnsi Type1 Helvetica cleanly
    return String(str)
      .replace(/₹/g, "INR ")
      .replace(/€/g, "EUR ")
      .replace(/£/g, "GBP ")
      .replace(/₂/g, "2")
      .replace(/×/g, "x")
      .replace(/[—–]/g, "-")
      .replace(/[•·]/g, "|")
      .replace(/[^\x20-\x7E]/g, " ")
      .replace(/\\/g, "\\\\")
      .replace(/\(/g, "\\(")
      .replace(/\)/g, "\\)");
  }

  function wrapPdfText(text, maxChars) {
    const words = String(text).split(/\s+/);
    const lines = [];
    let current = "";
    words.forEach((word) => {
      if (!current) {
        current = word;
      } else if (current.length + 1 + word.length <= maxChars) {
        current += ` ${word}`;
      } else {
        lines.push(current);
        current = word;
      }
    });
    if (current) lines.push(current);
    return lines;
  }

  function buildPdfBlob() {
    const api = getApi();
    const state = api.getState();
    const summary = api.computeSummary();
    const eff = computeEfficiencyProfile(summary, state);
    const carbon = computeCarbonProfile(summary);
    const budgetStatusText = getBudgetStatusSummary(summary, state);

    const pages = [];
    let ops = [];
    let y = 740;

    const startPage = (isFirst) => {
      ops = [];
      if (isFirst) {
        // Midnight navy header banner
        ops.push("0.04 0.08 0.20 rg 40 732 515 62 re f");
        ops.push("0.15 0.39 0.92 rg 40 730 515 3 re f");
        ops.push("BT /F2 17 Tf 1 1 1 rg 54 768 Td (VoltPulse - Smart Electricity Usage Report) Tj ET");
        ops.push(`BT /F1 9.5 Tf 0.72 0.86 0.98 rg 54 748 Td (${sanitizePdfText(`Generated: ${new Date().toLocaleString()} | Tariff: ${api.formatCurrency(state.tariff.rate)}/kWh (${state.tariff.currency})`)}) Tj ET`);
        y = 708;
      } else {
        ops.push("BT /F2 11 Tf 0.15 0.39 0.92 rg 40 786 Td (VoltPulse - Smart Electricity Usage Report (Continued)) Tj ET");
        ops.push("0.82 0.86 0.92 RG 0.8 w 40 778 m 555 778 l S");
        y = 758;
      }
    };

    const ensureSpace = (needed) => {
      if (y - needed < 54) {
        pages.push(ops.join("\n"));
        startPage(false);
      }
    };

    const addSectionHeading = (title) => {
      ensureSpace(28);
      y -= 8;
      ops.push(`BT /F2 12 Tf 0.08 0.24 0.56 rg 40 ${y} Td (${sanitizePdfText(title)}) Tj ET`);
      y -= 6;
      ops.push(`0.82 0.87 0.94 RG 0.7 w 40 ${y} m 555 ${y} l S`);
      y -= 14;
    };

    const addTextLine = (text, opts = {}) => {
      const size = opts.size || 10;
      const font = opts.bold ? "/F2" : "/F1";
      const color = opts.color || "0.12 0.16 0.24";
      const x = opts.x || 40;
      const lineH = opts.lineH || 14;
      const wrapped = wrapPdfText(text, opts.maxChars || 88);
      wrapped.forEach((line) => {
        ensureSpace(lineH);
        ops.push(`BT ${font} ${size} Tf ${color} rg ${x} ${y} Td (${sanitizePdfText(line)}) Tj ET`);
        y -= lineH;
      });
    };

    startPage(true);

    // 1. Executive Summary
    addSectionHeading("1. Executive Energy & Budget Summary");
    addTextLine(`Total Daily Consumption: ${api.formatNumber(summary.totalDailyKwh)} kWh/day`, { bold: true });
    addTextLine(`Estimated Monthly Consumption (30 days): ${api.formatNumber(summary.totalMonthlyKwh)} kWh/month`);
    addTextLine(`Estimated Monthly Bill: ${api.formatCurrency(summary.totalMonthlyCost)} (at ${api.formatCurrency(state.tariff.rate)}/kWh)`);
    addTextLine(`Budget Status: ${budgetStatusText}`);
    addTextLine(`Energy Efficiency Score: ${eff.score}/100 (${eff.grade})`);
    addTextLine(`Estimated Monthly Carbon Footprint: ${api.formatNumber(carbon.monthlyKg, 2)} kg CO2 (Factor: ${carbonFactor} kg CO2/kWh)`);

    // 2. Registered Appliances Table
    addSectionHeading(`2. Registered Appliances (${summary.sorted.length})`);
    if (summary.sorted.length === 0) {
      addTextLine("No appliances currently registered.");
    } else {
      ensureSpace(22);
      ops.push("0.93 0.95 0.98 rg 40 " + (y - 4) + " 515 16 re f");
      ops.push(`BT /F2 8.5 Tf 0.15 0.22 0.35 rg 44 ${y} Td (Appliance) Tj ET`);
      ops.push(`BT /F2 8.5 Tf 0.15 0.22 0.35 rg 225 ${y} Td (Watts) Tj ET`);
      ops.push(`BT /F2 8.5 Tf 0.15 0.22 0.35 rg 280 ${y} Td (Hrs x Qty) Tj ET`);
      ops.push(`BT /F2 8.5 Tf 0.15 0.22 0.35 rg 350 ${y} Td (Daily kWh) Tj ET`);
      ops.push(`BT /F2 8.5 Tf 0.15 0.22 0.35 rg 418 ${y} Td (Monthly kWh) Tj ET`);
      ops.push(`BT /F2 8.5 Tf 0.15 0.22 0.35 rg 492 ${y} Td (Est. Cost) Tj ET`);
      y -= 18;

      summary.sorted.forEach((item) => {
        ensureSpace(16);
        const shortName = item.name.length > 30 ? `${item.name.slice(0, 29)}...` : item.name;
        ops.push(`BT /F1 8.5 Tf 0.12 0.16 0.24 rg 44 ${y} Td (${sanitizePdfText(shortName)}) Tj ET`);
        ops.push(`BT /F1 8.5 Tf 0.12 0.16 0.24 rg 225 ${y} Td (${item.watts} W) Tj ET`);
        ops.push(`BT /F1 8.5 Tf 0.12 0.16 0.24 rg 280 ${y} Td (${item.hours}h x ${item.qty}) Tj ET`);
        ops.push(`BT /F1 8.5 Tf 0.12 0.16 0.24 rg 350 ${y} Td (${api.formatNumber(item.dailyKwh)}) Tj ET`);
        ops.push(`BT /F1 8.5 Tf 0.12 0.16 0.24 rg 418 ${y} Td (${api.formatNumber(item.monthlyKwh)}) Tj ET`);
        ops.push(`BT /F1 8.5 Tf 0.12 0.16 0.24 rg 492 ${y} Td (${sanitizePdfText(api.formatCurrency(item.monthlyCost))}) Tj ET`);
        y -= 14;
      });
    }

    // 3. Monthly History
    if (state.months && state.months.length > 0) {
      addSectionHeading(`3. Monthly Consumption History (${state.months.length} Months)`);
      state.months.forEach((m) => {
        const estBill = api.calculateEstimatedCost(m.kwh, state.tariff.rate);
        addTextLine(`${m.month}: ${api.formatNumber(m.kwh, 1)} kWh | Est. Bill: ${api.formatCurrency(estBill)}`);
      });
    }

    // 4. Personalised Recommendations
    addSectionHeading("4. Energy Efficiency & Savings Recommendations");
    eff.tips.forEach((tip, i) => {
      addTextLine(`${i + 1}. ${tip}`, { maxChars: 86 });
    });

    // Footer note
    ensureSpace(22);
    y -= 6;
    ops.push(`BT /F1 8 Tf 0.45 0.50 0.58 rg 40 ${y} Td (${sanitizePdfText("Formula: Daily kWh = (Watts x Hours x Qty) / 1000 | Monthly = Daily x 30 | Bill = Monthly x Tariff")}) Tj ET`);
    pages.push(ops.join("\n"));

    // Assemble valid PDF 1.4 document
    const objects = [];
    const addObj = (body) => {
      objects.push(body);
      return objects.length;
    };

    const fontRegularId = addObj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
    const fontBoldId = addObj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");
    const pagesPlaceholderId = addObj("");
    const pageIds = [];

    pages.forEach((streamContent) => {
      const contentId = addObj(`<< /Length ${streamContent.length} >>\nstream\n${streamContent}\nendstream`);
      const pageId = addObj(
        `<< /Type /Page /Parent ${pagesPlaceholderId} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R >> >> /Contents ${contentId} 0 R >>`
      );
      pageIds.push(pageId);
    });

    objects[pagesPlaceholderId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;
    const catalogId = addObj(`<< /Type /Catalog /Pages ${pagesPlaceholderId} 0 R >>`);

    let pdf = "%PDF-1.4\n";
    const offsets = [0];
    objects.forEach((objBody, idx) => {
      offsets.push(pdf.length);
      pdf += `${idx + 1} 0 obj\n${objBody}\nendobj\n`;
    });

    const xrefOffset = pdf.length;
    pdf += `xref\n0 ${objects.length + 1}\n`;
    pdf += "0000000000 65535 f \n";
    for (let i = 1; i < offsets.length; i++) {
      pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
    }
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

    return new Blob([pdf], { type: "application/pdf" });
  }

  function downloadPdfReport() {
    const api = getApi();
    const blob = buildPdfBlob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `VoltPulse-Energy-Report-${toIsoDate(new Date())}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    api.showToast("VoltPulse PDF report downloaded.");
  }

  function openPdfModal() {
    renderPdfReportPreview();
    document.getElementById("pdfReportModal").hidden = false;
  }

  function closePdfModal() {
    document.getElementById("pdfReportModal").hidden = true;
  }

  // -------------------- Orchestrator & Event Binding --------------------
  function renderAllUpgrades() {
    const api = getApi();
    if (!api) return;
    const state = api.getState();
    const summary = api.computeSummary();

    renderEfficiencyCard(summary, state);
    renderSimulator(summary, state);
    renderCarbonTracker(summary, state);
    renderUsageCalendar(summary, state);
    renderAdvancedAnalytics(summary, state);
  }

  function bindUpgradeEvents() {
    const api = getApi();
    if (!api) return;

    // Live updates from core app
    window.addEventListener("wattmonitor:updated", renderAllUpgrades);

    // Redraw visible upgrade charts on section change
    window.addEventListener("wattmonitor:sectionchange", (e) => {
      const key = e.detail && e.detail.sectionKey;
      const state = api.getState();
      const summary = api.computeSummary();
      if (key === "simulator") {
        drawSimulatorChart(computeSimulation(summary, state));
      } else if (key === "carbon") {
        drawCarbonChart(summary);
      } else if (key === "analytics") {
        renderAdvancedAnalytics(summary, state);
      } else if (key === "calendar") {
        renderUsageCalendar(summary, state);
      }
    });

    // Resize redraw
    window.addEventListener("resize", () => {
      const state = api.getState();
      const summary = api.computeSummary();
      if (state.activeSection === "simulator") {
        drawSimulatorChart(computeSimulation(summary, state));
      } else if (state.activeSection === "carbon") {
        drawCarbonChart(summary);
      } else if (state.activeSection === "analytics") {
        drawAnalyticsConsumptionChart(summary);
        drawAnalyticsExpenseChart(summary);
        drawAnalyticsBudgetTrendChart(state);
      }
    });

    // Simulator slider input
    const simList = document.getElementById("simSlidersList");
    if (simList) {
      simList.addEventListener("input", (e) => {
        const range = e.target.closest("input[data-sim-id]");
        if (!range) return;
        simHoursMap.set(range.dataset.simId, parseFloat(range.value) || 0);
        renderSimulator(api.computeSummary(), api.getState());
      });
    }

    const simEcoBtn = document.getElementById("simPresetEcoBtn");
    if (simEcoBtn) {
      simEcoBtn.addEventListener("click", () => {
        const state = api.getState();
        state.appliances.forEach((a) => {
          simHoursMap.set(a.id, Number((Number(a.hours) * 0.8).toFixed(1)));
        });
        renderSimulator(api.computeSummary(), state);
        api.showToast("Applied Eco Mode (-20% runtime) simulation.");
      });
    }

    const simTopBtn = document.getElementById("simPresetTopBtn");
    if (simTopBtn) {
      simTopBtn.addEventListener("click", () => {
        const summary = api.computeSummary();
        if (!summary.topConsumer) return;
        const top = summary.topConsumer;
        const nextHrs = Math.max(0, Number((Number(top.hours) - 1).toFixed(1)));
        simHoursMap.set(top.id, nextHrs);
        renderSimulator(summary, api.getState());
        api.showToast(`Simulated -1 hr/day on ${top.name}.`);
      });
    }

    const simResetBtn = document.getElementById("simResetBtn");
    if (simResetBtn) {
      simResetBtn.addEventListener("click", () => {
        const state = api.getState();
        state.appliances.forEach((a) => simHoursMap.set(a.id, Number(a.hours)));
        renderSimulator(api.computeSummary(), state);
        api.showToast("Simulator sliders reset to saved hours.");
      });
    }

    // Carbon factor selector
    const carbonSel = document.getElementById("carbonRegionSelect");
    if (carbonSel) {
      carbonSel.addEventListener("change", (e) => {
        const val = parseFloat(e.target.value);
        if (Number.isFinite(val) && val > 0) {
          carbonFactor = val;
          saveCarbonFactor();
          renderCarbonTracker(api.computeSummary(), api.getState());
          api.showToast(`Grid emission factor set to ${val} kg CO₂/kWh.`);
        }
      });
    }

    // Calendar navigation & day selection
    const calGrid = document.getElementById("calendarGrid");
    if (calGrid) {
      calGrid.addEventListener("click", (e) => {
        const btn = e.target.closest("button[data-cal-date]");
        if (!btn) return;
        selectedDateIso = btn.dataset.calDate;
        renderUsageCalendar(api.computeSummary(), api.getState());
      });
    }

    document.getElementById("calPrevMonthBtn")?.addEventListener("click", () => {
      calendarViewDate = new Date(calendarViewDate.getFullYear(), calendarViewDate.getMonth() - 1, 1);
      renderUsageCalendar(api.computeSummary(), api.getState());
    });

    document.getElementById("calNextMonthBtn")?.addEventListener("click", () => {
      calendarViewDate = new Date(calendarViewDate.getFullYear(), calendarViewDate.getMonth() + 1, 1);
      renderUsageCalendar(api.computeSummary(), api.getState());
    });

    document.getElementById("calTodayBtn")?.addEventListener("click", () => {
      const now = new Date();
      calendarViewDate = new Date(now.getFullYear(), now.getMonth(), 1);
      selectedDateIso = toIsoDate(now);
      renderUsageCalendar(api.computeSummary(), api.getState());
    });

    document.getElementById("calDateInput")?.addEventListener("change", (e) => {
      if (!e.target.value) return;
      selectedDateIso = e.target.value;
      const d = parseIsoDate(selectedDateIso);
      calendarViewDate = new Date(d.getFullYear(), d.getMonth(), 1);
      renderUsageCalendar(api.computeSummary(), api.getState());
    });

    document.getElementById("calAlertLimitInput")?.addEventListener("change", (e) => {
      const val = parseFloat(e.target.value);
      if (Number.isFinite(val) && val > 0) {
        customDailyLimit = val;
        saveDailyLimit(val);
        renderUsageCalendar(api.computeSummary(), api.getState());
      }
    });

    document.getElementById("calendarLogForm")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const dateStr = document.getElementById("calDateInput").value;
      const kwh = parseFloat(document.getElementById("calKwhInput").value);
      const limitVal = parseFloat(document.getElementById("calAlertLimitInput").value);
      if (Number.isFinite(limitVal) && limitVal > 0) {
        customDailyLimit = limitVal;
        saveDailyLimit(limitVal);
      }
      if (!dateStr || Number.isNaN(kwh) || kwh < 0) {
        api.showToast("Enter a valid date and kWh reading.", "warn");
        return;
      }
      dailyLogs[dateStr] = Number(kwh.toFixed(2));
      selectedDateIso = dateStr;
      saveDailyLogs();
      renderUsageCalendar(api.computeSummary(), api.getState());
      api.showToast(`Saved ${api.formatNumber(kwh, 2)} kWh for ${dateStr}.`);
    });

    document.getElementById("calUseEstBtn")?.addEventListener("click", () => {
      const summary = api.computeSummary();
      const dateStr = document.getElementById("calDateInput").value || selectedDateIso;
      dailyLogs[dateStr] = Number(summary.totalDailyKwh.toFixed(2));
      selectedDateIso = dateStr;
      saveDailyLogs();
      renderUsageCalendar(summary, api.getState());
      api.showToast(`Logged current estimate (${api.formatNumber(summary.totalDailyKwh)} kWh) for ${dateStr}.`);
    });

    document.getElementById("calDeleteDayBtn")?.addEventListener("click", () => {
      const dateStr = document.getElementById("calDateInput").value || selectedDateIso;
      if (Object.prototype.hasOwnProperty.call(dailyLogs, dateStr)) {
        delete dailyLogs[dateStr];
        saveDailyLogs();
        renderUsageCalendar(api.computeSummary(), api.getState());
        api.showToast(`Cleared reading for ${dateStr}.`, "warn");
      } else {
        api.showToast("No logged reading on this date.", "warn");
      }
    });

    // Analytics period toggle
    document.getElementById("anPeriodDaily")?.addEventListener("click", () => {
      analyticsPeriod = "daily";
      document.getElementById("anPeriodDaily").classList.add("active");
      document.getElementById("anPeriodMonthly").classList.remove("active");
      drawAnalyticsConsumptionChart(api.computeSummary());
    });

    document.getElementById("anPeriodMonthly")?.addEventListener("click", () => {
      analyticsPeriod = "monthly";
      document.getElementById("anPeriodMonthly").classList.add("active");
      document.getElementById("anPeriodDaily").classList.remove("active");
      drawAnalyticsConsumptionChart(api.computeSummary());
    });

    // PDF Report Modal triggers
    document.getElementById("openPdfReportBtn")?.addEventListener("click", openPdfModal);
    document.getElementById("dashExportPdfBtn")?.addEventListener("click", openPdfModal);
    document.getElementById("anOpenPdfBtn")?.addEventListener("click", openPdfModal);
    document.getElementById("closePdfModalBtn")?.addEventListener("click", closePdfModal);
    document.getElementById("cancelPdfModalBtn")?.addEventListener("click", closePdfModal);
    document.getElementById("downloadPdfBtn")?.addEventListener("click", downloadPdfReport);
    document.getElementById("printReportBtn")?.addEventListener("click", () => window.print());
    document.getElementById("pdfReportModal")?.addEventListener("click", (e) => {
      if (e.target.id === "pdfReportModal") closePdfModal();
    });
    document.addEventListener("keydown", (e) => {
      const modal = document.getElementById("pdfReportModal");
      if (e.key === "Escape" && modal && !modal.hidden) {
        closePdfModal();
      }
    });
  }

  function initUpgrades() {
    if (!getApi()) return;
    loadUpgradeStorage();
    bindUpgradeEvents();
    attachUpgradeTooltips();
    renderAllUpgrades();
  }

  document.addEventListener("DOMContentLoaded", initUpgrades);
})();
