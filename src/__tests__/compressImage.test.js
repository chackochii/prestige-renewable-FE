import { describe, expect, it } from "vitest";
import { KEEP_UNDER, MAX_SIDE, MIN_BYTES, QUALITIES, compressImage, fitWithin, isJpeg, judge } from "@/helpers/compressImage";

describe("which files are shrunk", () => {
  it("only JPEG photos", () => {
    expect(isJpeg({ type: "image/jpeg", name: "a.jpg" })).toBe(true);
    expect(isJpeg({ type: "", name: "IMG_0001.JPG" })).toBe(true);
    expect(isJpeg({ type: "image/png", name: "screenshot.png" })).toBe(false);
    expect(isJpeg({ type: "application/pdf", name: "bill.pdf" })).toBe(false);
    expect(isJpeg({ type: "image/heic", name: "IMG_0001.heic" })).toBe(false);
  });

  it("returns a PDF, a PNG, a HEIC photo and a small photo exactly as they came", async () => {
    const big = new Uint8Array(MIN_BYTES + 10);
    const files = [
      new File([big], "bill.pdf", { type: "application/pdf" }),
      new File([big], "screenshot.png", { type: "image/png" }),
      new File([big], "IMG_1.heic", { type: "image/heic" }),
      new File([new Uint8Array(1000)], "small.jpg", { type: "image/jpeg" }),
    ];
    for (const file of files) expect(await compressImage(file)).toBe(file);
  });

  it("gives the original back when the photo cannot be read", async () => {
    const broken = new File([new Uint8Array(MIN_BYTES + 10)], "broken.jpg", { type: "image/jpeg" });
    expect(await compressImage(broken)).toBe(broken);
  });
});

describe("the size a photo is redrawn at", () => {
  it("keeps every pixel of a normal 12-megapixel phone photo", () => {
    expect(fitWithin(4032, 3024)).toEqual({ width: 4032, height: 3024 });
    expect(fitWithin(3024, 4032)).toEqual({ width: 3024, height: 4032 });
  });

  it("brings a giant 48-megapixel photo down to the same detail, keeping its shape", () => {
    expect(fitWithin(8064, 6048)).toEqual({ width: MAX_SIDE, height: 3072 });
    expect(fitWithin(6048, 8064)).toEqual({ width: 3072, height: MAX_SIDE });
  });

  it("never makes a photo larger", () => {
    expect(fitWithin(2000, 1500)).toEqual({ width: 2000, height: 1500 });
    expect(fitWithin(MAX_SIDE, 100)).toEqual({ width: MAX_SIDE, height: 100 });
  });

  it("handles a thin strip", () => {
    expect(fitWithin(40960, 10)).toEqual({ width: MAX_SIDE, height: 1 });
  });
});

describe("what to do with the redrawn photo", () => {
  it("keeps it when it is clearly smaller", () => {
    expect(judge(4_000_000, 1_500_000)).toBe("keep");
    expect(judge(1000, 1000 * KEEP_UNDER)).toBe("keep");
  });

  it("sends the original when it is only a little smaller: a lower quality is not worth a few percent", () => {
    expect(judge(1000, 950)).toBe("stop");
    expect(judge(1000, 1000)).toBe("stop");
  });

  it("tries the lower quality when the redraw came out larger than the original (Safari's encoder)", () => {
    expect(judge(4_080_000, 4_120_000)).toBe("retry");
  });

  it("sends the original when the redraw failed or is empty", () => {
    expect(judge(1000, 0)).toBe("stop");
  });

  it("never goes below 0.7", () => {
    expect(QUALITIES).toEqual([0.85, 0.7]);
  });
});
