/*
 * Pipeline chart: for one academic year, each major's share of women at the bachelor's, master's and
 * doctorate levels. A line that slopes down loses women on the way up the degree ladder.
 *
 * js/chart.js starts it once the data has loaded (window.Pipeline.init) and passes in the data and the
 * majors chosen above the main chart, so the two charts always show the same majors.
 */
(function () {
  "use strict";

  window.Pipeline = { init };

  function init(ctx) {
    const { FIELDS, LEVELS, first, last, academicYear, percent, visibleFields } = ctx;

    const root = document.getElementById("pipeline");
    if (!root) return;
    const chartEl = document.getElementById("pipeline-chart");
    const slider = document.getElementById("pipeline-year");
    const yearOut = document.getElementById("pipeline-year-label");
    const prevButton = document.getElementById("pipeline-prev");
    const nextButton = document.getElementById("pipeline-next");
    const playButton = document.getElementById("pipeline-play");
    const readout = document.getElementById("pipeline-readout");

    const MOVE = ctx.duration ? 300 : 0; // animation when the year or the majors change
    const PLAY_STEP = 450; // milliseconds per year while playing
    const TICKS = [0, 25, 50, 75, 100];
    const pct = (v) => v.toFixed(1) + "%";

    const state = { year: last, highlight: null, timer: null };

    // Width of the end-label column, measured for the widest "name 100%" label.
    const labelColumn = (() => {
      const c = document.createElement("canvas").getContext("2d");
      c.font = `${ctx.labelFont}px ${getComputedStyle(chartEl).fontFamily}`;
      return Math.ceil(d3.max(FIELDS, (f) => c.measureText(`${f.label} 100%`).width)) + 30;
    })();

    let L, svg, x, y, plot, linesG, labelsG, valuesG;
    let labelItems = [];
    let renderedWidth = 0;

    function layout(width) {
      const W = Math.min(width, 760);
      const left = 44;
      const top = 30;
      const plotW = W - left - labelColumn;
      const plotH = W < 500 ? 240 : 280;
      return { W, left, top, plotW, plotH, H: top + plotH + 14 };
    }

    /* ---------------------------------------------------------------- drawing */

    function render() {
      const width = Math.floor(chartEl.clientWidth);
      if (!width) return;
      renderedWidth = width;
      L = layout(width);

      d3.select(chartEl).select("svg").remove();
      svg = d3
        .select(chartEl)
        .append("svg")
        .attr("width", L.W)
        .attr("height", L.H)
        .attr("tabindex", 0)
        .attr("role", "group")
        .attr("aria-roledescription", "chart")
        .attr("aria-label", "Slope chart of women's share of degrees at each level for the chosen year. " +
          "Use the up and down arrow keys to pick out one major, and left and right to change the year.")
        .attr("aria-describedby", "pipeline-readout")
        .on("keydown", onKey)
        .on("blur", () => setHighlight(null));

      x = d3.scalePoint().domain(LEVELS.map((l, i) => i)).range([16, L.plotW]);
      y = d3.scaleLinear().domain([0, 100]).range([L.plotH, 0]);

      plot = svg.append("g").attr("transform", `translate(${L.left},${L.top})`);

      const grid = plot.append("g").attr("class", "grid");
      grid.selectAll("line").data(TICKS).join("line").attr("x1", 0).attr("x2", L.plotW).attr("y1", y).attr("y2", y);
      grid.selectAll("text").data(TICKS).join("text").attr("x", -6).attr("y", y).attr("dy", "0.32em").text((v) => v + "%");
      plot.append("line").attr("class", "ref-50").attr("x1", 0).attr("x2", L.plotW).attr("y1", y(50)).attr("y2", y(50));

      const columns = plot.append("g").attr("class", "pipeline-columns");
      columns.selectAll("line").data(LEVELS).join("line")
        .attr("x1", (l, i) => x(i)).attr("x2", (l, i) => x(i)).attr("y1", 0).attr("y2", L.plotH);
      const narrow = x.step() < 140; // full names need about 70px on each side of a column
      columns.selectAll("text").data(LEVELS).join("text")
        .attr("x", (l, i) => x(i))
        .attr("y", -12)
        .attr("text-anchor", (l, i) => (i === 0 ? "start" : i === LEVELS.length - 1 ? "end" : "middle"))
        .text((l) => (narrow ? l.short : l.name));

      linesG = plot.append("g").attr("class", "pipeline-lines");
      labelsG = plot.append("g").attr("class", "labels");
      valuesG = plot.append("g").attr("class", "pipeline-values");

      // One hit area over the plot and the label column: the pointer picks out the nearest line.
      plot.append("rect")
        .attr("class", "overlay pipeline-overlay")
        .attr("x", -8)
        .attr("y", -4)
        .attr("width", L.plotW + labelColumn + 8)
        .attr("height", L.plotH + 8)
        .on("pointerdown pointermove", onPointer)
        .on("pointerleave", (event) => {
          if (event.pointerType !== "touch") setHighlight(null);
        });

      update(0);
    }

    function rowsFor(year) {
      return visibleFields().map((f) => ({ f, values: LEVELS.map((l, i) => percent(f, i, year)) }));
    }

    function update(duration) {
      const rows = rowsFor(state.year);
      if (state.highlight && !rows.some((r) => r.f.name === state.highlight)) state.highlight = null;
      const t = (sel) => (duration ? sel.transition().duration(duration) : sel);
      const line = d3.line().x((v, i) => x(i)).y((v) => y(v));

      // Lines fading out are marked "exiting" so that a major turned straight back on gets a new line
      // rather than the one that is about to be removed.
      const groups = linesG
        .selectAll("g.pl:not(.exiting)")
        .data(rows, (r) => r.f.name)
        .join(
          (enter) => {
            const g = enter.append("g").attr("class", "pl");
            g.append("path").attr("stroke", (r) => r.f.color).attr("d", (r) => line(r.values));
            LEVELS.forEach(() => g.append("circle").attr("r", 4).attr("fill", (r) => r.f.color));
            return g;
          },
          (updateSel) => updateSel,
          (exit) => exit.classed("exiting", true).transition().duration(duration).attr("opacity", 0).remove()
        );

      t(groups.select("path")).attr("d", (r) => line(r.values));
      const circles = groups.selectAll("circle").data((r) => r.values.map((v, i) => ({ v, i })));
      t(circles).attr("cx", (c) => x(c.i)).attr("cy", (c) => y(c.v));

      drawLabels(rows, duration);
      drawHighlight();
    }

    // End labels: name and doctorate share, spread apart where lines end close together,
    // with a short connector in the line's color.
    function drawLabels(rows, duration) {
      const top = LEVELS.length - 1; // the doctorate column
      const items = rows.map((r) => ({ f: r.f, value: r.values[top], yEnd: y(r.values[top]) }));
      items.sort((a, b) => a.yEnd - b.yEnd);
      const gap = ctx.labelGap;
      items.forEach((d, i) => (d.yLabel = i ? Math.max(d.yEnd, items[i - 1].yLabel + gap) : d.yEnd));
      for (let i = items.length - 1; i >= 0; i--) {
        const limit = i === items.length - 1 ? L.plotH + 4 : items[i + 1].yLabel - gap;
        items[i].yLabel = Math.min(items[i].yLabel, limit);
      }
      items.forEach((d, i) => (d.yLabel = Math.max(d.yLabel, i ? items[i - 1].yLabel + gap : -4)));
      labelItems = items;

      const x0 = L.plotW;
      const leader = (d) => `M${x0 + 5},${d.yEnd}L${x0 + 12},${d.yLabel}H${x0 + 20}`;
      const sel = labelsG
        .selectAll("g.label")
        .data(items, (d) => d.f.name)
        .join(
          (enter) => {
            const g = enter.append("g").attr("class", "label");
            g.append("path").attr("class", "leader").attr("stroke", (d) => d.f.color).attr("d", leader);
            const text = g.append("text").attr("class", "label-text").attr("dy", "0.32em")
              .attr("x", x0 + 24).attr("y", (d) => d.yLabel);
            text.append("tspan").attr("class", "label-name").text((d) => d.f.label);
            text.append("tspan").attr("class", "label-value");
            return g;
          },
          (updateSel) => updateSel,
          (exit) => exit.remove()
        );
      sel.select(".label-value").text((d) => ` ${Math.round(d.value)}%`);
      const t = (s) => (duration ? s.transition().duration(duration) : s);
      t(sel.select(".leader")).attr("d", leader);
      t(sel.select(".label-text")).attr("y", (d) => d.yLabel);
    }

    // The picked-out line stays solid with its three values; the others fade back.
    function drawHighlight() {
      const h = state.highlight;
      linesG.selectAll("g.pl:not(.exiting)").attr("opacity", (r) => (!h || r.f.name === h ? 1 : 0.18));
      if (h) linesG.selectAll("g.pl:not(.exiting)").filter((r) => r.f.name === h).raise();
      labelsG.selectAll("g.label").attr("opacity", (d) => (!h || d.f.name === h ? 1 : 0.35));

      const f = h ? FIELDS.find((field) => field.name === h) : null;
      const values = f ? LEVELS.map((l, i) => ({ i, v: percent(f, i, state.year) })) : [];
      const lastIndex = LEVELS.length - 1;
      valuesG
        .selectAll("text")
        .data(values)
        .join("text")
        .attr("x", (d) => x(d.i))
        .attr("y", (d) => (y(d.v) < 18 ? y(d.v) + 20 : y(d.v) - 10))
        .attr("text-anchor", (d) => (d.i === 0 ? "start" : d.i === lastIndex ? "end" : "middle"))
        .text((d) => pct(d.v));

      renderReadout();
    }

    function renderReadout() {
      const ay = academicYear(state.year);
      const rows = rowsFor(state.year);
      if (!rows.length) {
        readout.textContent = "Every major is hidden. Turn one on above the main chart to see it here.";
        return;
      }
      const picked = rows.find((r) => r.f.name === state.highlight) || (rows.length === 1 ? rows[0] : null);
      if (picked) {
        const [b, m, d] = picked.values;
        const diff = d - b;
        readout.textContent =
          `${picked.f.name}, ${ay}: women earned ${pct(b)} of bachelor's degrees, ${pct(m)} of master's degrees ` +
          `and ${pct(d)} of doctorates, ` +
          (Math.abs(diff) < 0.05
            ? "the same share at both ends."
            : `${Math.abs(diff).toFixed(1)} points ${diff < 0 ? "lower" : "higher"} at the doctorate than at the bachelor's.`);
        return;
      }
      const changes = rows.map((r) => ({ f: r.f, b: r.values[0], d: r.values[r.values.length - 1] }));
      changes.forEach((c) => (c.diff = c.d - c.b));
      const drop = changes.reduce((a, c) => (c.diff < a.diff ? c : a));
      const rise = changes.reduce((a, c) => (c.diff > a.diff ? c : a));
      const fromTo = (c) => `${c.f.name} (${pct(c.b)} to ${pct(c.d)})`;
      let text = `In ${ay}, `;
      if (drop.diff < 0 && rise.diff > 0) {
        text += `women's share fell most between the bachelor's and the doctorate in ${fromTo(drop)} ` +
          `and rose most in ${fromTo(rise)}.`;
      } else if (drop.diff < 0) {
        text += `women's share was lower at the doctorate than at the bachelor's in every major shown. ` +
          `The biggest drop was in ${fromTo(drop)}.`;
      } else {
        text += `women's share was at least as high at the doctorate as at the bachelor's in every major shown. ` +
          `It rose most in ${fromTo(rise)}.`;
      }
      readout.textContent = text + " Point at a line for its numbers.";
    }

    function setHighlight(name) {
      if (name === state.highlight) return;
      state.highlight = name;
      drawHighlight();
    }

    /* ---------------------------------------------------------------- pointer and keyboard */

    function onPointer(event) {
      const [mx, my] = d3.pointer(event, plot.node());
      const rows = rowsFor(state.year);
      let best = null;
      let bestDistance = Infinity;
      if (mx > L.plotW + 4) {
        // Over the label column: the nearest label.
        for (const item of labelItems) {
          const distance = Math.abs(item.yLabel - my);
          if (distance < bestDistance) [best, bestDistance] = [item.f.name, distance];
        }
        setHighlight(bestDistance <= ctx.labelGap ? best : null);
        return;
      }
      // Over the plot: the line nearest the pointer, measured straight up or down.
      const columns = LEVELS.map((l, i) => x(i));
      for (const r of rows) {
        let value;
        if (mx <= columns[0]) value = r.values[0];
        else if (mx >= columns[columns.length - 1]) value = r.values[r.values.length - 1];
        else {
          const i = columns.findIndex((cx, k) => mx >= cx && mx <= columns[k + 1]);
          const t = (mx - columns[i]) / (columns[i + 1] - columns[i]);
          value = r.values[i] + (r.values[i + 1] - r.values[i]) * t;
        }
        const distance = Math.abs(y(value) - my);
        if (distance < bestDistance) [best, bestDistance] = [r.f.name, distance];
      }
      setHighlight(bestDistance <= 18 ? best : null);
    }

    function onKey(event) {
      const order = labelItems.map((d) => d.f.name); // top to bottom, as the labels read
      const i = order.indexOf(state.highlight);
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        if (!order.length) return;
        event.preventDefault();
        const step = event.key === "ArrowDown" ? 1 : -1;
        const next = i < 0 ? (step > 0 ? 0 : order.length - 1) : (i + step + order.length) % order.length;
        setHighlight(order[next]);
      } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        stopPlay();
        setYear(state.year + (event.key === "ArrowRight" ? 1 : -1), MOVE);
      } else if (event.key === "Escape") {
        setHighlight(null);
      }
    }

    /* ---------------------------------------------------------------- year controls */

    slider.min = first;
    slider.max = last;

    function setYear(year, duration) {
      year = Math.max(first, Math.min(last, year));
      const changed = year !== state.year;
      state.year = year;
      slider.value = year;
      slider.setAttribute("aria-valuetext", academicYear(year));
      yearOut.textContent = academicYear(year);
      prevButton.disabled = year === first;
      nextButton.disabled = year === last;
      if (changed && svg) update(duration);
    }

    function play() {
      if (state.year >= last) setYear(first, 0);
      state.timer = setInterval(() => {
        if (state.year >= last) stopPlay();
        else setYear(state.year + 1, ctx.duration ? PLAY_STEP * 0.8 : 0);
      }, PLAY_STEP);
      playButton.textContent = "Pause";
      playButton.setAttribute("aria-pressed", "true");
    }

    function stopPlay() {
      if (state.timer == null) return;
      clearInterval(state.timer);
      state.timer = null;
      playButton.textContent = "Play";
      playButton.setAttribute("aria-pressed", "false");
    }

    slider.addEventListener("input", () => {
      stopPlay();
      setYear(+slider.value, ctx.duration ? 150 : 0);
    });
    prevButton.addEventListener("click", () => {
      stopPlay();
      setYear(state.year - 1, MOVE);
    });
    nextButton.addEventListener("click", () => {
      stopPlay();
      setYear(state.year + 1, MOVE);
    });
    playButton.addEventListener("click", () => (state.timer == null ? play() : stopPlay()));

    // Follow the major buttons above the main chart.
    ctx.onFieldsChange(() => {
      if (svg) update(MOVE);
    });

    // Buttons in the trends panel under this chart: data-pipeline-year sets the year and
    // data-pipeline-pick picks out a major.
    const storyButtons = Array.from(root.querySelectorAll("button[data-pipeline-year]"));
    for (const button of storyButtons) {
      button.addEventListener("click", () => {
        stopPlay();
        setYear(+button.dataset.pipelineYear, MOVE);
        state.highlight = button.dataset.pipelinePick || null;
        drawHighlight();
        storyButtons.forEach((b) => b.classList.toggle("is-active", b === button));
      });
    }

    setYear(last, 0);
    render();

    let frame = 0;
    new ResizeObserver(() => {
      if (Math.floor(chartEl.clientWidth) === renderedWidth) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(render);
    }).observe(chartEl);
  }
})();
