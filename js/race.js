/*
 * Race and ethnicity view: of the degrees earned by each group, the share earned by women.
 *
 *   1. A trend chart, one panel per degree level, one line per group (data/race.csv). NCES reports
 *      six scattered years before 2009-10 and every year after; dashed segments cross the gaps.
 *   2. Small-multiple radars, one per group, one spoke per major, for a chosen level and year
 *      (data/race-fields.csv). The gray outline in each is all students, for comparison.
 */
(function () {
  "use strict";

  const trendEl = document.getElementById("race-trend");
  const radarsEl = document.getElementById("race-radars");
  if (!trendEl || !radarsEl || !window.d3) return;
  const levelEl = document.getElementById("race-level");
  const yearEl = document.getElementById("race-year");
  const radarSubtitle = document.getElementById("race-radar-subtitle");
  const tableView = document.getElementById("race-table-view");
  const tableEl = document.getElementById("race-table");

  // The guidance's default categorical palette, in its validated order; All students in ink.
  const GROUPS = [
    { name: "All students", label: "All students", color: "#191919" },
    { name: "White", label: "White", color: "#257de0" },
    { name: "Black", label: "Black", color: "#f47230" },
    { name: "Hispanic", label: "Hispanic", color: "#00b894" },
    { name: "Asian/Pacific Islander", label: "Asian/Pac. Isl.", color: "#f2a600" },
    { name: "American Indian/Alaska Native", label: "AI/AN", color: "#ee7fac" },
    { name: "Two or more races", label: "Multiracial", color: "#008a17" },
    { name: "Nonresident", label: "International", color: "#6a4ce2", full: "International (nonresident)" },
  ];
  const fullName = (g) => g.full || g.name;

  const LEVELS = [
    { name: "Bachelor's", short: "Bach.", plural: "bachelor's degrees" },
    { name: "Master's", short: "Mast.", plural: "master's degrees" },
    { name: "Doctorate", short: "Doct.", plural: "doctorates" },
  ];

  // Spoke labels: "short" on roomy cards, "tiny" on small ones (phones).
  const MAJORS = [
    { name: "Health", short: "Health", tiny: "Health" },
    { name: "Education", short: "Educ.", tiny: "Educ." },
    { name: "Psychology", short: "Psych.", tiny: "Psych." },
    { name: "Business", short: "Business", tiny: "Bus." },
    { name: "Mathematics", short: "Math", tiny: "Math" },
    { name: "Computer Science", short: "Comp. sci.", tiny: "CS" },
    { name: "Engineering", short: "Engin.", tiny: "Eng." },
  ];

  const MIN_DEGREES = 30; // shares of fewer degrees than this swing too much to show
  const WIDE_MIN = 900;
  const LABEL_FONT = 12;
  const LABEL_GAP = 14;
  const TICKS = [0, 25, 50, 75, 100];

  const academicYear = (y) => `${y}\u2013${String((y + 1) % 100).padStart(2, "0")}`;
  const share = (d) => (d.women / d.total) * 100;
  const fmt = (v) => v.toFixed(1) + "%";
  const parse = (d) => ({ ...d, year: +d.year, total: +d.total, women: +d.women });

  Promise.all([d3.csv("data/race.csv", parse), d3.csv("data/race-fields.csv", parse)])
    .then(([trend, fields]) => {
      initTrend(trend);
      initRadars(fields);
      wireTrendButtons();
    })
    .catch((err) => {
      console.error(err);
      trendEl.textContent = "The race and ethnicity data could not be loaded.";
    });

  // Spread end labels apart where lines end close together (same approach as the main chart).
  function spreadLabels(items, height) {
    items.sort((a, b) => a.yEnd - b.yEnd);
    items.forEach((d, i) => (d.yLabel = i ? Math.max(d.yEnd, items[i - 1].yLabel + LABEL_GAP) : d.yEnd));
    for (let i = items.length - 1; i >= 0; i--) {
      const limit = i === items.length - 1 ? height + 4 : items[i + 1].yLabel - LABEL_GAP;
      items[i].yLabel = Math.min(items[i].yLabel, limit);
    }
    items.forEach((d, i) => (d.yLabel = Math.max(d.yLabel, i ? items[i - 1].yLabel + LABEL_GAP : -4)));
    return items;
  }

  // Buttons in the trends panels under the two charts. Clicking an active button again undoes it.
  //   data-race-focus="Black"                              picks out a group on the trend chart
  //   data-race-radars="view|level|major|who|year"           sets the radars, e.g.
  //                    "groups|Bachelor's|Engineering|all|2021" (the major's radar is outlined)
  function wireTrendButtons() {
    const focusButtons = Array.from(document.querySelectorAll("button[data-race-focus]"));
    for (const button of focusButtons) {
      button.addEventListener("click", () => {
        const again = button.classList.contains("is-active");
        window.RaceView.setTrendFocus(again ? null : button.dataset.raceFocus);
        focusButtons.forEach((b) => b.classList.toggle("is-active", !again && b === button));
      });
    }
    const radarButtons = Array.from(document.querySelectorAll("button[data-race-radars]"));
    for (const button of radarButtons) {
      button.addEventListener("click", () => {
        const again = button.classList.contains("is-active");
        const [view, level, major, who, year] = button.dataset.raceRadars.split("|");
        window.RaceView.setRadars(again ? { major: null } : { view, level, major, who, year: +year });
        radarButtons.forEach((b) => b.classList.toggle("is-active", !again && b === button));
      });
    }
  }

  function measure(texts) {
    const c = document.createElement("canvas").getContext("2d");
    c.font = `${LABEL_FONT}px ${getComputedStyle(trendEl).fontFamily}`;
    return Math.ceil(d3.max(texts, (t) => c.measureText(t).width));
  }

  /* ================================================================ 1. trend */

  function initTrend(rows) {
    const years = Array.from(new Set(rows.map((d) => d.year))).sort(d3.ascending);
    const first = years[0];
    const last = years[years.length - 1];
    const byKey = new Map(rows.map((d) => [`${d.group}|${d.level}|${d.year}`, d]));
    const point = (g, li, year) => byKey.get(`${g.name}|${LEVELS[li].name}|${year}`);
    const pointsOf = (g, li) => years.map((year) => point(g, li, year)).filter(Boolean);

    const labelColumn = measure(GROUPS.map((g) => `${g.label} 100%`)) + 30;
    const tip = d3.select(trendEl).append("div").attr("class", "tooltip").attr("aria-hidden", "true").style("display", "none");
    const state = { year: null, li: 0, focus: null }; // focus: a group to pick out, the others fade back

    function applyFocus() {
      if (!panels) return;
      const on = (name) => !state.focus || name === state.focus;
      panels.selectAll("g.series > g").attr("opacity", (grp) => (on(grp.name) ? 1 : 0.15));
      panels.selectAll("g.labels g.label").attr("opacity", (d) => (on(d.grp.name) ? 1 : 0.3));
    }
    trendApi = {
      focus(name) {
        state.focus = name || null;
        applyFocus();
      },
    };
    let L, svg, panels, x, y;
    let renderedWidth = 0;

    function layout(width) {
      const left = 44;
      const titleH = 26;
      const axisH = 28;
      if (width >= WIDE_MIN) {
        const outer = (width - left) / LEVELS.length;
        return {
          wide: true, width, plotW: outer - labelColumn, plotH: 240, height: titleH + 240 + axisH,
          panel: (i) => ({ x: left + i * outer, y: titleH }),
        };
      }
      const step = titleH + 170 + axisH + 10;
      return {
        wide: false, width, plotW: width - left - labelColumn, plotH: 170, height: step * LEVELS.length - 10,
        panel: (i) => ({ x: left, y: titleH + i * step }),
      };
    }

    // Solid segments between consecutive years, dashed ones across the years NCES didn't report.
    function segments(points) {
      let solid = "";
      let dashed = "";
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1];
        const b = points[i];
        const seg = `M${x(a.year)},${y(share(a))}L${x(b.year)},${y(share(b))}`;
        if (b.year - a.year > 1) dashed += seg;
        else solid += seg;
      }
      return { solid, dashed };
    }

    function render() {
      const width = Math.floor(trendEl.clientWidth);
      if (!width) return;
      renderedWidth = width;
      L = layout(width);
      x = d3.scaleLinear().domain([first, last]).range([0, L.plotW]);
      y = d3.scaleLinear().domain([0, 100]).range([L.plotH, 0]);

      d3.select(trendEl).select("svg").remove();
      svg = d3
        .select(trendEl)
        .insert("svg", ".tooltip")
        .attr("width", L.width)
        .attr("height", L.height)
        .attr("tabindex", 0)
        .attr("role", "group")
        .attr("aria-roledescription", "chart")
        .attr("aria-label", "Line charts of the percentage of each race and ethnicity group's degrees earned by women, " +
          "one per degree level. Use the left and right arrow keys to read the values for each reported year.")
        // Keyboard focus only: a tap or click also focuses the chart, even on its blank margins.
        .on("focus", () => {
          if (svg.node().matches(":focus-visible")) show(state.year ?? last, state.li, null);
        })
        .on("blur", hide)
        .on("keydown", onKey);

      const tickStep = L.plotW >= 240 ? 10 : 20;
      const xTicks = d3.range(1980, last + 1, tickStep);

      panels = svg
        .selectAll("g.panel")
        .data(LEVELS.map((level, li) => ({ level, li })))
        .join("g")
        .attr("class", "panel")
        .attr("transform", (p) => `translate(${L.panel(p.li).x},${L.panel(p.li).y})`);

      panels.each(function (p) {
        const g = d3.select(this);
        g.append("text").attr("class", "panel-title").attr("y", -9).text(p.level.name);

        const grid = g.append("g").attr("class", "grid");
        grid.selectAll("line").data(TICKS).join("line").attr("x1", 0).attr("x2", L.plotW).attr("y1", y).attr("y2", y);
        if (p.li === 0 || !L.wide) {
          grid.selectAll("text").data(TICKS).join("text").attr("x", -6).attr("y", y).attr("dy", "0.32em").text((v) => v + "%");
        }
        g.append("g")
          .attr("class", "x-axis")
          .attr("transform", `translate(0,${L.plotH})`)
          .call(d3.axisBottom(x).tickValues(xTicks).tickFormat(d3.format("d")).tickSize(4).tickSizeOuter(0));
        g.append("line").attr("class", "ref-50").attr("x1", 0).attr("x2", L.plotW).attr("y1", y(50)).attr("y2", y(50));

        const series = g.append("g").attr("class", "series").selectAll("g").data(GROUPS).join("g");
        series.each(function (grp) {
          const s = d3.select(this);
          const points = pointsOf(grp, p.li);
          const { solid, dashed } = segments(points);
          s.append("path").attr("class", "line race-gap").attr("stroke", grp.color).attr("d", dashed);
          s.append("path").attr("class", "line").attr("stroke", grp.color).attr("d", solid);
          s.selectAll("circle")
            .data(points.filter((d) => d.year < 2010))
            .join("circle")
            .attr("class", "race-reported")
            .attr("r", 2.5)
            .attr("fill", grp.color)
            .attr("cx", (d) => x(d.year))
            .attr("cy", (d) => y(share(d)));
        });

        // End labels: name and latest share.
        const items = spreadLabels(
          GROUPS.map((grp) => {
            const d = point(grp, p.li, last);
            return { grp, value: share(d), yEnd: y(share(d)) };
          }),
          L.plotH
        );
        const x0 = L.plotW;
        const labels = g.append("g").attr("class", "labels").selectAll("g").data(items).join("g").attr("class", "label");
        labels.append("path")
          .attr("class", "leader")
          .attr("stroke", (d) => d.grp.color)
          .attr("d", (d) => `M${x0 + 5},${d.yEnd}L${x0 + 12},${d.yLabel}H${x0 + 20}`);
        labels.append("circle").attr("class", "end-dot").attr("r", 4).attr("fill", (d) => d.grp.color)
          .attr("cx", x0).attr("cy", (d) => d.yEnd);
        const text = labels.append("text").attr("class", "label-text").attr("dy", "0.32em")
          .attr("x", x0 + 24).attr("y", (d) => d.yLabel);
        text.append("tspan").attr("class", "label-name").text((d) => d.grp.label);
        text.append("tspan").attr("class", "label-value").text((d) => ` ${Math.round(d.value)}%`);

        const hover = g.append("g").attr("class", "hover").style("display", "none");
        hover.append("line").attr("class", "crosshair").attr("y1", 0).attr("y2", L.plotH);
        hover.append("g").attr("class", "hover-dots");

        g.append("rect")
          .attr("class", "overlay")
          .attr("width", L.plotW)
          .attr("height", L.plotH)
          .on("pointerdown pointermove", (event) => {
            const [mx, my] = d3.pointer(event, this);
            const v = x.invert(mx);
            const year = years.reduce((best, yr) => (Math.abs(yr - v) < Math.abs(best - v) ? yr : best));
            show(year, p.li, my);
          })
          .on("pointerleave", (event) => {
            if (event.pointerType !== "touch") hide();
          });
      });

      applyFocus();
      if (state.year != null && document.activeElement === svg.node()) show(state.year, state.li, null);
      else hide();
    }

    function show(year, li, pointerY) {
      state.year = year;
      state.li = li;
      const cx = x(year);
      panels.select("g.hover").style("display", null);
      panels.select(".crosshair").attr("x1", cx).attr("x2", cx);
      panels.each(function (p) {
        d3.select(this).select(".hover-dots").selectAll("circle")
          .data(GROUPS.filter((grp) => point(grp, p.li, year)))
          .join("circle")
          .attr("r", 4)
          .attr("fill", (grp) => grp.color)
          .attr("cx", cx)
          .attr("cy", (grp) => y(share(point(grp, p.li, year))));
      });
      panels.classed("is-hovered", (p) => p.li === li);

      tip.selectAll("*").remove();
      const head = tip.append("div").attr("class", "tip-head");
      head.append("strong").text(academicYear(year));
      head.append("span").text(" · percent women");
      const table = tip.append("table");
      const hr = table.append("thead").append("tr");
      hr.append("th");
      LEVELS.forEach((l, i) => hr.append("th").attr("scope", "col").classed("is-current", i === li).text(l.short));
      const order = GROUPS.filter((grp) => point(grp, li, year))
        .sort((a, b) => share(point(b, li, year)) - share(point(a, li, year)));
      const body = table.append("tbody");
      for (const grp of order) {
        const tr = body.append("tr");
        const name = tr.append("th").attr("scope", "row");
        name.append("span").attr("class", "tip-key").style("background-color", grp.color);
        name.append("span").text(grp.label);
        LEVELS.forEach((l, i) => {
          const d = point(grp, i, year);
          tr.append("td").classed("is-current", i === li).text(d ? fmt(share(d)) : "\u2014");
        });
      }

      tip.style("display", null);
      const node = tip.node();
      const origin = L.panel(li);
      const px = origin.x + cx;
      let left = px + 14;
      if (left + node.offsetWidth > L.width) left = px - 14 - node.offsetWidth;
      left = Math.max(0, left);
      const anchor = origin.y + (pointerY == null ? L.plotH / 2 : pointerY);
      tip.style("left", `${left}px`).style("top", `${Math.max(0, Math.min(anchor - node.offsetHeight / 2, L.height - node.offsetHeight))}px`);
    }

    function hide() {
      if (panels) {
        panels.select("g.hover").style("display", "none");
        panels.classed("is-hovered", false);
      }
      tip.style("display", "none");
    }

    closeOnTapOutside(trendEl, ".overlay", hide);

    function onKey(event) {
      const i = years.indexOf(state.year ?? last);
      let next = null;
      if (event.key === "ArrowLeft") next = years[Math.max(0, i - 1)];
      else if (event.key === "ArrowRight") next = years[Math.min(years.length - 1, i + 1)];
      else if (event.key === "Home") next = first;
      else if (event.key === "End") next = last;
      else if (event.key === "Escape") return hide();
      if (next == null) return;
      event.preventDefault();
      show(next, state.li, null);
    }

    render();
    let frame = 0;
    new ResizeObserver(() => {
      if (Math.floor(trendEl.clientWidth) === renderedWidth) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(render);
    }).observe(trendEl);
  }

  /* ================================================================ 2. radars */

  // Two views of the same numbers:
  //   "groups": one radar per major, a spoke per group. Each spoke is how often the group earns the
  //             major compared with its share of all degrees (1x = proportional), on a doubling scale.
  //   "women":  one radar per group, a spoke per major: the share of the group's degrees earned by women.
  const VIEWS = [
    { key: "groups", label: "Groups in each major" },
    { key: "women", label: "Women in each group" },
  ];
  const WHO = [
    { key: "all", label: "All graduates", noun: "graduates" },
    { key: "women", label: "Women", noun: "women" },
  ];
  const TINY_GROUP = {
    "Hispanic": "Hisp.", "Asian/Pacific Islander": "Asian/PI", "Two or more races": "Multi.", "Nonresident": "Intl.",
  };
  const RATIO_MIN = 1 / 8; // the centre of a "groups" radar; 8x is its edge
  const RATIO_RINGS = [0.25, 0.5, 1, 2, 4];
  const ratioRadius = (v) => Math.max(0, Math.min(1, (Math.log2(v) - Math.log2(RATIO_MIN)) / 6));
  const fmtRatio = (v) => (v >= 10 ? v.toFixed(0) : v.toFixed(2).replace(/0$/, "")) + "\u00d7";

  // Hooks for the trend notes under each chart (js/trends.js).
  let radarApi = null;
  let trendApi = null;
  window.RaceView = {
    setRadars: (opts) => radarApi && radarApi.set(opts),
    setTrendFocus: (name) => trendApi && trendApi.focus(name),
  };

  function initRadars(rows) {
    const viewEl = document.getElementById("race-view");
    const whoEl = document.getElementById("race-who");
    const years = Array.from(new Set(rows.map((d) => d.year))).sort(d3.ascending);
    const byKey = new Map(rows.map((d) => [`${d.group}|${d.level}|${d.field}|${d.year}`, d]));
    const cell = (grp, field) => byKey.get(`${grp.name}|${LEVELS[state.li].name}|${field}|${state.year}`);
    const everyone = GROUPS[0];
    const groups = GROUPS.slice(1);
    // Spoke order for the "groups" radars: the longest names at the top and bottom, where they
    // don't take room from the radar's width.
    const spokeGroups = ["Nonresident", "Black", "White", "Asian/Pacific Islander", "Two or more races",
      "American Indian/Alaska Native", "Hispanic"].map((name) => GROUPS.find((g) => g.name === name));

    const state = { view: "groups", who: "all", li: 0, year: years[years.length - 1], major: null };
    const tip = d3.select(radarsEl).append("div").attr("class", "tooltip").attr("aria-hidden", "true").style("display", "none");

    // ---- the numbers behind both views

    const womenShare = (grp, field) => {
      const d = cell(grp, field);
      return d && d.total >= MIN_DEGREES ? share(d) : null;
    };
    const count = (grp, field) => {
      const d = cell(grp, field);
      return d ? (state.who === "women" ? d.women : d.total) : 0;
    };
    // { ratio, ofMajor, ofAll, n } for one group in one major, or null when there are too few degrees.
    const representation = (grp, field) => {
      const n = count(grp, field);
      const major = count(everyone, field);
      const groupAll = count(grp, "All Majors");
      const all = count(everyone, "All Majors");
      if (n < MIN_DEGREES || !major || !groupAll || !all) return null;
      const ofMajor = n / major;
      const ofAll = groupAll / all;
      return { ratio: ofMajor / ofAll, ofMajor, ofAll, n };
    };

    // ---- controls

    const switchButtons = (el, items, label, onClick) =>
      d3.select(el).selectAll("button").data(items).join("button")
        .attr("type", "button").text(label).on("click", (event, item) => onClick(item));
    const viewButtons = switchButtons(viewEl, VIEWS, (v) => v.label, (v) => set({ view: v.key }));
    const whoButtons = switchButtons(whoEl, WHO, (w) => w.label, (w) => set({ who: w.key }));
    const levelButtons = switchButtons(levelEl, LEVELS.map((l, li) => li), (li) => LEVELS[li].name, (li) => set({ li }));
    const yearButtons = switchButtons(yearEl, years, academicYear, (year) => set({ year }));

    function set(opts) {
      if (opts.level != null) opts.li = LEVELS.findIndex((l) => l.name === opts.level);
      Object.assign(state, opts);
      if (!("major" in opts)) state.major = null;
      update();
    }
    radarApi = { set };

    function update() {
      viewButtons.attr("aria-pressed", (v) => String(v.key === state.view));
      whoButtons.attr("aria-pressed", (w) => String(w.key === state.who));
      levelButtons.attr("aria-pressed", (li) => String(li === state.li));
      yearButtons.attr("aria-pressed", (year) => String(year === state.year));
      whoEl.hidden = state.view !== "groups";
      const ay = academicYear(state.year);
      const provisional = state.year === years[years.length - 1] ? " This year's numbers are provisional." : "";
      radarSubtitle.textContent = state.view === "groups"
        ? `How often each group earns a major compared with its share of all ${LEVELS[state.li].plural} in ${ay}` +
          (state.who === "women" ? ", counting women only" : "") +
          ". On the dashed ring a group earns exactly its share (1\u00d7); each ring outward doubles that, and " +
          "each ring inward halves it." + provisional
        : `Women's share of each group's ${LEVELS[state.li].plural} in ${ay}, by major. ` +
          "The gray outline is all students and the dashed ring marks 50%." + provisional;
      render();
      renderTable();
    }

    // ---- cards

    let renderedWidth = 0;

    function cardsData() {
      if (state.view === "women") {
        return GROUPS.map((grp) => ({
          key: grp.name,
          title: fullName(grp),
          sub: womenShare(grp, "All Majors") != null ? `${Math.round(womenShare(grp, "All Majors"))}% women across all majors` : "",
          spokes: MAJORS.map((mj) => ({ short: mj.short, tiny: mj.tiny })),
          shape: MAJORS.map((mj) => (womenShare(grp, mj.name) ?? NaN) / 100),
          reference: grp === everyone ? null : MAJORS.map((mj) => (womenShare(everyone, mj.name) ?? NaN) / 100),
          color: grp.color,
          dotColors: null,
          rings: [0.25, 0.5, 0.75, 1].map((f) => ({ f, main: f === 0.5 })),
          left: MAJORS.filter((mj) => womenShare(grp, mj.name) == null).map((mj) => mj.short),
          grp,
        }));
      }
      return MAJORS.map((mj) => {
        const reps = spokeGroups.map((grp) => representation(grp, mj.name));
        return {
          key: mj.name,
          title: mj.name,
          sub: `${d3.format(",")(count(everyone, mj.name))} ${WHO.find((w) => w.key === state.who).noun}`,
          spokes: spokeGroups.map((grp) => ({ short: grp.label, tiny: TINY_GROUP[grp.name] || grp.label })),
          shape: reps.map((r) => (r ? ratioRadius(r.ratio) : NaN)),
          reference: null,
          color: "#3d3d3d",
          dotColors: spokeGroups.map((grp) => grp.color),
          rings: RATIO_RINGS.map((v) => ({ f: ratioRadius(v), main: v === 1, label: v === 1 ? "1\u00d7" : v === 4 ? "4\u00d7" : null })),
          left: spokeGroups.filter((grp, i) => !reps[i]).map((grp) => grp.label),
          mj,
        };
      });
    }

    function render() {
      renderedWidth = Math.floor(radarsEl.clientWidth);
      tip.style("display", "none");
      d3.select(radarsEl).selectAll(".radar-card").remove();
      const cards = d3.select(radarsEl).selectAll(".radar-card")
        .data(cardsData(), (d) => d.key)
        .join((enter) => enter.insert("div", ".tooltip"))
        .attr("class", "radar-card")
        .classed("is-highlighted", (d) => d.key === state.major)
        .attr("tabindex", 0)
        .attr("role", "img")
        .attr("aria-label", (d) => summary(d))
        .on("pointerenter focus", function (event, d) {
          showCard(this, d);
        })
        .on("pointerleave blur", (event) => {
          if (event.pointerType !== "touch") tip.style("display", "none");
        });

      cards.each(function (d) {
        const card = d3.select(this);
        card.append("div").attr("class", "radar-title").text(d.title);
        card.append("div").attr("class", "radar-sub").text(d.sub);
        drawRadar(card, d, this.clientWidth);
        if (d.left.length) {
          card.append("div").attr("class", "radar-note")
            .text(`Left out (under ${MIN_DEGREES} degrees): ${d.left.join(", ")}`);
        }
      });
    }

    function drawRadar(card, d, cardWidth) {
      const size = Math.max(140, Math.min(cardWidth, 250));
      const c = size / 2;
      const n = d.spokes.length;
      const angle = (i) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
      // Leave room inside the card for the widest label on the left or right side, so labels never
      // run into the next card. A side label starts R + 8 from the centre and runs outward its full
      // width, so it fits when |cos| * (R + 8) + width <= size / 2.
      const labelKey = size < 210 ? "tiny" : "short";
      const ctx = document.createElement("canvas").getContext("2d");
      ctx.font = `11px ${getComputedStyle(radarsEl).fontFamily}`;
      const fits = d.spokes.map((s, i) => {
        const cos = Math.abs(Math.cos(angle(i)));
        return cos > 0.3 ? (size / 2 - 2 - ctx.measureText(s[labelKey]).width) / cos - 8 : Infinity;
      });
      const R = Math.min(size / 2 - 22, d3.min(fits));
      const at = (i, f) => [c + Math.cos(angle(i)) * R * f, c + Math.sin(angle(i)) * R * f];

      const svg = card.append("svg").attr("width", size).attr("height", size).attr("aria-hidden", "true");
      const rings = svg.append("g").attr("class", "radar-rings");
      rings.selectAll("circle").data(d.rings).join("circle")
        .attr("cx", c).attr("cy", c).attr("r", (ring) => R * ring.f)
        .attr("class", (ring) => (ring.main ? "ring-50" : null));
      rings.selectAll("line").data(d.spokes).join("line")
        .attr("x1", c).attr("y1", c)
        .attr("x2", (s, i) => at(i, 1)[0]).attr("y2", (s, i) => at(i, 1)[1]);
      // Ring labels sit just right of the top spoke.
      svg.append("g").attr("class", "radar-ring-labels").selectAll("text")
        .data(d.rings.filter((ring) => ring.label))
        .join("text")
        .attr("x", c + 3)
        .attr("y", (ring) => c - R * ring.f - 2)
        .text((ring) => ring.label);
      svg.append("g").attr("class", "radar-labels").selectAll("text").data(d.spokes).join("text")
        .attr("x", (s, i) => c + Math.cos(angle(i)) * (R + 8))
        .attr("y", (s, i) => c + Math.sin(angle(i)) * (R + 8))
        .attr("dy", (s, i) => (Math.sin(angle(i)) < -0.5 ? "-0.2em" : Math.sin(angle(i)) > 0.5 ? "0.9em" : "0.32em"))
        .attr("text-anchor", (s, i) => (Math.cos(angle(i)) > 0.3 ? "start" : Math.cos(angle(i)) < -0.3 ? "end" : "middle"))
        .text((s) => s[labelKey]);

      // A shape with a left-out point is drawn as an open outline between the points it has.
      const pointsOf = (values) => values.map((f, i) => (Number.isFinite(f) ? at(i, f) : null));
      const pathOf = (pts) => {
        if (pts.every(Boolean)) return `M${pts.map((p) => p.join(",")).join("L")}Z`;
        let path = "";
        pts.forEach((p, i) => {
          const next = pts[(i + 1) % pts.length];
          if (p && next) path += `M${p.join(",")}L${next.join(",")}`;
        });
        return path;
      };
      if (d.reference) svg.append("path").attr("class", "radar-reference").attr("d", pathOf(pointsOf(d.reference)));
      const pts = pointsOf(d.shape);
      svg.append("path")
        .attr("class", "radar-shape")
        .attr("d", pathOf(pts))
        .attr("stroke", d.color)
        .attr("fill", pts.every(Boolean) ? d.color : "none");
      svg.append("g").selectAll("circle")
        .data(pts.map((p, i) => ({ p, i })).filter((q) => q.p))
        .join("circle")
        .attr("class", "radar-dot")
        .attr("r", d.dotColors ? 4 : 3)
        .attr("fill", (q) => (d.dotColors ? d.dotColors[q.i] : d.color))
        .attr("cx", (q) => q.p[0])
        .attr("cy", (q) => q.p[1]);
    }

    function summary(d) {
      const ay = academicYear(state.year);
      if (state.view === "women") {
        const parts = MAJORS.map((mj) => {
          const v = womenShare(d.grp, mj.name);
          return `${mj.name} ${v != null ? Math.round(v) + "%" : "too few degrees"}`;
        });
        return `${d.title}, women's share of ${LEVELS[state.li].plural} in ${ay}: ${parts.join(", ")}.`;
      }
      const parts = groups.map((grp) => {
        const r = representation(grp, d.mj.name);
        return `${fullName(grp)} ${r ? fmtRatio(r.ratio) : "too few degrees"}`;
      });
      return `${d.title}, ${LEVELS[state.li].plural} in ${ay}, each group's share compared with its share of all degrees: ${parts.join(", ")}.`;
    }

    // ---- tooltip

    closeOnTapOutside(radarsEl, ".radar-card", () => tip.style("display", "none"));

    function showCard(node, d) {
      tip.selectAll("*").remove();
      const head = tip.append("div").attr("class", "tip-head");
      head.append("strong").text(d.title);
      head.append("span").text(` · ${LEVELS[state.li].name} · ${academicYear(state.year)}`);
      const table = tip.append("table");
      const hr = table.append("thead").append("tr");
      const body = table.append("tbody");
      const pctOf = (v) => (v * 100 < 1 ? (v * 100).toFixed(2) : (v * 100).toFixed(1)) + "%";

      if (state.view === "groups") {
        hr.append("th");
        ["Of major", "Of all", "Ratio", "Degrees"].forEach((t, i) =>
          hr.append("th").attr("scope", "col").classed("is-current", i === 2).text(t));
        for (const grp of groups) {
          const r = representation(grp, d.mj.name);
          const tr = body.append("tr");
          const name = tr.append("th").attr("scope", "row");
          name.append("span").attr("class", "tip-key").style("background-color", grp.color);
          name.append("span").text(grp.label);
          tr.append("td").text(r ? pctOf(r.ofMajor) : "");
          tr.append("td").text(r ? pctOf(r.ofAll) : "");
          tr.append("td").attr("class", "is-current").text(r ? fmtRatio(r.ratio) : "too few");
          tr.append("td").text(d3.format(",")(count(grp, d.mj.name)));
        }
        if (state.who === "women") tip.append("div").attr("class", "tip-detail").text("Counting women only.");
      } else {
        const grp = d.grp;
        hr.append("th");
        hr.append("th").attr("scope", "col").attr("class", "is-current").text(grp === everyone ? "Women" : grp.label);
        if (grp !== everyone) hr.append("th").attr("scope", "col").text("All");
        hr.append("th").attr("scope", "col").text("Degrees");
        for (const mj of MAJORS) {
          const v = womenShare(grp, mj.name);
          const all = womenShare(everyone, mj.name);
          const cellData = cell(grp, mj.name);
          const tr = body.append("tr");
          tr.append("th").attr("scope", "row").text(mj.name);
          tr.append("td").attr("class", "is-current").text(v != null ? fmt(v) : "too few");
          if (grp !== everyone) tr.append("td").text(all != null ? fmt(all) : "\u2014");
          tr.append("td").text(cellData ? d3.format(",")(cellData.total) : "0");
        }
      }

      // Beside the card if there's room on the right or left; otherwise just below it.
      tip.style("display", null);
      const box = radarsEl.getBoundingClientRect();
      const r = node.getBoundingClientRect();
      const tw = tip.node().offsetWidth;
      let left = r.right - box.left + 8;
      let top = r.top - box.top;
      if (left + tw > box.width) {
        left = r.left - box.left - tw - 8;
        if (left < 0) {
          left = Math.max(0, Math.min(r.left - box.left, box.width - tw));
          top = r.bottom - box.top + 4;
        }
      }
      tip.style("left", `${left}px`).style("top", `${top}px`);
    }

    // ---- table view

    function renderTable() {
      if (!tableView || !tableView.open) return;
      tableEl.textContent = "";
      const table = d3.select(tableEl).append("table");
      const hr = table.append("thead").append("tr");
      hr.append("th").attr("scope", "col").text("Group");
      const body = table.append("tbody");
      if (state.view === "groups") {
        table.insert("caption", "thead").text(
          `${LEVELS[state.li].plural[0].toUpperCase()}${LEVELS[state.li].plural.slice(1)}, ${academicYear(state.year)}` +
          `${state.who === "women" ? ", women only" : ""}: each group's share of the major divided by its share of ` +
          `all degrees (1 = proportional; blank: fewer than ${MIN_DEGREES} degrees)`
        );
        MAJORS.forEach((mj) => hr.append("th").attr("scope", "col").text(mj.name));
        for (const grp of groups) {
          const tr = body.append("tr");
          tr.append("th").attr("scope", "row").text(fullName(grp));
          MAJORS.forEach((mj) => {
            const r = representation(grp, mj.name);
            tr.append("td").text(r ? r.ratio.toFixed(2) : "");
          });
        }
        return;
      }
      table.insert("caption", "thead").text(
        `Percent of each group's ${LEVELS[state.li].plural} earned by women, ${academicYear(state.year)}` +
        ` (blank: fewer than ${MIN_DEGREES} degrees)`
      );
      ["All Majors", ...MAJORS.map((mj) => mj.name)].forEach((name) => hr.append("th").attr("scope", "col").text(name));
      for (const grp of GROUPS) {
        const tr = body.append("tr");
        tr.append("th").attr("scope", "row").text(fullName(grp));
        ["All Majors", ...MAJORS.map((mj) => mj.name)].forEach((field) => {
          const v = womenShare(grp, field);
          tr.append("td").text(v != null ? v.toFixed(1) : "");
        });
      }
    }
    if (tableView) tableView.addEventListener("toggle", renderTable);

    update();
    let frame = 0;
    new ResizeObserver(() => {
      if (Math.floor(radarsEl.clientWidth) === renderedWidth) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(render);
    }).observe(radarsEl);
  }
})();
