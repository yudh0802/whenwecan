import { notFound } from "next/navigation";
import { getPoll, listResponses } from "@/lib/poll";
import {
  formatSlotDateLabelKo,
  formatSlotKo,
  groupSlotsByDate,
} from "@/lib/format";
import { tallySlots, topBestSlots } from "@/lib/slots";
import PollForm from "./PollForm";

export const dynamic = "force-dynamic";

export default async function PollPage(props: {
  params: Promise<{ pollId: string }>;
  searchParams: Promise<{ ok?: string; err?: string; name?: string }>;
}) {
  const { pollId } = await props.params;
  const search = await props.searchParams;
  const poll = await getPoll(pollId);
  if (!poll) notFound();

  const responses = await listResponses(pollId);
  const tallies = tallySlots(poll.slots, responses);
  const tallyById = new Map(tallies.map((t) => [t.slot.id, t]));
  const grouped = groupSlotsByDate(poll.slots, poll.timezone);
  const top = topBestSlots(tallies, 3);

  const closed = Boolean(poll.closedAt);
  const pickedSlot = poll.pickedSlotId
    ? poll.slots.find((s) => s.id === poll.pickedSlotId)
    : undefined;

  return (
    <div className="wrap">
      <h1 className="title">{poll.title}</h1>
      <p className="meta">
        소요 {poll.durationMin}분 · 응답 {responses.length}명 ·{" "}
        {poll.timezone}
      </p>

      {closed && pickedSlot ? (
        <div className="banner success">
          ✅ <b>확정</b>: {formatSlotKo(pickedSlot, poll.timezone)}
        </div>
      ) : closed ? (
        <div className="banner">이 폴은 마감되었습니다.</div>
      ) : null}

      {search.ok === "1" ? (
        <div className="banner success">
          ✅ 응답이 저장되었습니다. {search.name ? `(${search.name})` : ""}
        </div>
      ) : null}
      {search.err ? (
        <div className="banner error">⚠️ {decodeURIComponent(search.err)}</div>
      ) : null}

      {top.length > 0 ? (
        <div className="card">
          <h2>지금까지 가장 많이 가능한 시간</h2>
          <ul className="results-list">
            {top.map((t, i) => (
              <li key={t.slot.id}>
                <span>
                  {["🥇", "🥈", "🥉"][i] || "▫️"}{" "}
                  {formatSlotKo(t.slot, poll.timezone)}
                </span>
                <span className="muted">
                  {t.availableCount}/{responses.length}명
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {!closed ? (
        <PollForm
          pollId={poll.id}
          defaultName={search.name ?? ""}
          groups={grouped.map((g) => ({
            label: formatSlotDateLabelKo(g.date, poll.timezone),
            slots: g.slots.map((s) => ({
              id: s.id,
              label: formatSlotKo(s, poll.timezone).split(" ").slice(1).join(" "),
              count: tallyById.get(s.id)?.availableCount ?? 0,
            })),
          }))}
        />
      ) : null}
    </div>
  );
}
