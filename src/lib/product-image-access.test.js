import { describe, expect, test } from "bun:test";
import { productImagePath, savedProductImageUrl } from "./product-image-access";

describe("persistent uploaded product photos", () => {
  test("saved photos use permanent access without an expiring token", () => {
    const reference = "storage:products/95d63eca-2a89-4476-87d8-dddacbefd03f.jpg";
    expect(savedProductImageUrl(reference)).toBe("/api/public/product-image?path=products%2F95d63eca-2a89-4476-87d8-dddacbefd03f.jpg");
    expect(productImagePath(reference)).toBe("products/95d63eca-2a89-4476-87d8-dddacbefd03f.jpg");
  });
  test("a replacement immediately has its own URL without changing another photo", () => {
    expect(savedProductImageUrl("storage:products/new-photo.png")).not.toBe(savedProductImageUrl("storage:products/original-photo.png"));
    expect(savedProductImageUrl("storage:products/original-photo.png")).toBe("/api/public/product-image?path=products%2Foriginal-photo.png");
  });
  test("access cannot escape the product upload folder", () => {
    expect(productImagePath("storage:products/../private.jpg")).toBeNull();
    expect(productImagePath("storage:receipts/private.jpg")).toBeNull();
  });
});