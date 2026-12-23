import { describe, expect, it } from "vitest";
import { isHeicFile, isImageFile, isPdfFile, viewKind } from "@/helpers/imageFile";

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

describe("isPdfFile", () => {
  it("spots a PDF by type or by name, whichever the list gives", () => {
    expect(isPdfFile({ mime: "application/pdf" })).toBe(true);
    expect(isPdfFile({ type: "application/pdf" })).toBe(true);
    expect(isPdfFile({ contentType: "application/pdf" })).toBe(true);
    expect(isPdfFile({ filename: "CCEW.PDF" })).toBe(true);
    expect(isPdfFile({ name: "bill.pdf" })).toBe(true);
  });
  it("does not take other files for a PDF", () => {
    expect(isPdfFile({ name: "quote.docx" })).toBe(false);
    expect(isPdfFile({ mime: "image/png" })).toBe(false);
    expect(isPdfFile({ name: "pdf-notes.txt" })).toBe(false);
    expect(isPdfFile(null)).toBe(false);
  });
});

describe("viewKind", () => {
  it("says how the viewer shows a file", () => {
    expect(viewKind({ mime: "image/jpeg" })).toBe("image");
    expect(viewKind({ name: "site.webp" })).toBe("image");
    expect(viewKind({ mime: "application/pdf" })).toBe("pdf");
    expect(viewKind({ filename: "swms.pdf" })).toBe("pdf");
  });
  it("leaves what a browser cannot draw to be downloaded", () => {
    expect(viewKind({ mime: "image/heic" })).toBe(null);
    expect(viewKind({ name: "quote.docx" })).toBe(null);
    expect(viewKind(undefined)).toBe(null);
  });
});
