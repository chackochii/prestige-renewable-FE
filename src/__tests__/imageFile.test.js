import { describe, expect, it } from "vitest";
import { isHeicFile, isImageFile } from "@/helpers/imageFile";

describe("isImageFile", () => {
  it("opens photos in the viewer", () => {
    expect(isImageFile({ mime: "image/jpeg" })).toBe(true);
    expect(isImageFile({ name: "site.PNG" })).toBe(true);
  });
  it("leaves PDFs and documents to open in a tab", () => {
    expect(isImageFile({ mime: "application/pdf", name: "ccew.pdf" })).toBe(false);
    expect(isImageFile({ name: "quote.docx" })).toBe(false);
    expect(isImageFile(null)).toBe(false);
  });
  it("does not try to show HEIC, which browsers cannot draw", () => {
    expect(isImageFile({ mime: "image/heic" })).toBe(false);
  });
});

describe("isHeicFile", () => {
  it("spots iPhone photos by type or by name", () => {
    expect(isHeicFile({ mime: "image/heic" })).toBe(true);
    expect(isHeicFile({ filename: "IMG_0001.HEIF" })).toBe(true);
    expect(isHeicFile({ filename: "photo.jpg" })).toBe(false);
  });
});
