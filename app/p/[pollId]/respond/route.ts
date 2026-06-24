import { NextRequest, NextResponse } from "next/server";
import { submitResponse } from "@/lib/poll";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ pollId: string }> },
) {
  const { pollId } = await ctx.params;
  const form = await req.formData();
  const rawName = String(form.get("participantName") ?? "").trim();
  const slotValues = form.getAll("slot").map((v) => String(v));
  const noteRaw = form.get("note");
  const note =
    typeof noteRaw === "string" && noteRaw.trim().length > 0
      ? noteRaw.trim().slice(0, 200)
      : undefined;

  const back = (qs: Record<string, string>) => {
    const url = new URL(`/p/${pollId}`, req.url);
    for (const [k, v] of Object.entries(qs)) url.searchParams.set(k, v);
    return NextResponse.redirect(url, 303);
  };

  if (!rawName || rawName.length > 20) {
    return back({ err: encodeURIComponent("닉네임은 1~20자입니다") });
  }
  if (!/^[\p{L}\p{N} _.-]+$/u.test(rawName)) {
    return back({ err: encodeURIComponent("닉네임에 특수문자는 사용할 수 없습니다") });
  }

  try {
    await submitResponse(pollId, {
      participantName: rawName,
      availableSlotIds: slotValues,
      note,
      submittedAt: new Date().toISOString(),
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "저장 실패";
    return back({ err: encodeURIComponent(msg) });
  }

  return back({ ok: "1", name: encodeURIComponent(rawName) });
}
