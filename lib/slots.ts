export type Slot = { id: string; start: string; end: string };

export type Response = {
  participantName: string;
  availableSlotIds: string[];
  note?: string;
  submittedAt: string;
};

export type SlotTally = {
  slot: Slot;
  availableNames: string[];
  unavailableNames: string[];
  availableCount: number;
};

const SHORT_ID_ALPHABET =
  "23456789abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ";

export function shortSlotId(seed: number): string {
  let n = seed >>> 0;
  let out = "";
  for (let i = 0; i < 4; i++) {
    out += SHORT_ID_ALPHABET[n % SHORT_ID_ALPHABET.length];
    n = Math.floor(n / SHORT_ID_ALPHABET.length);
  }
  return out;
}

export type GenerateRangeInput = {
  dateFrom: string;
  dateTo: string;
  timeWindow: { start: string; end: string };
  stepMin?: number;
  durationMin: number;
  timezone: string;
  weekdaysOnly?: boolean;
};

function parseHHMM(s: string): { h: number; m: number } {
  const [hStr, mStr] = s.split(":");
  return { h: Number(hStr), m: Number(mStr) };
}

function tzOffsetMinutes(timezone: string, atUtcMs: number): number {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const parts = dtf.formatToParts(new Date(atUtcMs));
  const m: Record<string, string> = {};
  for (const p of parts) if (p.type !== "literal") m[p.type] = p.value;
  const asUtc = Date.UTC(
    Number(m.year),
    Number(m.month) - 1,
    Number(m.day),
    Number(m.hour),
    Number(m.minute),
    Number(m.second),
  );
  return Math.round((asUtc - atUtcMs) / 60000);
}

function zonedLocalToUtcMs(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timezone: string,
): number {
  let utcGuess = Date.UTC(year, month - 1, day, hour, minute);
  for (let i = 0; i < 3; i++) {
    const offset = tzOffsetMinutes(timezone, utcGuess);
    utcGuess = Date.UTC(year, month - 1, day, hour, minute) - offset * 60000;
  }
  return utcGuess;
}

export function generateSlotsFromRange(input: GenerateRangeInput): Slot[] {
  const {
    dateFrom,
    dateTo,
    timeWindow,
    stepMin = 30,
    durationMin,
    timezone,
    weekdaysOnly = false,
  } = input;

  if (stepMin < 5) throw new Error("stepMin must be >= 5");
  if (durationMin < 5) throw new Error("durationMin must be >= 5");

  const slots: Slot[] = [];
  let seedCounter = 0;

  const [fyStr, fmStr, fdStr] = dateFrom.split("-");
  const [tyStr, tmStr, tdStr] = dateTo.split("-");
  const cursor = new Date(
    Date.UTC(Number(fyStr), Number(fmStr) - 1, Number(fdStr)),
  );
  const last = new Date(
    Date.UTC(Number(tyStr), Number(tmStr) - 1, Number(tdStr)),
  );

  if (cursor.getTime() > last.getTime()) {
    throw new Error("dateFrom must be <= dateTo");
  }

  const winStart = parseHHMM(timeWindow.start);
  const winEnd = parseHHMM(timeWindow.end);
  const winStartTotal = winStart.h * 60 + winStart.m;
  const winEndTotal = winEnd.h * 60 + winEnd.m;
  if (winEndTotal <= winStartTotal) {
    throw new Error("timeWindow.end must be after timeWindow.start");
  }

  while (cursor.getTime() <= last.getTime()) {
    const y = cursor.getUTCFullYear();
    const mo = cursor.getUTCMonth() + 1;
    const d = cursor.getUTCDate();
    const localDow = new Date(
      zonedLocalToUtcMs(y, mo, d, 12, 0, timezone),
    ).getUTCDay();
    const skip = weekdaysOnly && (localDow === 0 || localDow === 6);

    if (!skip) {
      for (
        let mins = winStartTotal;
        mins + durationMin <= winEndTotal;
        mins += stepMin
      ) {
        const sH = Math.floor(mins / 60);
        const sM = mins % 60;
        const eH = Math.floor((mins + durationMin) / 60);
        const eM = (mins + durationMin) % 60;
        const startUtc = zonedLocalToUtcMs(y, mo, d, sH, sM, timezone);
        const endUtc = zonedLocalToUtcMs(y, mo, d, eH, eM, timezone);
        slots.push({
          id: shortSlotId(0x9e3779b1 ^ (seedCounter++ * 2654435761)),
          start: new Date(startUtc).toISOString(),
          end: new Date(endUtc).toISOString(),
        });
        if (slots.length >= 50) return slots;
      }
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return slots;
}

export function tallySlots(
  slots: Slot[],
  responses: Response[],
): SlotTally[] {
  const allNames = responses.map((r) => r.participantName);
  return slots.map((slot) => {
    const availableNames: string[] = [];
    const unavailableNames: string[] = [];
    for (const r of responses) {
      if (r.availableSlotIds.includes(slot.id)) {
        availableNames.push(r.participantName);
      } else {
        unavailableNames.push(r.participantName);
      }
    }
    return {
      slot,
      availableNames,
      unavailableNames,
      availableCount: availableNames.length,
    };
  });
  void allNames;
}

export function topBestSlots(
  tallies: SlotTally[],
  n: number,
): SlotTally[] {
  return [...tallies]
    .filter((t) => t.availableCount > 0)
    .sort((a, b) => {
      if (b.availableCount !== a.availableCount) {
        return b.availableCount - a.availableCount;
      }
      return a.slot.start.localeCompare(b.slot.start);
    })
    .slice(0, n);
}
