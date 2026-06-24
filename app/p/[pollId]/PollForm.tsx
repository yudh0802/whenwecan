"use client";

import { useState } from "react";

type FormSlot = { id: string; label: string; count: number };
type FormGroup = { label: string; slots: FormSlot[] };

export default function PollForm(props: {
  pollId: string;
  defaultName: string;
  groups: FormGroup[];
}) {
  const [name, setName] = useState(props.defaultName);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const toggle = (id: string) => {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allIds = props.groups.flatMap((g) => g.slots.map((s) => s.id));
  const allChecked = allIds.length > 0 && allIds.every((id) => picked.has(id));
  const toggleAll = () => {
    if (allChecked) setPicked(new Set());
    else setPicked(new Set(allIds));
  };

  const valid = name.trim().length >= 1 && name.trim().length <= 20;

  return (
    <form
      method="POST"
      action={`/p/${props.pollId}/respond`}
      onSubmit={() => setSubmitting(true)}
    >
      <div className="card">
        <h2>닉네임</h2>
        <input
          className="input"
          name="participantName"
          placeholder="단톡방에서 부르는 이름 (예: 동현)"
          maxLength={20}
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <p className="muted" style={{ marginTop: 6 }}>
          같은 닉네임으로 다시 제출하면 이전 응답을 덮어씁니다.
        </p>
      </div>

      <div className="card">
        <h2 style={{ display: "flex", justifyContent: "space-between" }}>
          <span>가능한 시간 체크</span>
          <button
            type="button"
            onClick={toggleAll}
            style={{
              background: "transparent",
              border: 0,
              color: "#1d4ed8",
              fontSize: 13,
              cursor: "pointer",
            }}
          >
            {allChecked ? "전체 해제" : "전체 가능"}
          </button>
        </h2>

        {props.groups.map((g) => (
          <div key={g.label}>
            <div className="day-label">{g.label}</div>
            {g.slots.map((s) => {
              const checked = picked.has(s.id);
              return (
                <label
                  key={s.id}
                  className={`slot-row ${checked ? "checked" : ""}`}
                >
                  <input
                    type="checkbox"
                    name="slot"
                    value={s.id}
                    checked={checked}
                    onChange={() => toggle(s.id)}
                  />
                  <span className="slot-time">{s.label}</span>
                  <span className="slot-count">{s.count}명 가능</span>
                </label>
              );
            })}
          </div>
        ))}
      </div>

      <div className="card">
        <h2>메모 (선택)</h2>
        <textarea
          className="textarea"
          name="note"
          placeholder="예: 7시 이후는 살짝 늦을 수 있어요"
          maxLength={200}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>

      <button className="submit" type="submit" disabled={!valid || submitting}>
        {submitting ? "제출 중..." : "제출하기"}
      </button>
    </form>
  );
}
