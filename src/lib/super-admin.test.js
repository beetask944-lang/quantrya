import { expect, test } from "bun:test";
import {
  LEGACY_SUPER_ADMIN_EMAILS,
  SUPER_ADMIN_EMAIL,
  isSuperAdmin,
  migrateSuperAdminIdentity,
} from "./super-admin";

test("the super admin signs in with the current address", () => {
  expect(SUPER_ADMIN_EMAIL).toBe("admin@quantyra.com");
  expect(isSuperAdmin("admin@quantyra.com")).toBe(true);
  expect(isSuperAdmin("  ADMIN@Quantyra.com  ")).toBe(true);
});

test("the previous super admin address stays protected", () => {
  expect(LEGACY_SUPER_ADMIN_EMAILS).toContain("quantyra@admin");
  expect(isSuperAdmin("quantyra@admin")).toBe(true);
});

test("ordinary accounts are never treated as the super admin", () => {
  expect(isSuperAdmin("someone@example.com")).toBe(false);
  expect(isSuperAdmin("")).toBe(false);
  expect(isSuperAdmin(null)).toBe(false);
  expect(isSuperAdmin(undefined)).toBe(false);
});

test("a stored legacy super admin becomes the current address with the current password", () => {
  const list = [
    { email: "user@example.com", password: "userpass" },
    { email: "quantyra@admin", password: "Admin1234" },
  ];
  expect(migrateSuperAdminIdentity(list, "Newpass1#")).toEqual([
    { email: "user@example.com", password: "userpass" },
    { email: "admin@quantyra.com", password: "Newpass1#" },
  ]);
});

test("a legacy copy and a current copy collapse into one protected record", () => {
  const list = [
    { email: "quantyra@admin", password: "Admin1234" },
    { email: "admin@quantyra.com", password: "Old12345" },
    { email: "other@example.com", password: "otherpass" },
  ];
  const migrated = migrateSuperAdminIdentity(list, "Newpass1#");
  expect(migrated.map(a => a.email)).toEqual(["admin@quantyra.com", "other@example.com"]);
  expect(migrated[0].password).toBe("Newpass1#");
});

test("the current address is re-stamped with the current password", () => {
  const migrated = migrateSuperAdminIdentity(
    [{ email: "admin@quantyra.com", password: "Stale1234" }],
    "Newpass1#",
  );
  expect(migrated).toEqual([{ email: "admin@quantyra.com", password: "Newpass1#" }]);
});
