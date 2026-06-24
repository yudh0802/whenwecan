import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  addSlotsToPoll,
  closePoll,
  createPoll,
  getPoll,
  listResponses,
} from "./poll";
import {
  generateSlotsFromRange,
  shortSlotId,
  tallySlots,
  topBestSlots,
  type Slot,
} from "./slots";
import {
  bestSlotsCardMarkdown,
  finalSummaryCard,
  formatSlotKo,
  sharePromptCard,
} from "./format";

export function publicBaseUrl(): string {
  const explicit = process.env.WHENWECAN_PUBLIC_URL;
  if (explicit) return explicit;
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (vercel) {
    return vercel.startsWith("http") ? vercel : `https://${vercel}`;
  }
  return "http://localhost:3000";
}

function pollUrl(pollId: string): string {
  return `${publicBaseUrl().replace(/\/$/, "")}/p/${pollId}`;
}

const explicitSlotsSchema = z.object({
  slots: z
    .array(
      z.object({
        start: z.string().datetime(),
        end: z.string().datetime(),
      }),
    )
    .min(1)
    .max(50),
});

const rangeSchema = z.object({
  dateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  timeWindow: z.object({
    start: z.string().regex(/^[0-2]\d:[0-5]\d$/),
    end: z.string().regex(/^[0-2]\d:[0-5]\d$/),
  }),
  stepMin: z.number().int().min(5).max(720).default(30),
  weekdaysOnly: z.boolean().default(false),
});

const createPollShape = {
  title: z.string().min(1).max(120),
  durationMin: z.number().int().min(15).max(720).default(60),
  timezone: z.string().default("Asia/Seoul"),
  candidates: z.union([explicitSlotsSchema, rangeSchema]),
};

const getPollResultsShape = {
  pollId: z.string().min(6).max(12),
};

const addSlotsShape = {
  pollId: z.string().min(6).max(12),
  slots: z
    .array(
      z.object({
        start: z.string().datetime(),
        end: z.string().datetime(),
      }),
    )
    .min(1)
    .max(20),
};

const closePollShape = {
  pollId: z.string().min(6).max(12),
  pickedSlotId: z.string().min(2).max(8),
};

function textResult(text: string) {
  return { content: [{ type: "text" as const, text }] };
}

