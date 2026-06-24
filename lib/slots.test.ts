import { describe, expect, it } from "vitest";
import {
  generateSlotsFromRange,
  shortSlotId,
  tallySlots,
  topBestSlots,
  type Response,
  type Slot,
} from "./slots";

describe("shortSlotId", () => {
  it("returns 4-char id", () => {
    expect(shortSlotId(1)).toHaveLength(4);
    expect(shortSlotId(99)).toHaveLength(4);
  });
});

describe("generateSlotsFromRange", () => {
  it("generates 60-min slots in a 19-22 window with 30-min step over 1 day", () => {
    const slots = generateSlotsFromRange({
      dateFrom: "2026-07-01",
      dateTo: "2026-07-01",
      timeWindow: { start: "19:00", end: "22:00" },
      stepMin: 30,
      durationMin: 60,
      timezone: "Asia/Seoul",
    });
    expect(slots).toHaveLength(5);
    expect(slots[0].start).toBe("2026-07-01T10:00:00.000Z");
    expect(slots[0].end).toBe("2026-07-01T11:00:00.000Z");
    expect(slots[4].start).toBe("2026-07-01T12:00:00.000Z");
  });

  it("respects weekdaysOnly", () => {
    const slots = generateSlotsFromRange({
      dateFrom: "2026-07-04",
      dateTo: "2026-07-05",
      timeWindow: { start: "19:00", end: "20:00" },
      stepMin: 60,
      durationMin: 60,
      timezone: "Asia/Seoul",
      weekdaysOnly: true,
    });
    expect(slots).toHaveLength(0);
  });

  it("caps at 50 slots", () => {
    const slots = generateSlotsFromRange({
      dateFrom: "2026-07-01",
      dateTo: "2026-07-31",
      timeWindow: { start: "09:00", end: "22:00" },
      stepMin: 30,
      durationMin: 30,
      timezone: "Asia/Seoul",
    });
    expect(slots.length).toBeLessThanOrEqual(50);
  });

  it("throws if dateFrom > dateTo", () => {
    expect(() =>
      generateSlotsFromRange({
        dateFrom: "2026-07-10",
        dateTo: "2026-07-01",
        timeWindow: { start: "19:00", end: "22:00" },
        durationMin: 60,
        timezone: "Asia/Seoul",
      }),
    ).toThrow();
  });

  it("throws if timeWindow inverted", () => {
    expect(() =>
      generateSlotsFromRange({
        dateFrom: "2026-07-01",
        dateTo: "2026-07-01",
        timeWindow: { start: "22:00", end: "19:00" },
        durationMin: 60,
        timezone: "Asia/Seoul",
      }),
    ).toThrow();
  });
});

const slots: Slot[] = [
  { id: "aaaa", start: "2026-07-01T10:00:00.000Z", end: "2026-07-01T11:00:00.000Z" },
  { id: "bbbb", start: "2026-07-01T11:00:00.000Z", end: "2026-07-01T12:00:00.000Z" },
  { id: "cccc", start: "2026-07-02T10:00:00.000Z", end: "2026-07-02T11:00:00.000Z" },
];

const responses: Response[] = [
  { participantName: "동현", availableSlotIds: ["aaaa", "bbbb"], submittedAt: "2026-06-24T00:00:00.000Z" },
  { participantName: "스카", availableSlotIds: ["aaaa", "cccc"], submittedAt: "2026-06-24T00:01:00.000Z" },
  { participantName: "광우", availableSlotIds: ["aaaa"], submittedAt: "2026-06-24T00:02:00.000Z" },
];

describe("tallySlots", () => {
  it("counts available and unavailable per slot", () => {
    const t = tallySlots(slots, responses);
    expect(t[0].availableCount).toBe(3);
    expect(t[0].availableNames).toEqual(["동현", "스카", "광우"]);
    expect(t[1].availableCount).toBe(1);
    expect(t[1].unavailableNames.sort()).toEqual(["광우", "스카"]);
  });
});

describe("topBestSlots", () => {
  it("returns highest-available first then earliest start", () => {
    const t = tallySlots(slots, responses);
    const top = topBestSlots(t, 2);
    expect(top.map((s) => s.slot.id)).toEqual(["aaaa", "bbbb"]);
  });

  it("filters out slots with 0 available", () => {
    const t = tallySlots(slots, [
      { participantName: "동현", availableSlotIds: [], submittedAt: "2026-06-24T00:00:00.000Z" },
    ]);
    expect(topBestSlots(t, 3)).toHaveLength(0);
  });
});
