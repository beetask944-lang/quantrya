import { test } from "node:test";
import assert from "node:assert/strict";
import { getCountries } from "libphonenumber-js";
import { PHONE_COUNTRIES, countryDialCode } from "./phone-countries.ts";

test("every country with a supported calling code is included with its name and code", () => {
  assert.equal(PHONE_COUNTRIES.length, 245);
  assert.deepEqual(PHONE_COUNTRIES.map(c => c.id).sort(), getCountries().sort());
  assert.equal(new Set(PHONE_COUNTRIES.map(c => c.id)).size, 245);
  for (const country of PHONE_COUNTRIES) {
    assert.ok(country.name.length > 2, country.id);
    assert.match(country.dial, /^\+\d{1,3}$/);
  }
});

test("worldwide countries and shared dialing codes retain independent country selections", () => {
  for (const [id, dial] of Object.entries({ US: "+1", CA: "+1", GB: "+44", KE: "+254", PH: "+63", AU: "+61", BR: "+55", CN: "+86", VA: "+39", PS: "+970", XK: "+383" })) {
    assert.equal(countryDialCode(id), dial);
  }
  assert.equal(PHONE_COUNTRIES.find(c => c.id === "CA")?.name, "Canada");
  assert.equal(PHONE_COUNTRIES.find(c => c.id === "FK")?.name, "Falkland Islands");
  assert.equal(countryDialCode("unknown"), undefined);
});