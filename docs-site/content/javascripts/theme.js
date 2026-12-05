/* ==========================================================================
   Chakshu Theme & Mermaid Synchronization
   Works seamlessly with Material's 3-way (System / Light / Dark) palette
   and navigation.instant page transitions.
   ========================================================================== */

(function () {
  "use strict";

  function currentScheme() {
    return document.body.getAttribute("data-md-color-scheme") === "slate"
      ? "dark"
      : "light";
  }

  function mermaidThemeConfig(mode) {
    if (mode === "dark") {
      return {
        theme: "base",
        themeVariables: {
          darkMode: true,
          background: "#111827",
          primaryColor: "#0f172a",
          primaryTextColor: "#f3f4f6",
          primaryBorderColor: "#38bdf8",
          lineColor: "#64748b",
          secondaryColor: "#172033",
          tertiaryColor: "#090d16",
          fontFamily:
            '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        },
      };
    }
    return {
      theme: "base",
      themeVariables: {
        darkMode: false,
        background: "#ffffff",
        primaryColor: "#f1f5f9",
        primaryTextColor: "#0f172a",
        primaryBorderColor: "#0284c7",
        lineColor: "#64748b",
        secondaryColor: "#f8fafc",
        tertiaryColor: "#e2e8f0",
        fontFamily:
          '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      },
    };
  }

  function syncMermaidTheme() {
    if (typeof window.mermaid === "undefined") {
      return;
    }
    var cfg = mermaidThemeConfig(currentScheme());
    try {
      window.mermaid.initialize(Object.assign({ startOnLoad: false }, cfg));
    } catch (_) {
      // Ignore if mermaid version differs
    }
  }

  var observer = new MutationObserver(function (mutations) {
    for (var i = 0; i < mutations.length; i++) {
      if (mutations[i].attributeName === "data-md-color-scheme") {
        syncMermaidTheme();
        break;
      }
    }
  });

  if (document.body) {
    observer.observe(document.body, { attributes: true });
    syncMermaidTheme();
  }

  if (typeof window.document$ !== "undefined") {
    window.document$.subscribe(function () {
      syncMermaidTheme();
    });
  }
})();
