/*
 * Female Graduates InfoVis
 *
 * Original: Anthony Lazzaro, CS419 Introduction to Visualization, June 8, 2013 (D3 v3).
 * 2026: D3 v7, data through 2020-21, direct labels, a hover/keyboard readout, a phone layout
 * and a table view. See data/README.md for where the numbers come from.
 */
(function () {
  "use strict";

  // Legend order and colors from 2013. Health, Psychology and Computer Science are a little darker
  // or more saturated than the originals so that every color passes the colorblind-safety checks.
  const FIELDS = [
    { name: "Health", label: "Health", color: "#DDB200" },
    { name: "Education", label: "Education", color: "#FF6347" },
    { name: "Psychology", label: "Psychology", color: "#2DB8B8" },
    { name: "All Majors", label: "All Majors", color: "#000000" },
    { name: "Mathematics", label: "Mathematics", color: "#CC272B" },
    { name: "Business", label: "Business", color: "#8F3176" },
    { name: "Computer Science", label: "Computer Sci", color: "#4C9A46" },
    { name: "Engineering", label: "Engineering", color: "#FF3399" },
  ];

  // One panel per degree level: left to right on wide screens, top to bottom on narrow ones.
  const LEVELS = [
    { name: "Bachelor's", short: "Bach.", plural: "Bachelor's degrees" },
    { name: "Master's", short: "Mast.", plural: "Master's degrees" },
    { name: "Doctorate", short: "Doct.", plural: "Doctorates" },
  ];

  const AREA_OPACITY = 0.03;
  const WIDE_MIN = 900; // narrower than this, the panels stack
  const LABEL_FONT = 12;
  const LABEL_GAP = 14; // minimum vertical distance between end labels
  const DURATION = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 500;

  const chartEl = document.getElementById("chart");
  const subtitleEl = document.getElementById("chart-subtitle");
  const modeEl = document.getElementById("mode-switch");
  const filterEl = document.getElementById("field-filters");
  const tableView = document.getElementById("table-view");
  const tableEl = document.getElementById("data-table");
  const chartSection = document.querySelector(".chart-section");
  const bannerEl = document.getElementById("story-banner");

  function showError(message) {
    chartEl.textContent = "";
    const p = document.createElement("p");
    p.className = "chart-error";
    p.textContent = message;
    chartEl.appendChild(p);
  }

  if (!window.d3) {
    showError("The charting library (D3) could not be loaded. Check your internet connection and reload the page.");
    return;
  }

  // 1,205,666 -> "1.2M", 110,328 -> "110K", 6,943 -> "6.9K", 650 -> "650"
  function compact(v) {
    const short = (n) => (n >= 100 ? String(Math.round(n)) : String(+n.toPrecision(2)));
    if (v >= 1e6) return short(v / 1e6) + "M";
    if (v >= 1e3) return short(v / 1e3) + "K";
    return String(Math.round(v));
  }

  const MODES = {
    percent: {
      button: "Percent women",
      subtitle: "Share of graduates who are women",
      tableCaption: "percent of graduates who are women",
      value: (d) => (d.women / d.total) * 100,
      makeScale: () => d3.scaleLinear().domain([0, 100]),
      ticks: [0, 25, 50, 75, 100],
      tickFormat: (v) => v + "%",
      readout: (v) => v.toFixed(1) + "%",
      endLabel: (v) => Math.round(v) + "%",
      table: (v) => v.toFixed(1),
    },
    count: {
      button: "Number of women",
      subtitle: "Number of degrees earned by women (log scale)",
      tableCaption: "number of women graduates",
      value: (d) => d.women,
      makeScale: null, // set once the data is loaded: a log scale up to the largest count
      ticks: [1, 10, 100, 1e3, 1e4, 1e5, 1e6],
      tickFormat: compact,
      readout: d3.format(","),
      endLabel: compact,
      table: d3.format(","),
    },
  };

  const academicYear = (y) => `${y}\u2013${String((y + 1) % 100).padStart(2, "0")}`;

  d3.csv("data/graduates.csv", (d) => ({
    year: +d.year,
    field: d.field,
    level: d.level,
    total: +d.total,
    women: +d.women,
  }))
    .then(init)
    .catch((err) => {
      console.error(err);
      showError(
        "The data could not be loaded. If you opened index.html straight from your disk, " +
          "serve the folder instead (for example: python -m http.server) and open http://localhost:8000."
      );
    });

  function init(rows) {
    const years = Array.from(new Set(rows.map((d) => d.year))).sort(d3.ascending);
    const first = years[0];
    const last = years[years.length - 1];

    // series.get(field)[levelIndex][year - first] -> row
    const series = new Map(
      FIELDS.map((f) => [
        f.name,
        LEVELS.map((l) => {
          const s = rows.filter((r) => r.field === f.name && r.level === l.name).sort((a, b) => a.year - b.year);
          if (s.length !== years.length) throw new Error(`${f.name} ${l.name}: expected ${years.length} years, got ${s.length}`);
          return s;
        }),
      ])
    );
    const point = (f, li, year) => series.get(f.name)[li][year - first];

    const maxWomen = d3.max(rows, (d) => d.women);
    MODES.count.makeScale = () => d3.scaleLog().domain([1, maxWomen * 1.25]);

    // story: the trend from the Trends section being shown, or null (see the stories code below)
    const state = { mode: "percent", hidden: new Set(), hoverYear: null, hoverLevel: 0, story: null };
    const visibleFields = () => FIELDS.filter((f) => !state.hidden.has(f.name));
    const mode = () => MODES[state.mode];
    const fieldListeners = []; // called whenever the majors shown (or the mode) change

    // Width of the end-label column: the longest "name value" label in either mode.
    const labelColumn = (() => {
      const ctx = document.createElement("canvas").getContext("2d");
      ctx.font = `${LABEL_FONT}px ${getComputedStyle(chartEl).fontFamily}`;
      let widest = 0;
      for (const m of Object.values(MODES)) {
        for (const f of FIELDS) {
          for (let li = 0; li < LEVELS.length; li++) {
            const text = `${f.label} ${m.endLabel(m.value(point(f, li, last)))}`;
            widest = Math.max(widest, ctx.measureText(text).width);
          }
        }
      }
      return Math.ceil(widest) + 30; // connector + gap before the text
    })();

    /* ---------------------------------------------------------------- controls */

    const modeButtons = d3
      .select(modeEl)
      .selectAll("button")
      .data(Object.keys(MODES))
      .join("button")
      .attr("type", "button")
      .text((m) => MODES[m].button)
      .on("click", (event, m) => setMode(m));

    const chips = d3
      .select(filterEl)
      .selectAll("button.chip")
      .data(FIELDS)
      .join("button")
      .attr("type", "button")
      .attr("class", "chip")
      .on("click", (event, f) => toggleField(f));
    chips.append("span").attr("class", "chip-key").style("background-color", (f) => f.color);
    chips.append("span").text((f) => f.name);

    // "Show all" while any major is hidden, "Hide all" once every major is showing.
    const showHideAll = d3
      .select(filterEl)
      .append("button")
      .attr("type", "button")
      .attr("class", "chip-reset")
      .on("click", () => {
        if (state.hidden.size) state.hidden.clear();
        else FIELDS.forEach((f) => state.hidden.add(f.name));
        afterFilterChange();
      });

    function renderControls() {
      modeButtons.attr("aria-pressed", (m) => String(m === state.mode));
      chips.attr("aria-pressed", (f) => String(!state.hidden.has(f.name)));
      showHideAll.text(state.hidden.size ? "Show all" : "Hide all");
      subtitleEl.textContent =
        `${mode().subtitle}, by major and degree level, ${academicYear(first)} to ${academicYear(last)}.` +
        (state.mode === "percent" ? " The dashed line marks 50%." : "");
    }

    /* ---------------------------------------------------------------- tooltip */

    const tip = d3.select(chartEl).append("div").attr("class", "tooltip").attr("aria-hidden", "true").style("display", "none");

    function renderTooltip(year, li) {
      const m = mode();
      tip.selectAll("*").remove();
      const head = tip.append("div").attr("class", "tip-head");
      head.append("strong").text(academicYear(year));
      head.append("span").text(state.mode === "percent" ? " · percent women" : " · women graduates");

      if (!visibleFields().length) {
        tip.append("div").attr("class", "tip-empty").text("Every major is hidden.");
        return;
      }

      const table = tip.append("table");
      const hr = table.append("thead").append("tr");
      hr.append("th");
      LEVELS.forEach((l, i) => hr.append("th").attr("scope", "col").classed("is-current", i === li).text(l.short));

      // Rows in the order the lines are stacked in the panel being hovered.
      const fields = visibleFields().sort((a, b) => m.value(point(b, li, year)) - m.value(point(a, li, year)));
      const body = table.append("tbody");
      for (const f of fields) {
        const tr = body.append("tr");
        const name = tr.append("th").attr("scope", "row");
        name.append("span").attr("class", "tip-key").style("background-color", f.color);
        name.append("span").text(f.label);
        LEVELS.forEach((l, i) => tr.append("td").classed("is-current", i === li).text(m.readout(m.value(point(f, i, year)))));
      }
    }

    /* ---------------------------------------------------------------- chart */

    let L; // layout of the current render
    let svg, panels, x, y;
    let renderedWidth = 0;

    function layout(width) {
      const left = 44;
      const titleH = 26;
      const axisH = 28;
      const wide = width >= WIDE_MIN;
      if (wide) {
        const outer = (width - left) / LEVELS.length;
        const plotW = outer - labelColumn;
        const plotH = 240;
        return {
          wide, width, plotW, plotH,
          height: titleH + plotH + axisH,
          panel: (i) => ({ x: left + i * outer, y: titleH }),
        };
      }
      const plotW = width - left - labelColumn;
      const plotH = 170;
      const step = titleH + plotH + axisH + 10;
      return {
        wide, width, plotW, plotH,
        height: step * LEVELS.length - 10,
        panel: (i) => ({ x: left, y: titleH + i * step }),
      };
    }

    function render() {
      const width = Math.floor(chartEl.clientWidth);
      if (!width) return;
      renderedWidth = width;
      L = layout(width);

      d3.select(chartEl).select("svg").remove();
      svg = d3
        .select(chartEl)
        .insert("svg", ".tooltip")
        .attr("width", L.width)
        .attr("height", L.height)
        .attr("tabindex", 0)
        .attr("role", "group")
        .attr("aria-roledescription", "chart")
        .attr("aria-label", "Line charts of women's share of degrees by major, one per degree level. " +
          "Use the left and right arrow keys to read the values for each year.")
        .attr("aria-describedby", "chart-subtitle")
        .on("focus", () => showHover(state.hoverYear ?? last, state.hoverLevel, null))
        .on("blur", hideHover)
        .on("keydown", onKey);

      x = d3.scaleLinear().domain([first, last]).range([0, L.plotW]);
      const yearStep = L.plotW >= 240 ? 10 : 20;
      const xTicks = d3.range(first, last + 1, yearStep);

      panels = svg
        .selectAll("g.panel")
        .data(LEVELS.map((level, i) => ({ level, i })))
        .join("g")
        .attr("class", "panel")
        .attr("transform", (p) => `translate(${L.panel(p.i).x},${L.panel(p.i).y})`);

      panels.each(function (p) {
        const g = d3.select(this);
        g.append("text").attr("class", "panel-title").attr("y", -9).text(p.level.name);
        g.append("g").attr("class", "grid");
        g.append("g").attr("class", "story-band");
        g.append("g")
          .attr("class", "x-axis")
          .attr("transform", `translate(0,${L.plotH})`)
          .call(d3.axisBottom(x).tickValues(xTicks).tickFormat(d3.format("d")).tickSize(4).tickSizeOuter(0));
        g.append("line").attr("class", "ref-50").attr("x1", 0).attr("x2", L.plotW);

        const fieldG = g.append("g").attr("class", "series").selectAll("g").data(FIELDS).join("g").attr("class", "field");
        fieldG.append("path").attr("class", "area").attr("fill", (f) => f.color).attr("fill-opacity", AREA_OPACITY);
        fieldG.append("path").attr("class", "line").attr("stroke", (f) => f.color);

        g.append("g").attr("class", "labels");
        g.append("g").attr("class", "story-marks");

        const hover = g.append("g").attr("class", "hover").style("display", "none");
        hover.append("line").attr("class", "crosshair").attr("y1", 0).attr("y2", L.plotH);
        hover.append("g").attr("class", "hover-dots");

        g.append("rect")
          .attr("class", "overlay")
          .attr("width", L.plotW)
          .attr("height", L.plotH)
          .on("pointerdown pointermove", (event) => {
            const [mx, my] = d3.pointer(event, this);
            const year = Math.max(first, Math.min(last, Math.round(x.invert(mx))));
            showHover(year, p.i, my);
          })
          // A finger lifting off the screen also "leaves"; keep the readout until the next tap elsewhere.
          .on("pointerleave", (event) => {
            if (event.pointerType !== "touch") hideHover();
          });
      });

      drawScale();
      drawSeries(false);
      drawVisibility(false);
      drawLabels(false);
      drawStory(false);
      if (state.hoverYear != null && document.activeElement === svg.node()) showHover(state.hoverYear, state.hoverLevel, null);
      else hideHover();
    }

    function drawScale() {
      const m = mode();
      y = m.makeScale().range([L.plotH, 0]);
      panels.each(function (p) {
        const g = d3.select(this).select("g.grid");
        g.selectAll("*").remove();
        g.selectAll("line")
          .data(m.ticks)
          .join("line")
          .attr("x1", 0)
          .attr("x2", L.plotW)
          .attr("y1", (v) => y(v))
          .attr("y2", (v) => y(v));
        // Tick labels on the first panel only when the panels sit side by side.
        if (p.i === 0 || !L.wide) {
          g.selectAll("text")
            .data(m.ticks)
            .join("text")
            .attr("x", -6)
            .attr("y", (v) => y(v))
            .attr("dy", "0.32em")
            .text(m.tickFormat);
        }
      });
      const fifty = state.mode === "percent" ? y(50) : 0;
      panels.select(".ref-50").attr("y1", fifty).attr("y2", fifty).style("display", state.mode === "percent" ? null : "none");
    }

    function drawSeries(animate) {
      const m = mode();
      const line = d3.line().x((d) => x(d.year)).y((d) => y(m.value(d)));
      const area = d3.area().x((d) => x(d.year)).y0(L.plotH).y1((d) => y(m.value(d)));
      panels.each(function (p) {
        const g = d3.select(this);
        const t = (sel) => (animate ? sel.transition().duration(DURATION) : sel);
        t(g.selectAll("path.line")).attr("d", (f) => line(series.get(f.name)[p.i]));
        t(g.selectAll("path.area")).attr("d", (f) => area(series.get(f.name)[p.i]));
      });
    }

    function drawVisibility(animate) {
      const sel = panels.selectAll("g.field");
      (animate ? sel.transition().duration(DURATION) : sel).attr("opacity", (f) => (state.hidden.has(f.name) ? 0 : 1));
    }

    // End labels sit in a column right of each panel. Where lines end close together, the labels
    // are spread apart and a short connector in the line's color leads from each line end to its label.
    function labelLayout(li) {
      const m = mode();
      const items = visibleFields().map((f) => {
        const value = m.value(point(f, li, last));
        return { f, value, yEnd: y(value) };
      });
      items.sort((a, b) => a.yEnd - b.yEnd);
      items.forEach((d, i) => (d.yLabel = i ? Math.max(d.yEnd, items[i - 1].yLabel + LABEL_GAP) : d.yEnd));
      for (let i = items.length - 1; i >= 0; i--) {
        const limit = i === items.length - 1 ? L.plotH + 4 : items[i + 1].yLabel - LABEL_GAP;
        items[i].yLabel = Math.min(items[i].yLabel, limit);
      }
      items.forEach((d, i) => (d.yLabel = Math.max(d.yLabel, i ? items[i - 1].yLabel + LABEL_GAP : -4)));
      return items;
    }

    function drawLabels(animate) {
      const m = mode();
      const x0 = L.plotW;
      panels.each(function (p) {
        const g = d3.select(this).select("g.labels");
        const items = labelLayout(p.i);
        // Labels fading out are marked "exiting" so a major turned straight back on gets a fresh label.
        const sel = g.selectAll("g.label:not(.exiting)").data(items, (d) => d.f.name);

        sel.exit().classed("exiting", true).transition().duration(animate ? DURATION : 0).attr("opacity", 0).remove();

        const enter = sel.enter().append("g").attr("class", "label").attr("opacity", 0);
        enter.append("path").attr("class", "leader").attr("stroke", (d) => d.f.color);
        enter.append("circle").attr("class", "end-dot").attr("r", 4).attr("fill", (d) => d.f.color);
        const text = enter.append("text").attr("class", "label-text").attr("dy", "0.32em");
        text.append("tspan").attr("class", "label-name").text((d) => d.f.label);
        text.append("tspan").attr("class", "label-value");
        // New labels start where they will end up, then fade in.
        enter.select(".leader").attr("d", (d) => leaderPath(d, x0));
        enter.select(".end-dot").attr("cx", x0).attr("cy", (d) => d.yEnd);
        enter.select(".label-text").attr("x", x0 + 24).attr("y", (d) => d.yLabel);

        const all = enter.merge(sel);
        all.select(".label-value").text((d) => " " + m.endLabel(d.value));
        const t = animate ? all.transition().duration(DURATION) : all;
        t.attr("opacity", 1);
        t.select(".leader").attr("d", (d) => leaderPath(d, x0));
        t.select(".end-dot").attr("cx", x0).attr("cy", (d) => d.yEnd);
        t.select(".label-text").attr("x", x0 + 24).attr("y", (d) => d.yLabel);
      });
    }

    function leaderPath(d, x0) {
      return `M${x0 + 5},${d.yEnd}L${x0 + 12},${d.yLabel}H${x0 + 20}`;
    }

    /* ---------------------------------------------------------------- hover and keyboard */

    function showHover(year, li, pointerY) {
      state.hoverYear = year;
      state.hoverLevel = li;
      const m = mode();
      const cx = x(year);
      panels.select("g.hover").style("display", null);
      panels.select(".crosshair").attr("x1", cx).attr("x2", cx);
      panels.each(function (p) {
        d3.select(this)
          .select(".hover-dots")
          .selectAll("circle")
          .data(visibleFields(), (f) => f.name)
          .join("circle")
          .attr("r", 4)
          .attr("fill", (f) => f.color)
          .attr("cx", cx)
          .attr("cy", (f) => y(m.value(point(f, p.i, year))));
      });
      panels.classed("is-hovered", (p) => p.i === li);

      renderTooltip(year, li);
      tip.style("display", null);
      const node = tip.node();
      const tw = node.offsetWidth;
      const th = node.offsetHeight;
      const origin = L.panel(li);
      const px = origin.x + cx;
      let left = px + 14;
      if (left + tw > L.width) left = px - 14 - tw;
      if (left < 0) left = Math.max(0, L.width - tw);
      const anchorY = origin.y + (pointerY == null ? L.plotH / 2 : pointerY);
      const top = Math.max(0, Math.min(anchorY - th / 2, L.height - th));
      tip.style("left", `${left}px`).style("top", `${top}px`);
    }

    function hideHover() {
      if (panels) {
        panels.select("g.hover").style("display", "none");
        panels.classed("is-hovered", false);
      }
      tip.style("display", "none");
    }

    function onKey(event) {
      const year = state.hoverYear ?? last;
      let next = null;
      if (event.key === "ArrowLeft") next = Math.max(first, year - 1);
      else if (event.key === "ArrowRight") next = Math.min(last, year + 1);
      else if (event.key === "Home") next = first;
      else if (event.key === "End") next = last;
      else if (event.key === "Escape") {
        hideHover();
        return;
      }
      if (next == null) return;
      event.preventDefault();
      showHover(next, state.hoverLevel, null);
    }

    /* ---------------------------------------------------------------- table view */

    function renderTable() {
      if (!tableView.open) return;
      const m = mode();
      const fields = visibleFields();
      tableEl.textContent = "";
      LEVELS.forEach((level, li) => {
        const table = d3.select(tableEl).append("table");
        table.append("caption").text(`${level.plural}: ${m.tableCaption}`);
        const hr = table.append("thead").append("tr");
        hr.append("th").attr("scope", "col").text("Year");
        fields.forEach((f) => hr.append("th").attr("scope", "col").text(f.name));
        const body = table.append("tbody");
        for (const year of years) {
          const tr = body.append("tr");
          tr.append("th").attr("scope", "row").text(academicYear(year));
          fields.forEach((f) => tr.append("td").text(m.table(m.value(point(f, li, year)))));
        }
      });
      if (!fields.length) tableEl.textContent = "Every major is hidden. Turn one on above to see its numbers.";
    }
    tableView.addEventListener("toggle", renderTable);

    /* ---------------------------------------------------------------- state changes */

    // Redraw everything that depends on the mode, the hidden majors and the story.
    function refresh(modeChanged) {
      fieldListeners.forEach((fn) => fn());
      renderControls();
      if (modeChanged) {
        drawScale();
        drawSeries(true);
      }
      drawVisibility(true);
      drawLabels(true);
      drawStory(true);
      if (tip.style("display") !== "none") showHover(state.hoverYear, state.hoverLevel, null);
      renderTable();
    }

    function setMode(m) {
      if (m === state.mode) return;
      state.mode = m;
      refresh(true);
    }

    function toggleField(f) {
      if (state.hidden.has(f.name)) state.hidden.delete(f.name);
      else state.hidden.add(f.name);
      refresh(false);
    }

    function afterFilterChange() {
      refresh(false);
    }

    /* ---------------------------------------------------------------- stories */

    // Each "Show on the chart" button in the Trends section describes a view in its data attributes:
    //   data-show     majors to show, separated by ";"            e.g. "Computer Science; All Majors"
    //   data-mode     "percent" or "count" (optional)
    //   data-years    years to highlight, by starting year        e.g. "1983-2010" (optional)
    //   data-marks    points to mark: major, level, year; ...     e.g. "Computer Science, Bachelor's, 1983"
    //   data-caption  one sentence shown above the chart
    // The numbers on the marked points come from the data, so they always match the chart.
    const fieldNames = new Set(FIELDS.map((f) => f.name));
    const levelIndex = new Map(LEVELS.map((l, i) => [l.name, i]));
    const list = (text) => (text || "").split(";").map((s) => s.trim()).filter(Boolean);

    const storyButtons = Array.from(document.querySelectorAll("button[data-show]"));
    const stories = storyButtons.map((button, index) => {
      const article = button.closest(".story");
      const show = list(button.dataset.show).filter((name) => {
        if (!fieldNames.has(name)) console.warn(`Story button: unknown major "${name}"`);
        return fieldNames.has(name);
      });
      const range = (button.dataset.years || "").match(/^(\d{4})\s*-\s*(\d{4})$/);
      const marks = list(button.dataset.marks)
        .map((text) => {
          const [field, level, year] = text.split(",").map((s) => s.trim());
          const mark = { field: FIELDS.find((f) => f.name === field), li: levelIndex.get(level), year: +year };
          if (!mark.field || mark.li == null || !(year >= first && year <= last)) {
            console.warn(`Story button: can't mark "${text}"`);
            return null;
          }
          return mark;
        })
        .filter(Boolean);
      return {
        index,
        button,
        article,
        title: article ? article.querySelector("h3").textContent.trim() : button.textContent.trim(),
        caption: button.dataset.caption || "",
        show,
        mode: MODES[button.dataset.mode] ? button.dataset.mode : null,
        years: range ? [Math.max(first, +range[1]), Math.min(last, +range[2])] : null,
        marks,
      };
    });

    function applyStory(index, { scroll }) {
      const story = stories[index];
      state.story = story;
      state.hidden = new Set(FIELDS.filter((f) => !story.show.includes(f.name)).map((f) => f.name));
      const modeChanged = story.mode != null && story.mode !== state.mode;
      if (modeChanged) state.mode = story.mode;
      refresh(modeChanged);
      renderBanner();
      if (scroll) {
        bannerEl.focus({ preventScroll: true });
        const box = chartSection.getBoundingClientRect();
        if (box.top < 0 || box.bottom > window.innerHeight) {
          chartSection.scrollIntoView({ behavior: DURATION ? "smooth" : "auto", block: "start" });
        }
      }
    }

    function clearStory() {
      state.story = null;
      state.hidden.clear();
      refresh(false);
      renderBanner();
    }

    stories.forEach((story) => story.button.addEventListener("click", () => applyStory(story.index, { scroll: true })));

    function renderBanner() {
      const story = state.story;
      stories.forEach((s) => {
        s.button.classList.toggle("is-active", s === story);
        if (s.article) s.article.classList.toggle("is-active", !!story && s.article === story.article);
      });
      bannerEl.textContent = "";
      bannerEl.hidden = !story;
      if (!story) return;

      const text = document.createElement("div");
      text.className = "story-banner-text";
      const count = document.createElement("span");
      count.className = "story-banner-count";
      count.textContent = `Trend ${story.index + 1} of ${stories.length}`;
      const title = document.createElement("strong");
      title.textContent = story.title;
      text.append(count, " ", title);
      if (story.caption) {
        const caption = document.createElement("p");
        caption.textContent = story.caption;
        text.append(caption);
      }

      const actions = document.createElement("div");
      actions.className = "story-banner-actions";
      const button = (label, onClick, disabled) => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = label;
        b.disabled = disabled;
        b.addEventListener("click", onClick);
        actions.append(b);
      };
      button("\u2039 Previous", () => applyStory(story.index - 1, { scroll: false }), story.index === 0);
      button("Next \u203a", () => applyStory(story.index + 1, { scroll: false }), story.index === stories.length - 1);
      button("Clear", clearStory, false);

      bannerEl.append(text, actions);
    }

    // The story's highlighted years (a light band) and marked points (a dot and its value).
    function drawStory(animate) {
      const story = state.story;
      const m = mode();
      panels.each(function (p) {
        const g = d3.select(this);

        g.select(".story-band")
          .selectAll("rect")
          .data(story && story.years ? [story.years] : [])
          .join("rect")
          .attr("x", (d) => x(d[0]))
          .attr("width", (d) => Math.max(2, x(d[1]) - x(d[0])))
          .attr("y", 0)
          .attr("height", L.plotH);

        const marks = story ? story.marks.filter((k) => k.li === p.i && !state.hidden.has(k.field.name)) : [];
        const sel = g
          .select(".story-marks")
          .selectAll("g.mark")
          .data(marks, (k) => `${k.field.name}|${k.year}`)
          .join((enter) => {
            const e = enter.append("g").attr("class", "mark");
            e.append("circle").attr("r", 5).attr("fill", (k) => k.field.color);
            const t = e.append("text");
            t.append("tspan").attr("class", "mark-value");
            t.append("tspan").attr("class", "mark-year");
            return e;
          });

        sel.select(".mark-value").text((k) => m.readout(m.value(point(k.field, k.li, k.year))));
        sel.select(".mark-year").text((k) => ` in ${academicYear(k.year)}`);

        // Put each label where the line isn't: above a peak, below a trough, and above-left of a
        // rising line or above-right of a falling one, flipping when it would leave the plot.
        const place = (k) => {
          const at = (year) => m.value(point(k.field, k.li, Math.max(first, Math.min(last, year))));
          const v = at(k.year);
          const before = at(k.year - 3);
          const after = at(k.year + 3);
          const cx = x(k.year);
          const cy = y(v);
          let above = true;
          let anchor = "middle";
          if (v >= before && v >= after) above = true;
          else if (v <= before && v <= after) above = false;
          else if (after > before) anchor = "end"; // rising
          else anchor = "start"; // falling
          if (anchor === "middle" && cx < 70) anchor = "start";
          if (anchor === "middle" && cx > L.plotW - 70) anchor = "end";
          if (anchor === "end" && cx < 100) [anchor, above] = ["start", false];
          if (anchor === "start" && cx > L.plotW - 100) [anchor, above] = ["end", false];
          if (above && cy < 24) above = false;
          if (!above && cy + 19 > L.plotH) above = true;
          return {
            cx, cy, anchor,
            ty: above ? cy - 11 : cy + 19,
            tx: anchor === "start" ? cx + 4 : anchor === "end" ? cx - 4 : cx,
          };
        };
        const t = animate ? sel.transition().duration(DURATION) : sel;
        t.select("circle").attr("cx", (k) => place(k).cx).attr("cy", (k) => place(k).cy);
        sel.select("text").attr("text-anchor", (k) => place(k).anchor);
        t.select("text").attr("x", (k) => place(k).tx).attr("y", (k) => place(k).ty);
      });
    }

    renderControls();
    render();

    let frame = 0;
    new ResizeObserver(() => {
      if (Math.floor(chartEl.clientWidth) === renderedWidth) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(render);
    }).observe(chartEl);

    // Hand the data and the major filters to the pipeline chart (js/pipeline.js), if the page has one.
    if (window.Pipeline) {
      window.Pipeline.init({
        FIELDS, LEVELS, first, last, academicYear,
        duration: DURATION,
        labelFont: LABEL_FONT,
        labelGap: LABEL_GAP,
        percent: (f, li, year) => MODES.percent.value(point(f, li, year)),
        visibleFields,
        onFieldsChange: (fn) => fieldListeners.push(fn),
      });
    }
  }
})();
