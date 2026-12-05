/* ==========================================================================
   Keyboard Shortcuts & Search UX Enhancements
   Adds Cmd+K / Ctrl+K shortcut hint and reliable modal focus.
   ========================================================================== */

(function () {
  "use strict";

  var isMac =
    typeof navigator !== "undefined" &&
    /Mac|iPod|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || "");

  function injectShortcutHint() {
    var form = document.querySelector(".md-search__form");
    if (!form || form.querySelector(".ck-kbd-hint")) {
      return;
    }
    var hint = document.createElement("kbd");
    hint.className = "ck-kbd-hint";
    hint.setAttribute("aria-hidden", "true");
    hint.textContent = isMac ? "⌘K" : "Ctrl K";
    form.appendChild(hint);
  }

  function openSearch() {
    var toggle = document.querySelector('[data-md-toggle="search"]');
    var input = document.querySelector(".md-search__input");
    if (toggle && !toggle.checked) {
      toggle.checked = true;
      toggle.dispatchEvent(new Event("change", { bubbles: true }));
    }
    if (input) {
      requestAnimationFrame(function () {
        input.focus();
        input.select();
      });
    }
  }

  function isEditableTarget(el) {
    if (!el) return false;
    var tag = el.tagName;
    return (
      tag === "INPUT" ||
      tag === "TEXTAREA" ||
      tag === "SELECT" ||
      el.isContentEditable
    );
  }

  document.addEventListener("keydown", function (event) {
    var key = (event.key || "").toLowerCase();
    if ((event.metaKey || event.ctrlKey) && key === "k") {
      event.preventDefault();
      openSearch();
      return;
    }
    if (key === "/" && !event.metaKey && !event.ctrlKey && !event.altKey) {
      if (!isEditableTarget(document.activeElement)) {
        event.preventDefault();
        openSearch();
      }
    }
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", injectShortcutHint);
  } else {
    injectShortcutHint();
  }

  if (typeof window.document$ !== "undefined") {
    window.document$.subscribe(injectShortcutHint);
  }
})();
