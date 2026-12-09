/* ==========================================================================
   WattWise AI — BieberWatt AI Assistant (Rule-Based Demo)
   Uses real appliance & tariff data from window.WattMonitorApp.
   No external AI APIs, no API keys, and no fabricated statistics.
   ========================================================================== */

(() => {
  "use strict";

  // -------------------- Helpers --------------------
  function getApi() {
    return window.WattMonitorApp;
  }

  function getCurrentTimeLabel() {
    return new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }

  // -------------------- 1. Electricity Analysis Panel --------------------
  function renderAnalysisPanel(summary, tariff) {
    const api = getApi();
    const topNameEl = document.getElementById("aiTopConsumerName");
    const topMetaEl = document.getElementById("aiTopConsumerMeta");
    const dailyEl = document.getElementById("aiDailyKwh");
    const countMetaEl = document.getElementById("aiApplianceCountMeta");
    const monthlyEl = document.getElementById("aiMonthlyKwh");
    const costEl = document.getElementById("aiMonthlyCost");
    const tariffMetaEl = document.getElementById("aiTariffMeta");

    dailyEl.textContent = `${api.formatNumber(summary.totalDailyKwh)} kWh`;
    countMetaEl.textContent = `${summary.enriched.length} saved appliance${summary.enriched.length === 1 ? "" : "s"}`;
    monthlyEl.textContent = `${api.formatNumber(summary.totalMonthlyKwh)} kWh`;
    costEl.textContent = api.formatCurrency(summary.totalMonthlyCost);
    tariffMetaEl.textContent = `At ${api.formatCurrency(tariff.rate)} / kWh (${tariff.currency})`;

    if (summary.topConsumer && summary.totalMonthlyKwh > 0) {
      const sharePct = (summary.topConsumer.monthlyKwh / summary.totalMonthlyKwh) * 100;
      topNameEl.textContent = summary.topConsumer.name;
      topMetaEl.textContent = `${api.formatNumber(summary.topConsumer.monthlyKwh)} kWh/mo (${api.formatNumber(sharePct, 1)}% share · ${api.formatCurrency(summary.topConsumer.monthlyCost)})`;
    } else {
      topNameEl.textContent = "No Appliances";
      topMetaEl.textContent = "Add appliances to analyse usage";
    }
  }

  // -------------------- 2. Rule-Based Smart Recommendations --------------------
  function generateRecommendations(summary, tariff) {
    const api = getApi();
    const recs = [];

    if (summary.sorted.length === 0 || summary.totalMonthlyKwh <= 0) {
      recs.push({
        type: "info",
        badge: "Getting Started",
        title: "No saved appliances found",
        body: "Add your appliances in the Appliances section so BieberWatt AI can identify top consumers and calculate personalised energy savings."
      });
      return recs;
    }

    const totalMonthly = summary.totalMonthlyKwh;

    // Rule A: Identify appliances with unusually high usage
    summary.sorted.forEach((item) => {
      const sharePct = (item.monthlyKwh / totalMonthly) * 100;
      const isDominant = summary.sorted.length > 1 && sharePct >= 35;
      const isHeavyDaily = item.dailyKwh >= 4 || (item.watts >= 1000 && item.hours >= 4);

      if (isDominant || isHeavyDaily) {
        const reduceHours = item.hours >= 1 ? 1 : Number((item.hours * 0.25).toFixed(2));
        const savedDaily = api.calculateDailyKWh(item.watts, reduceHours, item.qty);
        const savedMonthly = api.calculateMonthlyKWh(savedDaily);
        const savedCost = api.calculateEstimatedCost(savedMonthly, tariff.rate);

        recs.push({
          type: "alert",
          badge: "High Usage Alert",
          title: `${item.name} accounts for ${api.formatNumber(sharePct, 1)}% of total usage`,
          body: `Running ${item.watts}W × ${item.hours} hrs/day (Qty: ${item.qty}) uses ${api.formatNumber(item.monthlyKwh)} kWh/month (${api.formatCurrency(item.monthlyCost)}). Reducing runtime by ${reduceHours} hr/day saves ${api.formatNumber(savedMonthly)} kWh/month (${api.formatCurrency(savedCost)}).`
        });
      }
    });

    // Rule B: Detect continuous / long-runtime appliances (>= 8 hrs/day)
    const longRuntimeApps = summary.sorted.filter((item) => item.hours >= 8);
    if (longRuntimeApps.length > 0) {
      const target = longRuntimeApps[0];
      recs.push({
        type: "saving",
        badge: "Runtime Optimization",
        title: `Long daily operation on ${target.name} (${target.hours} hrs/day)`,
        body: `Appliances running 8+ hours daily steadily add up (${api.formatNumber(target.monthlyKwh)} kWh/month). Use a timer, sleep/eco mode, or keep vents/coils clean to cut wasted standby draw.`
      });
    }

    // Rule C: Multi-unit optimization (Qty >= 2)
    const multiUnitApps = summary.sorted.filter((item) => item.qty >= 2 && item.monthlyKwh >= 5);
    if (multiUnitApps.length > 0) {
      const multi = multiUnitApps[0];
      const cutHrs = Math.min(2, multi.hours);
      const savedDaily = api.calculateDailyKWh(multi.watts, cutHrs, 1);
      const savedMonthly = api.calculateMonthlyKWh(savedDaily);
      const savedCost = api.calculateEstimatedCost(savedMonthly, tariff.rate);

      recs.push({
        type: "saving",
        badge: "Multi-Unit Tip",
        title: `Turn off 1 unused ${multi.name} when rooms are empty`,
        body: `You have ${multi.qty} units (${multi.watts}W each). Switching off just 1 unit for ${cutHrs} hr${cutHrs === 1 ? "" : "s"}/day saves ${api.formatNumber(savedMonthly)} kWh/month (${api.formatCurrency(savedCost)}).`
      });
    }

    // Rule D: High-wattage heating/surge devices running shorter hours
    const highWattBurst = summary.sorted.filter((item) => item.watts >= 800 && item.hours < 4);
    if (highWattBurst.length > 0) {
      const burst = highWattBurst[0];
      const oneHourKwh = api.calculateDailyKWh(burst.watts, 1, burst.qty);
      recs.push({
        type: "info",
        badge: "High-Wattage Load",
        title: `${burst.name} draws ${api.formatNumber(oneHourKwh)} kWh per hour`,
        body: `At ${burst.watts}W, every extra hour adds ${api.formatNumber(api.calculateMonthlyKWh(oneHourKwh))} kWh/month. Batch usage or switch it off immediately after use.`
      });
    }

    // Fallback when usage is well balanced with no heavy alerts
    if (recs.length === 0) {
      const top = summary.topConsumer;
      const stepHrs = top.hours >= 1 ? 1 : Number((top.hours * 0.5).toFixed(2));
      const savedMonthly = api.calculateMonthlyKWh(api.calculateDailyKWh(top.watts, stepHrs, top.qty));
      const savedCost = api.calculateEstimatedCost(savedMonthly, tariff.rate);

      recs.push({
        type: "saving",
        badge: "Balanced Usage",
        title: "No unusually high-usage spikes detected",
        body: `Your highest load is ${top.name} at ${api.formatNumber(top.monthlyKwh)} kWh/month. Trimming ${stepHrs} hr/day from it can still save ${api.formatNumber(savedMonthly)} kWh/month (${api.formatCurrency(savedCost)}).`
      });
    }

    return recs;
  }

  function renderRecommendations(summary, tariff) {
    const api = getApi();
    const listEl = document.getElementById("aiRecommendationsList");
    const badgeEl = document.getElementById("aiAlertCountBadge");
    const recs = generateRecommendations(summary, tariff);

    badgeEl.textContent = `${recs.length} Insight${recs.length === 1 ? "" : "s"}`;

    listEl.innerHTML = recs
      .map(
        (rec) => `
        <article class="ai-rec-item ${rec.type}">
          <div class="ai-rec-body">
            <span class="ai-rec-badge">${api.escapeHtml(rec.badge)}</span>
            <h4>${api.escapeHtml(rec.title)}</h4>
            <p>${api.escapeHtml(rec.body)}</p>
          </div>
        </article>
      `
      )
      .join("");
  }

  // -------------------- 3. Rule-Based Intent Detection & Chatbot --------------------
  const KNOWLEDGE_BASE = {
    kwh: () => `
      <p><strong>1 kWh (Kilowatt-hour)</strong>—often called <strong>1 unit of electricity</strong> on power bills—means using <strong>1,000 watts (1 kW)</strong> of power continuously for <strong>1 hour</strong>.</p>
      <p><strong>Household Example:</strong> Running a <strong>1000W</strong> electric iron or water heater for <strong>1 hour</strong> consumes <strong>1 kWh (1 unit)</strong>; running it for <strong>2 hours</strong> consumes <strong>2 kWh</strong> (<code>(1000 × 2) / 1000 = 2 kWh</code>).</p>
    `,
    voltage: () => `
      <p><strong>Voltage (Volts / V)</strong> is the electrical pressure (potential difference) that pushes electric current through wires and appliances—much like water pressure pushing water through a pipe.</p>
      <p><strong>Household Example:</strong> Standard home wall sockets supply about <strong>220V–240V</strong> in India (or <strong>120V</strong> in the US) to power fans, TVs, and chargers.</p>
    `,
    current: () => `
      <p><strong>Electric Current (Amperes / Amps / A)</strong> is the flow rate of electric charge moving through a wire or appliance.</p>
      <p><strong>Household Example:</strong> Using <code>Current = Watts / Voltage</code>, a <strong>1100W</strong> microwave plugged into a <strong>220V</strong> socket draws <strong>5 Amps</strong> of current.</p>
    `,
    power_watts: () => `
      <p><strong>Electrical Power (Watts / W)</strong> measures how fast an appliance uses electricity at any instant (<code>1 kW = 1000 W</code> and <code>Power = Voltage × Current</code>). Over time, power used becomes energy measured in <strong>kWh</strong>.</p>
      <p><strong>Household Example:</strong> A <strong>1500W</strong> AC draws 15 times more power per second than a <strong>100W</strong> TV. Running a <strong>1000W</strong> heater for <strong>2 hours</strong> uses <strong>2 kWh</strong> of energy.</p>
    `,
    meter: () => `
      <p>An <strong>electricity meter</strong> measures the voltage and current entering your home in real time and multiplies them over time to count total energy used in <strong>kWh (units)</strong>.</p>
      <p><strong>Household Example:</strong> If you run a <strong>1000W</strong> geyser for <strong>2 hours</strong> and a <strong>500W</strong> appliance for <strong>2 hours</strong>, your meter advances by <code>2 + 1 = 3.0 kWh</code> (3 units).</p>
    `,
    tariff: () => `
      <p>An <strong>electricity tariff</strong> is the rate your electricity board charges per <strong>1 kWh (unit)</strong> of energy consumed.</p>
      <p><strong>Household Example:</strong> If your tariff is <strong>7.50 per kWh</strong> and your fridge uses <strong>2 kWh</strong> in a day, it costs <code>2 × 7.50 = 15.00</code>.</p>
    `,
    electricity: () => `
      <p><strong>Electricity</strong> is energy created by the flow of electric charge through conductors, which powers lighting, cooling, heating, and electronics.</p>
      <p><strong>Household Example:</strong> Switching on a <strong>100W</strong> ceiling fan or bulb for <strong>10 hours</strong> uses <code>(100 × 10) / 1000 = 1 kWh</code> of electrical energy.</p>
    `
  };

  function asksAboutPersonalData(q) {
    return /\b(my|our|i|we|saved|list|hostel|room|dashboard|estimate|estimated)\b/.test(q) ||
      /\bcurrent\s+(bill|usage|consumption|appliance|appliances|tariff|load|estimate)\b/.test(q);
  }

  function isApplianceRankingQuestion(q) {
    return /\b(most|highest|highest-consuming|top|biggest|maximum|max|largest)\b/.test(q) &&
      (/\b(appliance|appliances|device|devices|consumer|consuming|electricity|power|energy|load)\b/.test(q) ||
        q.includes("consumes the most") ||
        q.includes("uses the most"));
  }

  function matchGeneralKnowledge(q) {
    // Do not confuse appliance-ranking or personal-bill questions with general definitions
    if (isApplianceRankingQuestion(q)) return null;

    const asksConcept =
      /\b(what is|what are|what does|explain|define|meaning of|tell me about|how does|how do|difference between)\b/.test(q);

    // 1. kWh / One unit of electricity
    if (
      /\b(1\s*kwh|one\s*kwh|kilowatt[\s-]*hour|1\s*unit|one\s*unit|unit of electricity)\b/.test(q) ||
      (asksConcept && /\bkwh\b/.test(q) && !/\b(my|our|monthly|daily)\b/.test(q))
    ) {
      return KNOWLEDGE_BASE.kwh;
    }

    // 2. Electricity meter
    if (/\b(electricity meter|electric meter|smart meter|energy meter|power meter)\b/.test(q) || (q.includes("meter") && q.includes("work"))) {
      return KNOWLEDGE_BASE.meter;
    }

    // 3. Voltage
    if (/\b(voltage|volts?)\b/.test(q)) {
      return KNOWLEDGE_BASE.voltage;
    }

    // 4. Current / Amperes
    if (/\b(electric current|amperes?|amperage|amps)\b/.test(q) || (asksConcept && /\bcurrent\b/.test(q) && !/\b(bill|usage|consumption|month|tariff)\b/.test(q))) {
      return KNOWLEDGE_BASE.current;
    }

    // 5. Power / Watts
    if (
      /\b(kw vs kwh|difference between kw and kwh|wattage)\b/.test(q) ||
      (asksConcept && /\b(power|electrical power|watt|watts)\b/.test(q) && !/\b(my|device|appliance|maximum|most|highest)\b/.test(q))
    ) {
      return KNOWLEDGE_BASE.power_watts;
    }

    // 6. Tariff definition
    if (asksConcept && /\btariff\b/.test(q) && !/\b(my|our|current|saved)\b/.test(q)) {
      return KNOWLEDGE_BASE.tariff;
    }

    // 7. Electricity concept
    if (asksConcept && /\belectricity\b/.test(q) && !/\b(my|our|bill|consumption|usage|save|reduce|cost|appliance|device|calculate|calculated)\b/.test(q)) {
      return KNOWLEDGE_BASE.electricity;
    }

    return null;
  }

  function findMatchedAppliance(q, summary) {
    return summary.sorted.find((item) => {
      const lowerName = item.name.toLowerCase();
      if (q.includes(lowerName)) return true;
      const words = lowerName.split(/\s+/).filter((w) => w.length >= 3);
      return words.some((word) => new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(q));
    }) || null;
  }

  function parseInlineCalculation(q) {
    const wattMatch = q.match(/(\d+(?:\.\d+)?)\s*(?:w|watt|watts)\b/i);
    const hourMatch = q.match(/(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)\b/i);
    const qtyMatch = q.match(/(?:qty|quantity|units?|x)\s*[:=]?\s*(\d+)/i);
    if (wattMatch && hourMatch) {
      return {
        watts: parseFloat(wattMatch[1]),
        hours: parseFloat(hourMatch[1]),
        qty: qtyMatch ? parseInt(qtyMatch[1], 10) : 1
      };
    }
    return null;
  }

  function detectIntent(q, summary) {
    const isPersonal = asksAboutPersonalData(q);
    const matchedAppliance = findMatchedAppliance(q, summary);

    // 1. Greetings
    if (/^(hi|hello|hey|good morning|good afternoon|good evening)\b/.test(q) || q.includes("who are you") || q.includes("what can you do")) {
      return { category: "greeting" };
    }

    // 2. General electricity knowledge (prioritised before fallback & bill summaries)
    const generalReplyFn = matchGeneralKnowledge(q);
    if (generalReplyFn) {
      return { category: "general_knowledge", replyFn: generalReplyFn };
    }

    // 3. Electricity calculations (formulas or inline numbers like "1000W for 2 hours")
    const inlineCalc = parseInlineCalculation(q);
    if (
      inlineCalc ||
      q.includes("formula") ||
      q.includes("calculate") ||
      q.includes("calculation") ||
      q.includes("computed") ||
      (q.includes("how") && q.includes("kwh") && !isPersonal)
    ) {
      return { category: "calculation", inlineCalc };
    }

    // 4. Monthly comparisons (checked before "highest" appliance so "highest month" routes here)
    if (
      q.includes("compare") ||
      q.includes("comparison") ||
      q.includes("history") ||
      q.includes("trend") ||
      q.includes("previous month") ||
      q.includes("last month") ||
      /\bmonths\b/.test(q) ||
      (q.includes("month") && (q.includes("highest") || q.includes("lowest") || q.includes("peak") || q.includes("average")))
    ) {
      return { category: "monthly_comparison" };
    }

    // 5. Energy-saving recommendations
    if (
      q.includes("reduce") ||
      q.includes("lower") ||
      q.includes("cut") ||
      q.includes("tip") ||
      q.includes("advice") ||
      q.includes("recommend") ||
      q.includes("suggest") ||
      q.includes("save") ||
      q.includes("high usage")
    ) {
      return { category: "recommendations" };
    }

    // 6. Appliance analysis (top consumer, maximum power device, specific saved appliance, or appliance list)
    if (
      isApplianceRankingQuestion(q) ||
      q.includes("appliance") ||
      q.includes("device") ||
      matchedAppliance
    ) {
      return { category: "appliance_analysis", appliance: matchedAppliance };
    }

    // 7. Monthly bill / personal consumption analysis (only when asking about user's usage/bill/expenses)
    if (
      (isPersonal &&
        (/\b(consumption|usage|bill|cost|expense|expenses|monthly|daily|kwh|tariff|summary|total)\b/.test(q) ||
          (/\b(electricity|power|energy)\b/.test(q) && /\buse\b/.test(q)))) ||
      /\b(monthly consumption|daily consumption|monthly bill|electricity bill|my bill|electricity expense|monthly expense|total consumption)\b/.test(q)
    ) {
      return { category: "bill_analysis" };
    }

    // 8. Unknown / out-of-scope question
    return { category: "unknown" };
  }

  function answerCalculation(inlineCalc, tariff) {
    const api = getApi();
    if (inlineCalc) {
      const { watts, hours, qty } = inlineCalc;
      const daily = api.calculateDailyKWh(watts, hours, qty);
      const monthly = api.calculateMonthlyKWh(daily);
      const cost = api.calculateEstimatedCost(monthly, tariff.rate);
      return `
        <p>Calculation for <strong>${watts}W</strong> × <strong>${hours} hr${hours === 1 ? "" : "s"}/day</strong> (Qty: <strong>${qty}</strong>):</p>
        <ul>
          <li>Daily Energy = <code>(${watts} × ${hours} × ${qty}) / 1000</code> = <strong>${api.formatNumber(daily)} kWh/day</strong></li>
          <li>Monthly Energy (× 30 days) = <strong>${api.formatNumber(monthly)} kWh/month</strong></li>
          <li>Estimated Monthly Cost (at ${api.formatCurrency(tariff.rate)}/kWh) = <strong>${api.formatCurrency(cost)}</strong></li>
        </ul>
      `;
    }

    const demoDaily = api.calculateDailyKWh(1000, 2, 1);
    const demoMonthly = api.calculateMonthlyKWh(demoDaily);
    const demoCost = api.calculateEstimatedCost(demoMonthly, tariff.rate);
    return `
      <p>Here is how electricity consumption and cost are calculated in this monitor:</p>
      <ul>
        <li><strong>Daily Energy (kWh)</strong> = <code>(Watts × Hours × Quantity) / 1000</code></li>
        <li><strong>Monthly Consumption (kWh)</strong> = <code>Daily Energy × 30</code></li>
        <li><strong>Estimated Cost</strong> = <code>Monthly Consumption × Tariff Rate</code></li>
      </ul>
      <p><strong>Example:</strong> A <strong>1000W</strong> appliance used for <strong>2 hours/day</strong> (Qty 1) uses <strong>${api.formatNumber(demoDaily)} kWh/day</strong>, which is <strong>${api.formatNumber(demoMonthly)} kWh/month</strong> (<strong>${api.formatCurrency(demoCost)}</strong> at your current tariff).</p>
    `;
  }

  function answerApplianceAnalysis(q, summary, tariff, matchedAppliance) {
    const api = getApi();
    if (summary.sorted.length === 0) {
      return `
        <p>You currently have <strong>0 saved appliances</strong> in the monitor.</p>
        <p>Please add at least one appliance in the <strong>Appliances</strong> section so I can analyse your appliances.</p>
      `;
    }

    const top = summary.topConsumer;
    const topShare = summary.totalMonthlyKwh > 0 ? (top.monthlyKwh / summary.totalMonthlyKwh) * 100 : 0;

    if (matchedAppliance && !isApplianceRankingQuestion(q)) {
      const share = (matchedAppliance.monthlyKwh / summary.totalMonthlyKwh) * 100;
      const cutHr = matchedAppliance.hours >= 1 ? 1 : Number((matchedAppliance.hours * 0.25).toFixed(2));
      const saveMonthly = api.calculateMonthlyKWh(
        api.calculateDailyKWh(matchedAppliance.watts, cutHr, matchedAppliance.qty)
      );
      const saveCost = api.calculateEstimatedCost(saveMonthly, tariff.rate);

      return `
        <p>Live appliance analysis for <strong>${api.escapeHtml(matchedAppliance.name)}</strong>:</p>
        <ul>
          <li>Rating &amp; Usage: <strong>${matchedAppliance.watts} W</strong> × <strong>${matchedAppliance.hours} hrs/day</strong> × Qty <strong>${matchedAppliance.qty}</strong></li>
          <li>Daily Consumption: <strong>${api.formatNumber(matchedAppliance.dailyKwh)} kWh/day</strong></li>
          <li>Monthly Consumption: <strong>${api.formatNumber(matchedAppliance.monthlyKwh)} kWh/month</strong> (${api.formatNumber(share, 1)}% of total)</li>
          <li>Estimated Monthly Cost: <strong>${api.formatCurrency(matchedAppliance.monthlyCost)}</strong></li>
        </ul>
        <p>Tip: Reducing usage by <strong>${cutHr} hr/day</strong> saves <strong>${api.formatNumber(saveMonthly)} kWh/month</strong> (<strong>${api.formatCurrency(saveCost)}</strong>).</p>
      `;
    }

    const runnerUp = summary.sorted[1];
    let html = `
      <p>Your highest electricity consumer is <strong>${api.escapeHtml(top.name)}</strong>:</p>
      <ul>
        <li>Daily Usage: <strong>${api.formatNumber(top.dailyKwh)} kWh/day</strong> (${top.watts}W × ${top.hours} hrs × Qty ${top.qty})</li>
        <li>Monthly Usage: <strong>${api.formatNumber(top.monthlyKwh)} kWh/month</strong> (<strong>${api.formatNumber(topShare, 1)}%</strong> of your total load)</li>
        <li>Estimated Monthly Cost: <strong>${api.formatCurrency(top.monthlyCost)}</strong></li>
      </ul>
    `;
    if (runnerUp) {
      const secondShare = (runnerUp.monthlyKwh / summary.totalMonthlyKwh) * 100;
      html += `<p>Next highest: <strong>${api.escapeHtml(runnerUp.name)}</strong> at ${api.formatNumber(runnerUp.monthlyKwh)} kWh/month (${api.formatNumber(secondShare, 1)}%).</p>`;
    }
    return html;
  }

  function answerBillAnalysis(summary, tariff) {
    const api = getApi();
    if (summary.sorted.length === 0) {
      return `
        <p>You currently have <strong>0 saved appliances</strong>, so your estimated consumption and bill are <strong>0.00 kWh</strong> (<strong>${api.formatCurrency(0)}</strong>).</p>
        <p>Add your appliances in the <strong>Appliances</strong> section to calculate your monthly bill.</p>
      `;
    }

    const top = summary.topConsumer;
    const topShare = summary.totalMonthlyKwh > 0 ? (top.monthlyKwh / summary.totalMonthlyKwh) * 100 : 0;
    return `
      <p>Here is your live monthly bill and consumption analysis across <strong>${summary.sorted.length} saved appliances</strong>:</p>
      <ul>
        <li>Total Daily Consumption: <strong>${api.formatNumber(summary.totalDailyKwh)} kWh/day</strong></li>
        <li>Estimated Monthly Consumption (× 30 days): <strong>${api.formatNumber(summary.totalMonthlyKwh)} kWh/month</strong></li>
        <li>Estimated Monthly Expense (at ${api.formatCurrency(tariff.rate)}/kWh): <strong>${api.formatCurrency(summary.totalMonthlyCost)}</strong></li>
        <li>Top Contributor: <strong>${api.escapeHtml(top.name)}</strong> (${api.formatNumber(topShare, 1)}%)</li>
      </ul>
    `;
  }

  function answerRecommendations(q, summary, tariff) {
    const api = getApi();
    if (summary.sorted.length === 0) {
      return `
        <p>You currently have <strong>0 saved appliances</strong>.</p>
        <p>Add appliances first so I can calculate personalised energy-saving recommendations from your actual devices.</p>
      `;
    }

    if (q.includes("reduce") || q.includes("lower") || q.includes("cut") || q.includes("save money")) {
      const topTwo = summary.sorted.slice(0, 2);
      let totalPossibleKwh = 0;
      const actionBullets = topTwo
        .map((item) => {
          const cutHr = item.hours >= 1 ? 1 : Number((item.hours * 0.25).toFixed(2));
          const savedMo = api.calculateMonthlyKWh(api.calculateDailyKWh(item.watts, cutHr, item.qty));
          const savedMoney = api.calculateEstimatedCost(savedMo, tariff.rate);
          totalPossibleKwh += savedMo;
          return `<li>Trim <strong>${api.escapeHtml(item.name)}</strong> by <strong>${cutHr} hr/day</strong> → saves <strong>${api.formatNumber(savedMo)} kWh</strong> (<strong>${api.formatCurrency(savedMoney)}/mo</strong>)</li>`;
        })
        .join("");

      const totalSavedMoney = api.calculateEstimatedCost(totalPossibleKwh, tariff.rate);
      return `
        <p>Based on your ${summary.sorted.length} saved appliances, targeting your top consumers gives the fastest bill reduction:</p>
        <ul>${actionBullets}</ul>
        <p>Combined, these changes can cut your monthly bill from <strong>${api.formatCurrency(summary.totalMonthlyCost)}</strong> by about <strong>${api.formatCurrency(totalSavedMoney)}/month</strong>.</p>
      `;
    }

    const recs = generateRecommendations(summary, tariff);
    const itemsHtml = recs
      .slice(0, 3)
      .map((r) => `<li><strong>${api.escapeHtml(r.title)}:</strong> ${api.escapeHtml(r.body)}</li>`)
      .join("");
    return `
      <p>Personalised energy-saving recommendations based on your saved appliances:</p>
      <ul>${itemsHtml}</ul>
    `;
  }

  function answerMonthlyComparison(state, summary, tariff) {
    const api = getApi();
    if (state.months.length === 0) {
      return `<p>No monthly history entries are currently recorded in the <strong>Compare Months</strong> tab.</p>`;
    }

    const sortedMonths = [...state.months].sort((a, b) => b.kwh - a.kwh);
    const peak = sortedMonths[0];
    const low = sortedMonths[sortedMonths.length - 1];
    const avg = state.months.reduce((s, m) => s + Number(m.kwh), 0) / state.months.length;
    return `
      <p>Across your <strong>${state.months.length} recorded months</strong>:</p>
      <ul>
        <li>Highest Month: <strong>${api.escapeHtml(peak.month)}</strong> (${api.formatNumber(peak.kwh, 1)} kWh · ${api.formatCurrency(api.calculateEstimatedCost(peak.kwh, tariff.rate))})</li>
        <li>Lowest Month: <strong>${api.escapeHtml(low.month)}</strong> (${api.formatNumber(low.kwh, 1)} kWh · ${api.formatCurrency(api.calculateEstimatedCost(low.kwh, tariff.rate))})</li>
        <li>Monthly Average: <strong>${api.formatNumber(avg, 1)} kWh</strong> (current appliance estimate: <strong>${api.formatNumber(summary.totalMonthlyKwh, 1)} kWh</strong>)</li>
      </ul>
    `;
  }

  function answerUnknown() {
    return `
      <p>I'm not sure how to answer that yet—I'm a <strong>rule-based assistant</strong> (not connected to a real AI API), so I specialize in electricity and your saved monitor data.</p>
      <p>Here is what I can help you with:</p>
      <ul>
        <li><strong>General Electricity Knowledge:</strong> <em>"What is 1 kWh?"</em>, <em>"What is voltage?"</em>, <em>"How does an electricity meter work?"</em></li>
        <li><strong>Electricity Calculations:</strong> <em>"How is kWh calculated?"</em> or <em>"Calculate 1000W for 2 hours"</em></li>
        <li><strong>Appliance Analysis:</strong> <em>"Which appliance consumes the most electricity?"</em> or ask about a saved device</li>
        <li><strong>Monthly Bill Analysis:</strong> <em>"What is my monthly consumption?"</em> or <em>"What is my estimated bill?"</em></li>
        <li><strong>Energy-Saving Recommendations:</strong> <em>"How can I reduce my electricity bill?"</em> or <em>"Give me energy-saving tips."</em></li>
        <li><strong>Monthly Comparisons:</strong> <em>"Compare my monthly usage"</em> or <em>"Which month had the highest usage?"</em></li>
      </ul>
    `;
  }

  function buildBotReply(rawQuestion) {
    const api = getApi();
    const state = api.getState();
    const summary = api.computeSummary();
    const tariff = state.tariff;
    const q = rawQuestion.trim().toLowerCase();

    const intent = detectIntent(q, summary);

    switch (intent.category) {
      case "greeting":
        return `
          <p>Hello! I'm <strong>BieberWatt AI</strong>, a rule-based energy assistant for your GLA University Electricity Monitor.</p>
          <p>You can ask me about general electricity concepts (like <em>"What is 1 kWh?"</em>), energy formulas, your appliances, monthly bill estimates, saving tips, or monthly comparisons.</p>
        `;
      case "general_knowledge":
        return intent.replyFn();
      case "calculation":
        return answerCalculation(intent.inlineCalc, tariff);
      case "appliance_analysis":
        return answerApplianceAnalysis(q, summary, tariff, intent.appliance);
      case "bill_analysis":
        return answerBillAnalysis(summary, tariff);
      case "recommendations":
        return answerRecommendations(q, summary, tariff);
      case "monthly_comparison":
        return answerMonthlyComparison(state, summary, tariff);
      default:
        return answerUnknown();
    }
  }

  function appendChatMessage(sender, htmlContent) {
    const feed = document.getElementById("aiChatMessages");
    const msg = document.createElement("div");
    msg.className = `ai-msg ${sender}`;

    const label = sender === "user" ? "You" : "BieberWatt AI";
    msg.innerHTML = `
      <div class="ai-msg-bubble">${htmlContent}</div>
      <span class="ai-msg-meta">${label} · ${getCurrentTimeLabel()}</span>
    `;

    feed.appendChild(msg);
    feed.scrollTop = feed.scrollHeight;
  }

  function addWelcomeMessage() {
    const api = getApi();
    const summary = api.computeSummary();
    const feed = document.getElementById("aiChatMessages");
    feed.innerHTML = "";

    if (summary.sorted.length === 0) {
      appendChatMessage(
        "bot",
        `<p>Welcome to <strong>BieberWatt AI</strong> (Rule-Based Demo). Add appliances in the <strong>Appliances</strong> section, then ask me about your electricity usage and savings!</p>`
      );
      return;
    }

    appendChatMessage(
      "bot",
      `
        <p>Hi! I'm <strong>BieberWatt AI</strong> (rule-based demo using your live saved data).</p>
        <p>I analysed your <strong>${summary.sorted.length} appliances</strong>: you use <strong>${api.formatNumber(summary.totalMonthlyKwh)} kWh/month</strong> (est. <strong>${api.formatCurrency(summary.totalMonthlyCost)}</strong>), with <strong>${api.escapeHtml(summary.topConsumer.name)}</strong> consuming the most. Ask me anything below!</p>
      `
    );
  }

  function handleQuestion(questionText) {
    const api = getApi();
    const cleanText = questionText.trim();
    if (!cleanText) return;

    appendChatMessage("user", `<p>${api.escapeHtml(cleanText)}</p>`);
    const replyHtml = buildBotReply(cleanText);
    appendChatMessage("bot", replyHtml);
  }

  // -------------------- Sync & Event Binding --------------------
  function refreshAssistantUI() {
    const api = getApi();
    if (!api) return;
    const summary = api.computeSummary();
    const state = api.getState();

    renderAnalysisPanel(summary, state.tariff);
    renderRecommendations(summary, state.tariff);
  }

  function initAssistant() {
    const api = getApi();
    if (!api) return;

    refreshAssistantUI();
    addWelcomeMessage();

    // Update live analysis & recommendations whenever appliances or tariff change
    window.addEventListener("wattmonitor:updated", () => {
      refreshAssistantUI();
    });

    // Suggested question chips
    document.querySelectorAll(".ai-prompt-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        handleQuestion(chip.dataset.prompt || chip.textContent);
      });
    });

    // Chat form submit
    document.getElementById("aiChatForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const input = document.getElementById("aiChatInput");
      const question = input.value;
      if (!question.trim()) return;
      input.value = "";
      handleQuestion(question);
    });

    // Refresh analysis button
    document.getElementById("aiRefreshBtn").addEventListener("click", () => {
      refreshAssistantUI();
      api.showToast("BieberWatt AI analysis refreshed from saved data.");
    });

    // Clear chat button
    document.getElementById("aiClearChatBtn").addEventListener("click", () => {
      addWelcomeMessage();
      api.showToast("BieberWatt AI chat cleared.");
    });
  }

  document.addEventListener("DOMContentLoaded", initAssistant);
})();
