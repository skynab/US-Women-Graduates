/*
 * Trend notes under each chart: a collapsible panel (<details class="trend-notes">) that shows one
 * <article class="story"> at a time, with Previous / Next buttons.
 *
 * Each chart's own script handles the buttons inside its stories (they set the chart to show the
 * trend). When the reader moves to another story, the panel fires a "trend-change" event on its
 * .trend-carousel element, with { index, article } in event.detail.
 */
(function () {
  "use strict";

  for (const carousel of document.querySelectorAll(".trend-carousel")) setUp(carousel);

  function setUp(carousel) {
    const stories = Array.from(carousel.querySelectorAll(":scope > .story"));
    if (!stories.length) return;

    const summaryCount = carousel.closest("details")?.querySelector(".trend-count");
    if (summaryCount) summaryCount.textContent = `(${stories.length})`;

    const nav = document.createElement("div");
    nav.className = "trend-nav";
    const make = (label, aria) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = label;
      if (aria) b.setAttribute("aria-label", aria);
      return b;
    };
    const prev = make("\u2039 Previous", "Previous trend");
    const next = make("Next \u203a", "Next trend");
    const count = document.createElement("span");
    count.className = "trend-position";
    nav.append(prev, count, next);
    carousel.append(nav);

    let index = 0;
    function show(i, announce) {
      index = Math.max(0, Math.min(stories.length - 1, i));
      stories.forEach((story, k) => (story.hidden = k !== index));
      count.textContent = `${index + 1} of ${stories.length}`;
      prev.disabled = index === 0;
      next.disabled = index === stories.length - 1;
      if (announce) {
        carousel.dispatchEvent(new CustomEvent("trend-change", { detail: { index, article: stories[index] } }));
      }
    }
    prev.addEventListener("click", () => show(index - 1, true));
    next.addEventListener("click", () => show(index + 1, true));
    show(0, false);
  }
})();
