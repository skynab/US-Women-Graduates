/*
 * Female Graduates InfoVis
 *
 * Original: Anthony Lazzaro, CS419 Introduction to Visualization, June 8, 2013 (D3 v3).
 * 2026 cleanup: ported to D3 v7 and driven by data/graduates.csv. The 2013 version
 * repeated the same ~170 lines once per major; this draws every major and degree
 * level from the FIELDS and LEVELS tables below. The chart and its interactions
 * are kept the same as the original.
 */
(function () {
  "use strict";

  // Legend order, colors and labels from the 2013 version.
  const FIELDS = [
    { name: "Health", label: "Health", color: "#FFBF00" },
    { name: "Education", label: "Education", color: "#FF6347" },
    { name: "Psychology", label: "Psychology", color: "#66CCCC" },
    { name: "All Majors", label: "All Majors", color: "#000000" },
    { name: "Mathematics", label: "Mathematics", color: "#CC272B" },
    { name: "Business", label: "Business", color: "#8F3176" },
    { name: "Computer Science", label: "Computer Sci", color: "#5E8D5A" },
    { name: "Engineering", label: "Engineering", color: "#FF3399" },
  ];

  // One panel per degree level, left to right.
  const LEVELS = [
    { name: "Bachelor's", label: "Bachelor's" },
    { name: "Master's", label: "Master's" },
    { name: "Doctorate", label: "Doctorate" },
  ];

  const MODES = {
    percent: {
      axisLabel: "Percent",
      toggleLabel: "Percent of Graduates Who Are Women",
      value: (d) => (d.women / d.total) * 100,
    },
    count: {
      axisLabel: "# of Women",
      toggleLabel: "Number of Women Graduates (Log Scale)",
      value: (d) => d.women,
    },
  };

  const CONFIG = {
    width: 1150,
    height: 345,
    padding: { top: 20, right: 155, bottom: 70, left: 80 },
    panelGap: 30, // empty space at the left of each panel
    areaOpacity: 0.03,
    hoverOpacity: 0.08,
    hoverBars: true, // shade the hovered year in all three panels
    enhancedGrid: true, // add 25% and 75% lines once 5 or more majors are hidden
    duration: 500,
    offColor: "#999999",
  };

  const container = document.getElementById("chart");

  function showError(message) {
    container.innerHTML = "";
    const p = document.createElement("p");
    p.className = "chart-error";
    p.textContent = message;
    container.appendChild(p);
  }

  if (!window.d3) {
    showError("The charting library (D3) could not be loaded. Check your internet connection and reload the page.");
    return;
  }

  d3.csv("data/graduates.csv", (d) => ({
    year: +d.year,
    field: d.field,
    level: d.level,
    total: +d.total,
    women: +d.women,
  }))
    .then(draw)
    .catch((err) => {
      console.error(err);
      showError(
        "The data could not be loaded. If you opened index.html straight from your disk, " +
          "serve the folder instead (for example: python -m http.server) and open http://localhost:8000."
      );
    });

  function draw(rows) {
    const { width, height, padding: pad, panelGap: gap, duration } = CONFIG;
    const W = (width - pad.left - pad.right) / LEVELS.length; // width of one panel
    const H = height - pad.top - pad.bottom;

    let mode = "percent";
    const hidden = new Set();

    const years = Array.from(new Set(rows.map((d) => d.year))).sort(d3.ascending);
    const x = LEVELS.map((_, i) =>
      d3.scaleLinear().domain(d3.extent(years)).range([i * W + gap, (i + 1) * W]).nice()
    );
    const y = {
      percent: d3.scaleLinear().domain([0, 100]).range([H, 0]),
      count: d3.scaleLog().domain([1, 1e6]).range([H, 0]),
    };
    const yAxis = {
      percent: d3.axisLeft(y.percent),
      count: d3
        .axisLeft(y.count)
        .tickValues([1, 10, 100, 1e3, 1e4, 1e5, 1e6])
        .tickFormat(d3.format(",")),
    };

    const lineFor = (i, m) =>
      d3.line().x((d) => x[i](d.year)).y((d) => y[m](MODES[m].value(d)));
    const areaFor = (i, m) =>
      d3.area().x((d) => x[i](d.year)).y0(H).y1((d) => y[m](MODES[m].value(d)));

    const svg = d3
      .select(container)
      .append("svg")
      .attr("viewBox", `0 0 ${width} ${height}`)
      .attr("aria-labelledby", "chart-title");
    svg.append("title").attr("id", "chart-title")
      .text("Line charts of the percentage of bachelor's, master's and doctoral graduates who are women, by major, 1970 to 2009");

    const g = svg.append("g").attr("transform", `translate(${pad.left},${pad.top})`);

    /* ---------- Lines and areas: one group per major, three panels each ---------- */

    const byField = d3.group(rows, (d) => d.field, (d) => d.level);

    const fieldGroups = g
      .append("g")
      .attr("class", "series")
      .selectAll("g")
      .data(FIELDS)
      .join("g")
      .attr("class", "field");

    const panels = fieldGroups
      .selectAll("g")
      .data((f) =>
        LEVELS.map((level, i) => ({
          field: f,
          i,
          values: byField.get(f.name).get(level.name).slice().sort((a, b) => a.year - b.year),
        }))
      )
      .join("g");

    panels
      .append("path")
      .attr("class", "line")
      .attr("stroke", (d) => d.field.color)
      .attr("d", (d) => lineFor(d.i, mode)(d.values));

    panels
      .append("path")
      .attr("class", "area")
      .attr("fill", (d) => d.field.color)
      .attr("fill-opacity", CONFIG.areaOpacity)
      .attr("d", (d) => areaFor(d.i, mode)(d.values));

    /* ---------- Axes ---------- */

    LEVELS.forEach((level, i) => {
      g.append("g")
        .attr("class", "x axis")
        .attr("transform", `translate(0,${H})`)
        // Only the first panel gets year labels, as in the original, so that
        // "2010" and "1970" don't collide where two panels meet.
        .call(d3.axisBottom(x[i]).ticks(5).tickFormat(i === 0 ? d3.format("d") : () => ""))
        .append("text")
        .attr("class", "panel-label")
        .attr("x", (i + 1) * W)
        .attr("y", -6)
        .attr("text-anchor", "end")
        .attr("fill", "currentColor")
        .text(level.label);
    });

    const yAxisG = g.append("g").attr("class", "y axis").call(yAxis[mode]);

    const yLabel = g
      .append("text")
      .attr("class", "axis-label")
      .attr("transform", "rotate(-90)")
      .attr("y", 6)
      .attr("dy", ".71em")
      .attr("text-anchor", "end")
      .text(MODES[mode].axisLabel);

    /* ---------- Hover bars: shade the same year in all three panels ---------- */

    if (CONFIG.hoverBars) {
      const step = x[0](years[1]) - x[0](years[0]);
      const bars = g
        .append("g")
        .attr("class", "hover-bars")
        .selectAll("rect")
        .data(LEVELS.flatMap((_, i) => years.map((year) => ({ i, year }))))
        .join("rect")
        .attr("x", (d) => x[d.i](d.year) - step / 2)
        .attr("y", 0)
        .attr("width", step)
        .attr("height", H)
        .attr("fill", "#000")
        .attr("fill-opacity", 0)
        .on("pointerenter", (event, d) => highlightYear(d.year))
        .on("pointerleave", () => highlightYear(null));

      function highlightYear(year) {
        bars.attr("fill-opacity", (b) => (b.year === year ? CONFIG.hoverOpacity : 0));
      }
    }

    /* ---------- Reference lines (percent view only) ---------- */

    const reference = g.append("g").attr("class", "reference");
    const refLine = (pct, cls) =>
      reference
        .append("line")
        .attr("class", `ref ${cls}`)
        .attr("x1", 4)
        .attr("x2", W * LEVELS.length + 15)
        .attr("y1", y.percent(pct))
        .attr("y2", y.percent(pct));

    const fifty = refLine(50, "ref-50").attr("stroke-opacity", 0.3);
    refLine(25, "ref-quarter");
    refLine(75, "ref-quarter");
    const quarterLines = reference.selectAll(".ref-quarter").attr("stroke-opacity", 0);

    function updateReferenceLines() {
      const percentView = mode === "percent";
      const showQuarters = percentView && CONFIG.enhancedGrid && hidden.size >= 5;
      fifty.transition().duration(duration).attr("stroke-opacity", percentView ? 0.3 : 0);
      quarterLines.transition().duration(duration).attr("stroke-opacity", showQuarters ? 0.2 : 0);
    }

    /* ---------- Legend: click (or Enter/Space) a major to hide or show it ---------- */

    const legendItems = g
      .append("g")
      .attr("class", "legend")
      .attr("transform", `translate(${W * LEVELS.length + gap},20)`)
      .selectAll("g")
      .data(FIELDS)
      .join("g")
      .attr("class", "legend-item")
      .attr("transform", (_, k) => `translate(0,${k * 30})`)
      .attr("role", "button")
      .attr("tabindex", 0)
      .attr("aria-pressed", "true")
      .attr("aria-label", (f) => f.name)
      .on("click", (event, f) => toggleField(f))
      .on("keydown", (event, f) => onActivateKey(event, () => toggleField(f)));

    legendItems
      .append("rect")
      .attr("width", 20)
      .attr("height", 20)
      .attr("fill", (f) => f.color);

    legendItems
      .append("text")
      .attr("x", 25)
      .attr("y", 15)
      .attr("fill", (f) => f.color)
      .text((f) => f.label);

    function toggleField(f) {
      const hide = !hidden.has(f.name);
      if (hide) hidden.add(f.name);
      else hidden.delete(f.name);

      fieldGroups
        .filter((d) => d === f)
        .transition()
        .duration(duration)
        .attr("opacity", hide ? 0 : 1);

      legendItems
        .filter((d) => d === f)
        .attr("aria-pressed", String(!hide))
        .select("rect")
        .attr("fill", hide ? CONFIG.offColor : f.color);

      updateReferenceLines();
    }

    /* ---------- Percent / log-count switch under the chart ---------- */

    const modeX = {
      percent: W / 2 + 40 - 25,
      count: W / 2 + W + 40 + 25,
    };

    const modeItems = g
      .append("g")
      .attr("class", "modes")
      .attr("role", "radiogroup")
      .attr("aria-label", "What the y-axis shows")
      .selectAll("g")
      .data(Object.keys(MODES))
      .join("g")
      .attr("class", "mode-item")
      .attr("transform", (m) => `translate(${modeX[m]},${H + 40})`)
      .attr("role", "radio")
      .attr("tabindex", 0)
      .on("click", (event, m) => setMode(m))
      .on("keydown", (event, m) => onActivateKey(event, () => setMode(m)));

    modeItems.append("rect").attr("width", 20).attr("height", 20);
    modeItems
      .append("text")
      .attr("x", 25)
      .attr("y", 15)
      .text((m) => MODES[m].toggleLabel);

    function renderModeItems() {
      modeItems
        .attr("aria-checked", (m) => String(m === mode))
        .select("rect")
        .attr("fill", (m) => (m === mode ? "#000" : CONFIG.offColor));
    }

    function setMode(m) {
      if (m === mode) return;
      mode = m;
      const t = svg.transition().duration(duration);
      panels.select(".line").transition(t).attr("d", (d) => lineFor(d.i, mode)(d.values));
      panels.select(".area").transition(t).attr("d", (d) => areaFor(d.i, mode)(d.values));
      yAxisG.transition(t).call(yAxis[mode]);
      yLabel.text(MODES[mode].axisLabel);
      renderModeItems();
      updateReferenceLines();
    }

    function onActivateKey(event, action) {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        action();
      }
    }

    renderModeItems();
  }
})();
