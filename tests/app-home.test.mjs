import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { appHomePath, shouldOpenEmbeddedAppHome } from "../app/app-home.js";

test("embedded app home keeps Shopify query params", () => {
  assert.equal(appHomePath(""), "/app");
  assert.equal(appHomePath("shop=demo.myshopify.com&host=abc"), "/app?shop=demo.myshopify.com&host=abc");
});

test("Shopify admin and iframe visits open the app home instead of the public login page", () => {
  assert.equal(
    shouldOpenEmbeddedAppHome(new Request("https://reduncle-tax-zones.onrender.com/?shop=demo.myshopify.com")),
    true,
  );
  assert.equal(
    shouldOpenEmbeddedAppHome(new Request("https://reduncle-tax-zones.onrender.com/", {
      headers: { "sec-fetch-dest": "iframe" },
    })),
    true,
  );
  assert.equal(
    shouldOpenEmbeddedAppHome(new Request("https://reduncle-tax-zones.onrender.com/", {
      headers: { referer: "https://admin.shopify.com/store/demo/apps/reduncle-tax-zones" },
    })),
    true,
  );
  assert.equal(
    shouldOpenEmbeddedAppHome(new Request("https://reduncle-tax-zones.onrender.com/")),
    false,
  );
});

test("app nav marks Inicio as the home tab", () => {
  const nav = fs.readFileSync(new URL("../app/routes/app.jsx", import.meta.url), "utf8");
  const toml = fs.readFileSync(new URL("../shopify.app.toml", import.meta.url), "utf8");
  assert.match(nav, /href="\/app" rel="home">Inicio/);
  assert.match(toml, /application_url = "https:\/\/reduncle-tax-zones\.onrender\.com\/app"/);
});
