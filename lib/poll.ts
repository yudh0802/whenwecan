import { Redis } from "@upstash/redis";
import type { Response, Slot } from "./slots";

export type Poll = {
  id: string;
  title: string;
  durationMin: number;
  timezone: string;
  createdAt: string;
  expiresAt: string;
  slots: Slot[];
  pickedSlotId?: string;
  closedAt?: string;
};

const POLL_TTL_SECONDS = 60 * 60 * 24 * 30;
const POLL_ID_ALPHABET =
  "23456789abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ";

let _client: Redis | null = null;
function redis(): Redis {
  if (_client) return _client;
  const url =
    process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url || !token) {
    throw new Error(
      "Missing Upstash credentials: set UPSTASH_REDIS_REST_URL/TOKEN or KV_REST_API_URL/TOKEN",
    );
  }
  _client = new Redis({ url, token });
  return _client;
}

export function newPollId(): string {
  const bytes = new Uint8Array(8);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 8; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let out = "";
  for (let i = 0; i < 8; i++) {
    out += POLL_ID_ALPHABET[bytes[i] % POLL_ID_ALPHABET.length];
  }
  return out;
}

function pollKey(id: string): string {
  return `poll:${id}`;
}
function respKey(id: string, name: string): string {
  return `poll:${id}:resp:${name}`;
}
function respPattern(id: string): string {
  return `poll:${id}:resp:*`;
}

export async function createPoll(input: {
  title: string;
  durationMin: number;
  timezone: string;
  slots: Slot[];
}): Promise<Poll> {
  const id = newPollId();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + POLL_TTL_SECONDS * 1000);
  const poll: Poll = {
    id,
    title: input.title,
    durationMin: input.durationMin,
    timezone: input.timezone,
    createdAt: now.toISOString(),
    expiresAt: expiresAt.toISOString(),
    slots: input.slots,
  };
  await redis().set(pollKey(id), JSON.stringify(poll), {
    ex: POLL_TTL_SECONDS,
  });
  return poll;
}

export async function getPoll(id: string): Promise<Poll | null> {
  const raw = await redis().get<string | Poll>(pollKey(id));
  if (!raw) return null;
  return typeof raw === "string" ? (JSON.parse(raw) as Poll) : raw;
}

export async function addSlotsToPoll(
  id: string,
  more: Slot[],
): Promise<Poll | null> {
  const p = await getPoll(id);
  if (!p) return null;
  if (p.closedAt) throw new Error("poll already closed");
  const merged = [...p.slots, ...more];
  if (merged.length > 50) throw new Error("max 50 slots per poll");
  p.slots = merged;
  const ttl = Math.max(
    60,
    Math.floor((new Date(p.expiresAt).getTime() - Date.now()) / 1000),
  );
  await redis().set(pollKey(id), JSON.stringify(p), { ex: ttl });
  return p;
}

export async function closePoll(
  id: string,
  pickedSlotId: string,
): Promise<Poll | null> {
  const p = await getPoll(id);
  if (!p) return null;
  if (!p.slots.find((s) => s.id === pickedSlotId)) {
    throw new Error("pickedSlotId not found in poll");
  }
  p.pickedSlotId = pickedSlotId;
  p.closedAt = new Date().toISOString();
  const ttl = Math.max(
    60,
    Math.floor((new Date(p.expiresAt).getTime() - Date.now()) / 1000),
  );
  await redis().set(pollKey(id), JSON.stringify(p), { ex: ttl });
  return p;
}

export async function submitResponse(
  pollId: string,
  resp: Response,
): Promise<void> {
  const p = await getPoll(pollId);
  if (!p) throw new Error("poll not found");
  if (p.closedAt) throw new Error("poll is closed");
  const validIds = new Set(p.slots.map((s) => s.id));
  const filteredIds = resp.availableSlotIds.filter((sid) => validIds.has(sid));
  const payload: Response = {
    ...resp,
    availableSlotIds: filteredIds,
  };
  const ttl = Math.max(
    60,
    Math.floor((new Date(p.expiresAt).getTime() - Date.now()) / 1000),
  );
  await redis().set(respKey(pollId, resp.participantName), JSON.stringify(payload), {
    ex: ttl,
  });
}

export async function listResponses(pollId: string): Promise<Response[]> {
  const keys: string[] = [];
  let cursor: string | number = 0;
  do {
    const result = (await redis().scan(cursor, {
      match: respPattern(pollId),
      count: 100,
    })) as [string | number, string[]];
    const [next, batch] = result;
    keys.push(...batch);
    cursor = next;
  } while (String(cursor) !== "0");

  if (keys.length === 0) return [];
  const values = await redis().mget<(string | Response | null)[]>(...keys);
  const out: Response[] = [];
  for (const v of values) {
    if (!v) continue;
    out.push(typeof v === "string" ? (JSON.parse(v) as Response) : v);
  }
  return out.sort((a, b) => a.submittedAt.localeCompare(b.submittedAt));
}
