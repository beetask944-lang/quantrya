import { test } from "node:test";
import assert from "node:assert/strict";
import { GENERATED_TRADERS, communityCountry, communityIdentity } from "./community-identity.ts";

test("explicit country belongs only to its activity", () => {
  assert.deepEqual(communityIdentity({ trader: "Customer A", countryCode: "gb" }).country, { code: "GB", name: "United Kingdom" });
  assert.equal(communityIdentity({ trader: "Customer B" }).country, undefined);
});
test("manual names do not inherit generated identities", () => {
  assert.equal(communityIdentity({ trader: "Amani Mwangi", pinned: true }).country, undefined);
  assert.equal(communityIdentity({ trader: "Amani Mwangi", pinned: true }).portraitIndex, undefined);
});
test("existing generated feed keeps stable portraits and flags", () => {
  assert.equal(communityIdentity({ trader: "Hugo Martins" }).country?.code, "PT");
  assert.equal(communityIdentity({ trader: "Hugo Martins" }).portraitIndex, 13);
});
test("invalid codes do not produce misleading flags", () => {
  for (const code of ["12", "ZZ", "Kenya"]) assert.equal(communityCountry(code), undefined);
});
test("expanded community mostly represents the requested regions", () => {
  const countries = new Set(["JP", "KR", "CN", "IN", "PH", "VN", "TH", "ID", "SG", "MY", "US", "CA", "MX", "BR", "CO", "AR", "GB", "DE", "IT", "AU", "PT", "FR"]);
  assert.equal(GENERATED_TRADERS.length, 47);
  assert.ok(GENERATED_TRADERS.filter(t => countries.has(t.countryCode)).length > GENERATED_TRADERS.length / 2);
  for (const code of ["JP", "US", "BR", "GB", "AU"]) assert.ok(GENERATED_TRADERS.some(t => t.countryCode === code));
});
test("new profiles retain their own matching country and portrait", () => {
  for (const [trader, country, index] of [["Yuki Tanaka", "JP", 15], ["Emily Johnson", "US", 25], ["Rafael Silva", "BR", 28], ["Charlotte Hughes", "GB", 31], ["Oliver Wilson", "AU", 34]]) {
    const identity = communityIdentity({ trader });
    assert.equal(identity.country?.code, country);
    assert.equal(identity.portraitIndex, index);
  }
});
test("additional profiles belong only to North America, South America and Europe", () => {
  const additions = GENERATED_TRADERS.slice(35);
  const requestedCountries = new Set(["US", "CA", "MX", "CR", "BR", "AR", "CL", "PE", "ES", "DE", "FR", "SE"]);
  assert.equal(additions.length, 12);
  assert.equal(new Set(GENERATED_TRADERS.map(t => t.trader)).size, 47);
  for (const [offset, trader] of additions.entries()) {
    assert.ok(requestedCountries.has(trader.countryCode), trader.trader);
    const identity = communityIdentity(trader);
    assert.equal(identity.country?.code, trader.countryCode);
    assert.equal(identity.portraitIndex, 35 + offset);
  }
});