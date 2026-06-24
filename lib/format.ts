import type { Slot, SlotTally } from "./slots";

const DOW_KO = ["일", "월", "화", "수", "목", "금", "토"];

export function formatSlotKo(slot: Slot, timezone: string): string {
  const start = new Date(slot.start);
  const end = new Date(slot.end);
  const dtf = (opts: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("ko-KR", { timeZone: timezone, ...opts });

  const datePartsSrc = dtf({
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
  }).formatToParts(start);
  const dp: Record<string, string> = {};
  for (const p of datePartsSrc) if (p.type !== "literal") dp[p.type] = p.value;

  const t = (d: Date) =>
    dtf({ hour: "2-digit", minute: "2-digit", hour12: false }).format(d);

  return `${dp.month}/${dp.day}(${dp.weekday}) ${t(start)}~${t(end)}`;
}

export function formatSlotDateKey(slot: Slot, timezone: string): string {
  const dtf = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
  });
  const parts = dtf.formatToParts(new Date(slot.start));
  const p: Record<string, string> = {};
  for (const part of parts) if (part.type !== "literal") p[part.type] = part.value;
  return `${p.year}-${p.month}-${p.day}`;
}

export function formatSlotDateLabelKo(
  dateKey: string,
  timezone: string,
): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dow = DOW_KO[
    new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay()
  ];
  return `${m}/${d}(${dow})`;
  void timezone;
}

export function groupSlotsByDate(
  slots: Slot[],
  timezone: string,
): { date: string; slots: Slot[] }[] {
  const map = new Map<string, Slot[]>();
  for (const s of slots) {
    const key = formatSlotDateKey(s, timezone);
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(s);
  }
  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, slots]) => ({ date, slots }));
}

export function bestSlotsCardMarkdown(
  title: string,
  pollUrl: string,
  participantCount: number,
  top: SlotTally[],
  timezone: string,
): string {
  if (top.length === 0) {
    return `📭 **${title}** — 아직 응답이 없습니다.\n참여 URL: ${pollUrl}`;
  }
  const lines: string[] = [];
  lines.push(`📊 **${title}** — 응답자 ${participantCount}명`);
  lines.push("");
  lines.push("**가장 많이 가능한 시간 TOP**");
  for (let i = 0; i < top.length; i++) {
    const t = top[i];
    const medal = i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : "▫️";
    lines.push(
      `${medal} ${formatSlotKo(t.slot, timezone)} — ${t.availableCount}명 가능 (${t.availableNames.join(", ")})`,
    );
  }
  lines.push("");
  lines.push(`결과 보기/투표: ${pollUrl}`);
  return lines.join("\n");
}

export function sharePromptCard(
  title: string,
  pollUrl: string,
  slotCount: number,
  durationMin: number,
): string {
  return [
    "📋 단톡방 공유용",
    "---",
    `📅 **${title}** 시간 좀 잡아주세요!`,
    `가능한 시간 체크: ${pollUrl}`,
    `(후보 ${slotCount}개 · ${durationMin}분 미팅 · 클릭→닉네임→체크→제출, 30초)`,
    "---",
  ].join("\n");
}

export function finalSummaryCard(
  title: string,
  slot: Slot,
  timezone: string,
): string {
  return [
    `✅ **${title}** 확정`,
    `🕐 ${formatSlotKo(slot, timezone)}`,
    "",
    "다른 MCP에 전달용 (ISO 8601):",
    "```",
    `start: ${slot.start}`,
    `end:   ${slot.end}`,
    `tz:    ${timezone}`,
    "```",
    "톡캘린더 등 다른 MCP에게 이 정보로 일정 등록을 요청하세요.",
  ].join("\n");
}
