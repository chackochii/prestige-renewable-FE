import { describe, expect, it } from "vitest";
import { CONSTRUCTION_TASKS, MAX_PHOTOS_PER_TASK, MIN_PHOTOS_PER_TASK, PHOTO_TASKS, completeGreenDeal, greenDealLocked, unapprovedPhotos } from "@/constants/constructionTasks";

const photos = (n, from, valid = true) => Array.from({ length: n }, (_, i) => ({ id: from + i, name: `p${from + i}.jpg`, size: 100, valid }));
const record = (make, extra = {}) => ({ tasks: { ...Object.fromEntries(PHOTO_TASKS.map((k, i) => [k, { photos: make(i * 100 + 1) }])), ...extra }, variations: [] });
const def = (key) => CONSTRUCTION_TASKS.find((d) => d.key === key);

describe("construction photos", () => {
  it("takes 10 to 20 photos on each of the four tasks", () => {
    expect(MIN_PHOTOS_PER_TASK).toBe(10);
    expect(MAX_PHOTOS_PER_TASK).toBe(20);
    const cleanup = def("cleanup");
    const ticked = { checked: { waste: true, swept: true, access: true, customer: true } };
    expect(cleanup.blocker({ ...ticked, photos: photos(9, 1) }, record(() => []))).toBe("Add 1 more photo (at least 10 needed).");
    expect(cleanup.blocker({ ...ticked, photos: photos(10, 1) }, record(() => []))).toBe("");
    expect(cleanup.blocker({ ...ticked, photos: photos(20, 1) }, record(() => []))).toBe("");
  });

  it("the Green Deal check needs 10 approved in each task, not every photo approved", () => {
    const gd = def("green_deal_photos");
    const mixed = record((from) => [...photos(10, from), ...photos(5, from + 50, false)]);
    expect(gd.blocker({ uploaded: true }, mixed)).toBe("");
    expect(gd.blocker({}, mixed)).toBe("Tick that the photos are uploaded.");
    const short = record((from) => [...photos(8, from), ...photos(4, from + 50, false)]);
    expect(gd.blocker({ uploaded: true }, short)).toBe("Installation: approve at least 2 more photo(s).");
    const few = record((from) => photos(6, from));
    expect(gd.blocker({ uploaded: true }, few)).toBe("Installation: add 4 more photo(s) first.");
  });

  it("completing the check takes the unapproved photos off and marks it done", () => {
    const r = record((from) => [...photos(10, from), ...photos(2, from + 50, false)], { extra_materials: { photos: photos(2, 900, false) } });
    expect(unapprovedPhotos(r.tasks)).toHaveLength(8); // extra materials are not part of the check
    const tasks = completeGreenDeal(r.tasks, "2026-12-29T00:00:00.000Z");
    expect(tasks.green_deal_photos).toMatchObject({ done: true, doneAt: "2026-12-29T00:00:00.000Z" });
    for (const k of PHOTO_TASKS) expect(tasks[k].photos.every((p) => p.valid)).toBe(true);
    expect(tasks.installation.photos).toHaveLength(10);
    expect(tasks.extra_materials.photos).toHaveLength(2);
    expect(unapprovedPhotos(tasks)).toHaveLength(0);
    expect(greenDealLocked(tasks)).toBe(true);
    expect(greenDealLocked(r.tasks)).toBe(false);
    // A task with nothing to take off is left as it was.
    const clean = record((from) => photos(10, from));
    expect(completeGreenDeal(clean.tasks).installation).toBe(clean.tasks.installation);
  });
});
