/*
 * Parity heatmap: one row per major, one column per academic year, one panel per degree level.
 * Each cell is colored by women's share of the degrees: blue for mostly men, red for mostly women,
 * neutral gray for close to even. It covers 18 majors: the 8 of the charts above (data/graduates.csv)
 * and 10 more whose tables have fewer years (data/more-fields.csv).
 */
(function () {
  "use strict";

  const el = document.getElementById("heatmap");
  const legendEl = document.getElementById("heatmap-legend");
  if (!el || !window.d3) return;

  const LEVELS = [
    { name: "Bachelor's", short: "Bach." },
    { name: "Master's", short: "Mast." },
    { name: "Doctorate", short: "Doct." },
  ];

  // Seven classes, symmetric around 50%: three blue steps, a neutral gray, three red steps.
  // Each red step matches the lightness of the blue step opposite it, so neither side looks louder.
  const BINS = [
    { below: 20, color: "#1b64be", label: "under 20%" },
    { below: 35, color: "#519ced", label: "20–35%" },
    { below: 45, color: "#9dc8f7", label: "35–45%" },
    { below: 55, color: "#efefef", label: "45–55%" },
    { below: 65, color: "#f6b7b2", label: "55–65%" },
    { below: 80, color: "#ec6560", label: "65–80%" },
    { below: Infinity, color: "#b42a2c", label: "80% or more" },
  ];
  const binOf = (share) => BINS.findIndex((b) => share < b.below);
  const describe = (share) =>
    share < 45 ? "more men than women" : share < 55 ? "close to even" : "more women than men";

  // Shorter names for narrow screens.
  const NARROW_LABEL = {
    "Computer Science": "Computer Sci",
    "Social sciences and history": "Social sci. & history",
    "Visual and performing arts": "Visual & perf. arts",
    "Public administration": "Public admin.",
    "Physical sciences": "Physical sci.",
    "Foreign languages": "Languages",
  };

  const WIDE_MIN = 900;
  const ROW_H = 16; // row pitch: a 14px cell and a 2px gap
  const CELL_H = 14;
  const GROUP_GAP = 8; // extra space under the All Majors row
  const TITLE_H = 24;
  const AXIS_H = 22;
  const PANEL_GAP = 18;

  const academicYear = (y) => `${y}\u2013${String((y + 1) % 100).padStart(2, "0")}`;
  const parse = (d) => ({ year: +d.year, field: d.field, level: d.level, total: +d.total, women: +d.women });

  renderLegend();

  Promise.all([d3.csv("data/graduates.csv", parse), d3.csv("data/more-fields.csv", parse)])
    .then(([main, extra]) => init(main.concat(extra)))
    .catch((err) => {
      console.error(err);
      el.textContent = "The heatmap's data could not be loaded.";
    });

  function renderLegend() {
    if (!legendEl) return;
    legendEl.textContent = "";
    const make = (tag, className, text) => {
      const node = document.createElement(tag);
      node.className = className;
      if (text) node.textContent = text;
      return node;
    };
    const item = (color, text, extraClass) => {
      const node = make("span", `heatmap-legend-item ${extraClass || ""}`);
      const swatch = make("span", "heatmap-swatch");
      if (color) swatch.style.backgroundColor = color;
      node.append(swatch, make("span", "", text));
      return node;
    };
    // "Mostly men ... Mostly women" over a strip of the seven classes, then the no-data key.
    const scale = make("div", "heatmap-legend-scale");
    const ends = make("div", "heatmap-legend-ends");
    ends.append(make("span", "", "\u2190 Mostly men"), make("span", "", "Mostly women \u2192"));
    const steps = make("div", "heatmap-legend-steps");
    BINS.forEach((bin) => steps.append(item(bin.color, bin.label)));
    scale.append(ends, steps);
    legendEl.append(scale, item(null, "no data", "heatmap-legend-none"));
  }

  function init(rows) {
    const years = Array.from(new Set(rows.map((d) => d.year))).sort(d3.ascending);
    const first = years[0];
    const last = years[years.length - 1];
    const cells = new Map(rows.map((d) => [`${d.field}|${d.level}|${d.year}`, d]));
    const cell = (field, li, year) => cells.get(`${field}|${LEVELS[li].name}|${year}`);
    const share = (d) => (d.women / d.total) * 100;
    const lastYearOf = d3.rollup(rows, (v) => d3.max(v, (d) => d.year), (d) => d.field);

    // All Majors first, then the rest by their latest share of bachelor's degrees, most women first.
    const latestBachelors = (field) => {
      for (let y = last; y >= first; y--) {
        const d = cell(field, 0, y);
        if (d) return share(d);
      }
      return 0;
    };
    const others = Array.from(new Set(rows.map((d) => d.field))).filter((f) => f !== "All Majors");
    others.sort((a, b) => latestBachelors(b) - latestBachelors(a));
    const fields = ["All Majors", ...others];

    // focus: { row, year, li } of the cell being read; rows: majors picked out by a trend button
    const state = { focus: null, rows: [] };
    const tip = d3.select(el).append("div").attr("class", "tooltip").attr("aria-hidden", "true").style("display", "none");

    let L, svg, panels;
    let renderedWidth = 0;

    function layout(width) {
      const wide = width >= WIDE_MIN;
      const c = document.createElement("canvas").getContext("2d");
      c.font = `12px ${getComputedStyle(el).fontFamily}`;
      const label = (f) => (wide ? f : NARROW_LABEL[f] || f);
      const labelW = Math.ceil(d3.max(fields, (f) => c.measureText(label(f)).width)) + 10;
      const gridH = fields.length * ROW_H + GROUP_GAP;
      const panelH = TITLE_H + gridH + AXIS_H;
      if (wide) {
        const panelW = (width - labelW - PANEL_GAP * (LEVELS.length - 1)) / LEVELS.length;
        return {
          wide, label, labelW, panelW, gridH,
          width, height: panelH,
          origin: (i) => ({ x: labelW + i * (panelW + PANEL_GAP), y: TITLE_H }),
        };
      }
      const panelW = width - labelW;
      return {
        wide, label, labelW, panelW, gridH,
        width, height: panelH * LEVELS.length + 12 * (LEVELS.length - 1),
        origin: (i) => ({ x: labelW, y: TITLE_H + i * (panelH + 12) }),
      };
    }

    const rowY = (r) => r * ROW_H + (r > 0 ? GROUP_GAP : 0);

    function render() {
      const width = Math.floor(el.clientWidth);
      if (!width) return;
      renderedWidth = width;
      L = layout(width);
      const cellW = L.panelW / years.length;
      const colX = (year) => Math.round((year - first) * cellW);
      const colW = (year) => Math.round((year - first + 1) * cellW) - colX(year);

      d3.select(el).select("svg").remove();
      svg = d3
        .select(el)
        .insert("svg", ".tooltip")
        .attr("width", L.width)
        .attr("height", L.height)
        .attr("tabindex", 0)
        .attr("role", "group")
        .attr("aria-roledescription", "heatmap")
        .attr("aria-label", "Heatmap of women's share of degrees by major and year, one panel per degree level. " +
          "Use the arrow keys to move between cells, Home and End for the first and last year, " +
          "and Page Up and Page Down to change the degree level.")
        // Keyboard focus only: a tap or click also focuses the chart, even on its blank margins.
        .on("focus", () => {
          if (svg.node().matches(":focus-visible")) showCell(state.focus || { row: 0, year: last, li: 0 });
        })
        .on("blur", hideCell)
        .on("keydown", onKey);

      const pattern = svg.append("defs").append("pattern")
        .attr("id", "heatmap-no-data")
        .attr("patternUnits", "userSpaceOnUse")
        .attr("width", 4)
        .attr("height", 4)
        .attr("patternTransform", "rotate(45)");
      pattern.append("rect").attr("width", 4).attr("height", 4).attr("fill", "#ffffff");
      pattern.append("line").attr("x1", 0).attr("y1", 0).attr("x2", 0).attr("y2", 4)
        .attr("stroke", "#cfcfcf").attr("stroke-width", 1.5);

      panels = svg
        .selectAll("g.hm-panel")
        .data(LEVELS.map((level, li) => ({ level, li })))
        .join("g")
        .attr("class", "hm-panel")
        .attr("transform", (p) => `translate(${L.origin(p.li).x},${L.origin(p.li).y})`);

      panels.each(function (p) {
        const g = d3.select(this);
        g.append("text").attr("class", "panel-title").attr("y", -9).text(p.level.name);

        // Row labels: left of the first panel when side by side, left of every panel when stacked.
        if (p.li === 0 || !L.wide) {
          g.append("g")
            .attr("class", "hm-labels")
            .selectAll("text")
            .data(fields)
            .join("text")
            .attr("x", -8)
            .attr("y", (f, r) => rowY(r) + CELL_H / 2)
            .attr("dy", "0.32em")
            .classed("is-total", (f) => f === "All Majors")
            .text(L.label);
        }

        const rowsG = g.append("g").attr("class", "hm-cells");
        fields.forEach((field, r) => {
          rowsG.append("g")
            .attr("transform", `translate(0,${rowY(r)})`)
            .selectAll("rect")
            .data(years)
            .join("rect")
            .attr("x", colX)
            .attr("width", colW)
            .attr("height", CELL_H)
            .attr("fill", (year) => {
              const d = cell(field, p.li, year);
              return d ? BINS[binOf(share(d))].color : "url(#heatmap-no-data)";
            });
        });

        // Year labels under each panel, at the middle of their column.
        const step = cellW * 10 >= 34 ? 10 : 20;
        g.append("g")
          .attr("class", "hm-axis")
          .attr("transform", `translate(0,${L.gridH + 14})`)
          .selectAll("text")
          .data(d3.range(first, last + 1, step))
          .join("text")
          .attr("x", (year) => colX(year) + colW(year) / 2)
          .attr("text-anchor", (year, i) => (i === 0 ? "start" : "middle"))
          .text((year) => year);

        g.append("rect").attr("class", "hm-cursor").attr("height", CELL_H + 2).style("display", "none");

        g.append("rect")
          .attr("class", "overlay hm-overlay")
          .attr("width", L.panelW)
          .attr("height", L.gridH)
          .on("pointerdown pointermove", (event) => {
            const [mx, my] = d3.pointer(event, this);
            const year = Math.max(first, Math.min(last, first + Math.floor(mx / cellW)));
            const row = rowAt(my);
            if (row == null) hideCell();
            else showCell({ row, year, li: p.li }, my);
          })
          .on("pointerleave", (event) => {
            if (event.pointerType !== "touch") hideCell();
          });
      });

      L.colX = colX;
      L.colW = colW;
      drawPickedRows();
      if (state.focus && document.activeElement === svg.node()) showCell(state.focus);
      else hideCell();
    }

    // Rows picked out by a trend button: an outline around the row in every panel, and a bold label.
    function drawPickedRows() {
      const picked = state.rows.map((name) => fields.indexOf(name)).filter((r) => r >= 0);
      panels.each(function () {
        d3.select(this)
          .selectAll("rect.hm-row-pick")
          .data(picked)
          .join((enter) => enter.insert("rect", ".hm-cursor").attr("class", "hm-row-pick"))
          .attr("x", -2)
          .attr("y", (r) => rowY(r) - 2)
          .attr("width", L.panelW + 4)
          .attr("height", CELL_H + 4);
      });
      panels.selectAll(".hm-labels text").classed("is-picked", (f) => state.rows.includes(f));
    }

    const storyButtons = Array.from(document.querySelectorAll("button[data-heatmap-rows]"));
    for (const button of storyButtons) {
      button.addEventListener("click", () => {
        const again = button.classList.contains("is-active");
        state.rows = again ? [] : button.dataset.heatmapRows.split(";").map((s) => s.trim()).filter(Boolean);
        storyButtons.forEach((b) => b.classList.toggle("is-active", !again && b === button));
        if (panels) drawPickedRows();
      });
    }

    function rowAt(my) {
      for (let r = 0; r < fields.length; r++) {
        if (my >= rowY(r) - 1 && my < rowY(r) + ROW_H + (r === 0 ? GROUP_GAP - 2 : 0)) return r;
      }
      return null;
    }

    /* ---------------------------------------------------------------- reading a cell */

    function showCell(at, pointerY) {
      state.focus = at;
      const field = fields[at.row];
      const d = cell(field, at.li, at.year);

      panels.select(".hm-cursor").style("display", "none");
      panels
        .filter((p) => p.li === at.li)
        .select(".hm-cursor")
        .style("display", null)
        .attr("x", L.colX(at.year) - 1)
        .attr("y", rowY(at.row) - 1)
        .attr("width", L.colW(at.year) + 2);
      panels.selectAll(".hm-labels text").classed("is-current", (f) => f === field);

      tip.selectAll("*").remove();
      const head = tip.append("div").attr("class", "tip-head");
      head.append("strong").text(field);
      head.append("span").text(` · ${LEVELS[at.li].name} · ${academicYear(at.year)}`);
      if (d) {
        const s = share(d);
        tip.append("div").attr("class", "tip-value").text(`${s.toFixed(1)}% women`);
        tip.append("div").attr("class", "tip-detail")
          .text(`${d3.format(",")(d.women)} of ${d3.format(",")(d.total)} degrees: ${describe(s)}`);
      } else {
        const end = lastYearOf.get(field);
        tip.append("div").attr("class", "tip-detail").text(
          end < at.year ? `No data: this major's NCES table ends in ${academicYear(end)}.` : "No data for this year."
        );
      }

      tip.style("display", null);
      const node = tip.node();
      const origin = L.origin(at.li);
      const cx = origin.x + L.colX(at.year) + L.colW(at.year) / 2;
      const cy = origin.y + (pointerY == null ? rowY(at.row) + CELL_H / 2 : pointerY);
      let left = cx + 14;
      if (left + node.offsetWidth > L.width) left = cx - 14 - node.offsetWidth;
      left = Math.max(0, left);
      const top = Math.max(0, Math.min(cy - node.offsetHeight - 10, L.height - node.offsetHeight));
      tip.style("left", `${left}px`).style("top", `${top}px`);
    }

    function hideCell() {
      if (!panels) return;
      panels.select(".hm-cursor").style("display", "none");
      panels.selectAll(".hm-labels text").classed("is-current", false);
      tip.style("display", "none");
    }

    closeOnTapOutside(el, ".overlay", hideCell);

    function onKey(event) {
      const at = { ...(state.focus || { row: 0, year: last, li: 0 }) };
      switch (event.key) {
        case "ArrowLeft": at.year = Math.max(first, at.year - 1); break;
        case "ArrowRight": at.year = Math.min(last, at.year + 1); break;
        case "ArrowUp": at.row = Math.max(0, at.row - 1); break;
        case "ArrowDown": at.row = Math.min(fields.length - 1, at.row + 1); break;
        case "Home": at.year = first; break;
        case "End": at.year = last; break;
        case "PageUp": at.li = Math.max(0, at.li - 1); break;
        case "PageDown": at.li = Math.min(LEVELS.length - 1, at.li + 1); break;
        case "Escape": hideCell(); return;
        default: return;
      }
      event.preventDefault();
      showCell(at);
    }

    render();
    let frame = 0;
    new ResizeObserver(() => {
      if (Math.floor(el.clientWidth) === renderedWidth) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(render);
    }).observe(el);
  }
})();
