import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

test("public pages do not require Shopify login", () => {
  for (const file of ["privacidad.jsx", "soporte.jsx", "condiciones.jsx", "tratamiento-datos.jsx"]) {
    const source = fs.readFileSync(new URL(`../app/routes/${file}`, import.meta.url), "utf8");
    assert.equal(source.includes("authenticate.admin"), false);
    assert.equal(source.includes("LEGAL_EMAIL"), true);
    assert.equal(source.includes("PENDIENTE"), false);
    assert.equal(source.includes("no constan"), false);
  }

  const legal = fs.readFileSync(new URL("../app/legal.js", import.meta.url), "utf8");
  assert.match(legal, /LEGAL_NAME = "Reduncle"/);
  assert.match(legal, /LEGAL_EMAIL = "sergio@reduncle.es"/);
});

test("privacy page states address data is not stored or logged", () => {
  const source = fs.readFileSync(new URL("../app/routes/privacidad.jsx", import.meta.url), "utf8");
  assert.match(source, /solo el país y la provincia/);
  assert.match(source, /dirección IP/);
  assert.match(source, /no los guarda/);
  assert.match(source, /no los incluye en los registros/);
  assert.match(source, /\/tratamiento-datos/);
});

test("data processing page explains data use without inventing legal identity", () => {
  const source = fs.readFileSync(new URL("../app/routes/tratamiento-datos.jsx", import.meta.url), "utf8");
  assert.match(source, /Qué datos/);
  assert.match(source, /Para qué/);
  assert.match(source, /Conservación/);
  assert.match(source, /Medidas/);
  assert.match(source, /Proveedores/);
  assert.match(source, /Borrado/);
  assert.match(source, /solo el país y la provincia/);
  assert.equal(source.includes("authenticate.admin"), false);
});