export function buildServer(): McpServer {
  const server = new McpServer(
    { name: "whenwecan", version: "0.1.0" },
    { capabilities: { tools: {} } },
  );

  server.registerTool(
    "createPoll",
    {
      title: "Create Scheduling Poll",
      description:
        "Create a new scheduling poll for finding times when everyone in a group chat can meet, via When We Can(다같이 가능한 시간). Returns a shareable URL that group members visit (no login) to mark their available slots. Use when the user wants to coordinate a meeting time among multiple people. Candidates can be either explicit ISO 8601 slot list, or a date range + daily time window for auto-generation.",
      inputSchema: createPollShape,
      annotations: {
        title: "Create Scheduling Poll",
        readOnlyHint: false,
        destructiveHint: false,
        openWorldHint: true,
        idempotentHint: false,
      },
    },
    async (args) => {
      const input = z.object(createPollShape).parse(args);
      let slots: Slot[];
      if ("slots" in input.candidates) {
        slots = input.candidates.slots.map((s, i) => ({
          id: shortSlotId(0x9e3779b1 ^ ((i + 1) * 2654435761)),
          start: new Date(s.start).toISOString(),
          end: new Date(s.end).toISOString(),
        }));
      } else {
        slots = generateSlotsFromRange({
          dateFrom: input.candidates.dateFrom,
          dateTo: input.candidates.dateTo,
          timeWindow: input.candidates.timeWindow,
          stepMin: input.candidates.stepMin,
          durationMin: input.durationMin,
          timezone: input.timezone,
          weekdaysOnly: input.candidates.weekdaysOnly,
        });
      }
      if (slots.length === 0) {
        return textResult(
          "❌ 후보 슬롯이 0개입니다. 날짜 범위·시간창·소요시간을 확인해 주세요.",
        );
      }
      const poll = await createPoll({
        title: input.title,
        durationMin: input.durationMin,
        timezone: input.timezone,
        slots,
      });
      const url = pollUrl(poll.id);
      const out = [
        "✅ 폴 생성 완료",
        "",
        `**제목**: ${poll.title}`,
        `**참여 URL**: ${url}`,
        `**소요시간**: ${poll.durationMin}분`,
        `**후보 슬롯**: ${poll.slots.length}개`,
        "",
        sharePromptCard(poll.title, url, poll.slots.length, poll.durationMin),
      ].join("\n");
      return textResult(out);
    },
  );

  server.registerTool(
    "getPollResults",
    {
      title: "Get Poll Results",
      description:
        "Fetch current responses and compute the best slots (most-available first) for a scheduling poll on When We Can(다같이 가능한 시간). Returns a participant list, per-slot availability, and the top recommended slots.",
      inputSchema: getPollResultsShape,
      annotations: {
        title: "Get Poll Results",
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: true,
        idempotentHint: true,
      },
    },
    async (args) => {
      const { pollId } = z.object(getPollResultsShape).parse(args);
      const poll = await getPoll(pollId);
      if (!poll) return textResult("❌ 폴을 찾을 수 없습니다.");
      const responses = await listResponses(pollId);
      const tallies = tallySlots(poll.slots, responses);
      const top = topBestSlots(tallies, 3);
      const url = pollUrl(poll.id);
      const card = bestSlotsCardMarkdown(
        poll.title,
        url,
        responses.length,
        top,
        poll.timezone,
      );
      const details = poll.slots
        .map((s) => {
          const tally = tallies.find((t) => t.slot.id === s.id)!;
          return `- [${s.id}] ${formatSlotKo(s, poll.timezone)} — ${tally.availableCount}/${responses.length}명`;
        })
        .join("\n");
      return textResult(
        [
          card,
          "",
          `**참여자 (${responses.length})**: ${responses.map((r) => r.participantName).join(", ") || "(아직 없음)"}`,
          "",
          "**전체 슬롯 응답**",
          details,
        ].join("\n"),
      );
    },
  );

  server.registerTool(
    "addCandidateSlots",
    {
      title: "Add Candidate Slots",
      description:
        "Add more candidate slots to an existing scheduling poll on When We Can(다같이 가능한 시간). Use when the host wants to expand options after seeing initial responses.",
      inputSchema: addSlotsShape,
      annotations: {
        title: "Add Candidate Slots",
        readOnlyHint: false,
        destructiveHint: false,
        openWorldHint: true,
        idempotentHint: false,
      },
    },
    async (args) => {
      const input = z.object(addSlotsShape).parse(args);
      const existing = await getPoll(input.pollId);
      if (!existing) return textResult("❌ 폴을 찾을 수 없습니다.");
      const offset = existing.slots.length;
      const newSlots: Slot[] = input.slots.map((s, i) => ({
        id: shortSlotId(0x9e3779b1 ^ ((offset + i + 1) * 2654435761)),
        start: new Date(s.start).toISOString(),
        end: new Date(s.end).toISOString(),
      }));
      const updated = await addSlotsToPoll(input.pollId, newSlots);
      if (!updated) return textResult("❌ 폴 업데이트 실패");
      return textResult(
        `✅ ${newSlots.length}개 슬롯 추가됨 (총 ${updated.slots.length}개)\n참여 URL: ${pollUrl(updated.id)}`,
      );
    },
  );

  server.registerTool(
    "closePoll",
    {
      title: "Close Poll",
      description:
        "Close a scheduling poll on When We Can(다같이 가능한 시간) and finalize the picked slot. Returns a clean summary with ISO 8601 start/end suitable for calendar registration via other MCPs.",
      inputSchema: closePollShape,
      annotations: {
        title: "Close Poll",
        readOnlyHint: false,
        destructiveHint: true,
        openWorldHint: true,
        idempotentHint: true,
      },
    },
    async (args) => {
      const { pollId, pickedSlotId } = z.object(closePollShape).parse(args);
      const poll = await closePoll(pollId, pickedSlotId);
      if (!poll) return textResult("❌ 폴을 찾을 수 없습니다.");
      const slot = poll.slots.find((s) => s.id === pickedSlotId)!;
      return textResult(finalSummaryCard(poll.title, slot, poll.timezone));
    },
  );

  return server;
}
