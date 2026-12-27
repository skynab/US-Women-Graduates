/*
 * Closing the charts' popups by tapping elsewhere.
 *
 * With a mouse, a popup closes when the pointer leaves the chart. A finger "leaves" as soon as it
 * lifts, so after a touch the popup stays open to be read, and closes on the next tap outside the
 * part of the chart that opens it: a blank part of the page, the chart's own margins, or another
 * chart. Waiting for blur isn't enough, because tapping blank space on a phone often leaves the
 * focus where it was.
 */
(function () {
  "use strict";

  // el: the chart's element; hitSelector: the parts of it that open the popup; close: closes it.
  // pointerup, not pointerdown: a scroll ends in pointercancel, so scrolling keeps the popup.
  window.closeOnTapOutside = function (el, hitSelector, close) {
    document.addEventListener("pointerup", (event) => {
      const hit = event.target instanceof Element && event.target.closest(hitSelector);
      if (!hit || !el.contains(hit)) close();
    });
  };
})();
