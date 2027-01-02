(function () {
  var CACHE_KEY = "reduncle-theme-prices";
  var RATE_KEY = "reduncle-theme-rates";
  var running = false;
  var queued = false;

  function readConfig() {
    var node = document.getElementById("reduncle-theme-prices-config");
    if (!node) return null;
    try {
      return JSON.parse(node.textContent || "{}");
    } catch (error) {
      return null;
    }
  }

  function readCache(key) {
    try {
      var raw = sessionStorage.getItem(key);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || parsed.expires < Date.now()) return null;
      return parsed.value;
    } catch (error) {
      return null;
    }
  }

  function writeCache(key, value, ttl) {
    try {
      sessionStorage.setItem(key, JSON.stringify({ value: value, expires: Date.now() + ttl }));
    } catch (error) {}
  }

  function roundMoney(value) {
    return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
  }

  function netFromGross(gross, rate) {
    var amount = Number(gross);
    var vatRate = Number(rate);
    if (!isFinite(amount) || amount <= 0) return amount;
    if (!isFinite(vatRate) || vatRate <= 0) return amount;
    return roundMoney(amount / (1 + vatRate / 100));
  }

  function parseMoney(text) {
    var source = String(text || "");
    var match = source.match(/-?\d{1,3}(?:[.\s]\d{3})*(?:[.,]\d{2})|-?\d+(?:[.,]\d{2})|-?\d+/);
    if (!match) return null;
    var raw = match[0].replace(/\s/g, "");
    var normalized = raw;
    if (raw.indexOf(",") >= 0 && raw.indexOf(".") >= 0) {
      normalized = raw.lastIndexOf(",") > raw.lastIndexOf(".")
        ? raw.replace(/\./g, "").replace(",", ".")
        : raw.replace(/,/g, "");
    } else if (raw.indexOf(",") >= 0) {
      normalized = raw.replace(",", ".");
    }
    var amount = Number(normalized);
    if (!isFinite(amount)) return null;
    return { amount: amount, raw: match[0] };
  }

  function formatMoneyLike(originalText, amount) {
    var parsed = parseMoney(originalText);
    if (!parsed) return originalText;
    var decimals = parsed.raw.indexOf(",") >= 0 || parsed.raw.indexOf(".") >= 0 ? 2 : 0;
    var formatted = amount.toFixed(decimals);
    var localized = parsed.raw.indexOf(",") >= 0 ? formatted.replace(".", ",") : formatted;
    return String(originalText).replace(parsed.raw, localized);
  }

  var SELECTORS = [
    ".price-item",
    ".price-item--regular",
    ".price-item--sale",
    ".cart-item__price .price-item",
    ".totals__total-value",
    "[data-product-price]",
    "[data-price]",
    ".price .money",
    "span.money"
  ];

  function productHandleFrom(node) {
    var current = node;
    while (current && current !== document.body) {
      if (current.getAttribute) {
        var handle = current.getAttribute("data-product-handle") || current.getAttribute("handle");
        if (handle) return handle;
      }
      if (current.tagName === "A" && current.getAttribute("href")) {
        var match = current.getAttribute("href").match(/\/products\/([^/?#]+)/);
        if (match) return match[1];
      }
      current = current.parentNode;
    }
    var pathMatch = String(location.pathname || "").match(/\/products\/([^/?#]+)/);
    return pathMatch ? pathMatch[1] : "";
  }

  function collectPriceNodes() {
    var found = [];
    SELECTORS.forEach(function (selector) {
      document.querySelectorAll(selector).forEach(function (node) {
        if (found.indexOf(node) === -1) found.push(node);
      });
    });
    return found;
  }

  function restorePrices() {
    document.querySelectorAll("[data-reduncle-gross]").forEach(function (node) {
      node.textContent = node.getAttribute("data-reduncle-gross");
      node.removeAttribute("data-reduncle-gross");
      node.removeAttribute("data-reduncle-net");
    });
  }

  function applyToNode(node, rate) {
    if (!node || node.children.length > 0 && !node.getAttribute("data-reduncle-gross")) {
      if (node && node.children.length > 0) return;
    }
    var current = node.textContent || "";
    var storedGross = node.getAttribute("data-reduncle-gross");
    var parsedCurrent = parseMoney(current);
    if (!parsedCurrent) return;

    var grossText = storedGross || current;
    var parsedGross = parseMoney(grossText);
    if (!parsedGross) return;

    if (storedGross && current === node.getAttribute("data-reduncle-net")) {
      return;
    }

    if (!storedGross || parsedCurrent.amount !== parseMoney(node.getAttribute("data-reduncle-net") || "").amount) {
      if (!storedGross || parsedCurrent.amount === parsedGross.amount) {
        grossText = storedGross || current;
      } else if (!storedGross) {
        grossText = current;
      } else if (parsedCurrent.amount !== parseMoney(node.getAttribute("data-reduncle-net") || "").amount) {
        grossText = current;
      }
    }

    parsedGross = parseMoney(grossText);
    if (!parsedGross) return;
    var net = netFromGross(parsedGross.amount, rate);
    var nextText = formatMoneyLike(grossText, net);
    node.setAttribute("data-reduncle-gross", grossText);
    node.setAttribute("data-reduncle-net", nextText);
    if (node.textContent !== nextText) {
      node.textContent = nextText;
    }
  }

  function fetchJson(url) {
    return fetch(url, { credentials: "same-origin" }).then(function (response) {
      if (!response.ok) throw new Error("proxy");
      return response.json();
    });
  }

  function locate(config) {
    var cached = readCache(CACHE_KEY + ":" + config.shop);
    if (cached) return Promise.resolve(cached);
    return fetchJson(config.proxy + "?intent=locate").then(function (data) {
      writeCache(CACHE_KEY + ":" + config.shop, data, 30 * 60 * 1000);
      return data;
    });
  }

  function loadRates(config, handles) {
    var cached = readCache(RATE_KEY + ":" + config.shop) || {};
    var missing = handles.filter(function (handle) {
      return handle && !cached[handle];
    });
    if (!missing.length) return Promise.resolve(cached);
    return fetchJson(config.proxy + "?intent=rates&handles=" + encodeURIComponent(missing.join(","))).then(function (data) {
      var rates = data.rates || {};
      Object.keys(rates).forEach(function (handle) {
        cached[handle] = rates[handle];
      });
      writeCache(RATE_KEY + ":" + config.shop, cached, 30 * 60 * 1000);
      return cached;
    });
  }

  function run() {
    var config = readConfig();
    if (!config || config.enabled !== true || config.pricesIncludeVat === false) {
      restorePrices();
      return;
    }
    if (running) {
      queued = true;
      return;
    }
    running = true;

    locate(config)
      .then(function (location) {
        if (!location || location.apply !== true) {
          restorePrices();
          return null;
        }
        var nodes = collectPriceNodes();
        var handles = [];
        nodes.forEach(function (node) {
          var handle = productHandleFrom(node);
          if (handle && handles.indexOf(handle) === -1) handles.push(handle);
        });
        return loadRates(config, handles).then(function (rates) {
          nodes.forEach(function (node) {
            var handle = productHandleFrom(node);
            var info = handle ? rates[handle] : null;
            if (info && info.excluded) return;
            var rate = info && info.vatRate ? info.vatRate : config.defaultVatRate || 21;
            applyToNode(node, rate);
          });
        });
      })
      .catch(function () {
        restorePrices();
      })
      .then(function () {
        running = false;
        if (queued) {
          queued = false;
          run();
        }
      });
  }

  function boot() {
    run();
    var observer = new MutationObserver(function () {
      run();
    });
    observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
    document.addEventListener("shopify:section:load", run);
    document.addEventListener("change", function (event) {
      if (event.target && (event.target.name === "id" || event.target.closest("variant-selects, variant-radios, .product-form"))) {
        setTimeout(run, 50);
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
