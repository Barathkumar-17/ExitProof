import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { localTime, Time } from "../../src/web/ui/local-time";

test("report times show the viewer's clock only where it differs from UTC", () => {
  const iso = "2027-01-01T08:13:00.000Z";
  assert.equal(localTime(iso, "Asia/Kolkata"), "13:43");
  assert.equal(localTime(iso, "UTC"), "");
});

test("the server renders UTC only, so the first browser render matches it", () => {
  const html = renderToStaticMarkup(createElement(Time, { iso: "2027-01-01T08:13:00.000Z" }));
  assert.match(html, /08:13 UTC/);
  assert.doesNotMatch(html, /your time/);
});
