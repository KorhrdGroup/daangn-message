"use client";

/**
 * 신청을 마친 뒤 상담 시간 예약 — 시간 칸 고르기 + 「이 시간으로 예약」 (2026-12-10 주말 상담).
 *   · token = 신청 응답의 예약 표식. 랜딩 서버 /api/reserve 가 그것만 믿고 오피스에 넣는다.
 *   · 오피스가 예약을 꺼 두었거나 못 불러오면 아무것도 그리지 않는다.
 *   · 실패(방금 마감 등)하면 문구를 보여 주고 칸 목록을 다시 받는다 — 신청을 다시 낼 필요가 없다.
 *   · methods 를 켜면 상담 방법 세 갈래(2026-12-11): 평일 상담 예약 · 즉시 채팅 상담(onChooseAi) · 즉시 통화 상담(오피스에 알림)
 */
import { useState } from "react";
import ConsultSlotPicker, { ANY_SLOT, requestInstantCall, type ConsultMethod, type SlotChoice, type SlotPickerClasses } from "./ConsultSlotPicker";

export type ReservePanelClasses = SlotPickerClasses & {
  box?: string;
  hidden?: string;
  title?: string;
  titleHint?: string;
  button?: string;
  error?: string;
  done?: string;
};

const CALL_DONE = "__call__";

export default function ConsultReservePanel({
  token,
  title = "상담 받을 시간을 골라 주세요",
  initialError = "",
  classes = {},
  methods = false,
  onChooseAi,
}: {
  token: string;
  /** 상담 방법 세 갈래를 보일지 */
  methods?: boolean;
  /** 「즉시 채팅 상담」을 골라 누르면(채팅 창은 부모가 연다) */
  onChooseAi?: () => void;
  title?: string;
  /** 신청과 함께 넣은 예약이 실패한 까닭(있으면 위에 보여 준다) */
  initialError?: string;
  classes?: ReservePanelClasses;
}) {
  const [slot, setSlot] = useState<SlotChoice | null>(null);
  const [ready, setReady] = useState(false);
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");
  const [error, setError] = useState(initialError);
  const [method, setMethod] = useState<ConsultMethod | null>(null);

  const chooseMethod = (m: ConsultMethod | null) => {
    setMethod(m);
    setError("");
    if (m !== "reserve") setSlot(null);
  };

  const go = async () => {
    if (busy) return;
    if (method === "ai") {
      onChooseAi?.();
      return;
    }
    if (method === "call") {
      setBusy(true);
      setError("");
      const r = await requestInstantCall(token);
      setBusy(false);
      if (r.ok) setDone(CALL_DONE);
      else setError(r.message ?? "담당자가 확인 후 연락드릴게요.");
      return;
    }
    await reserve();
  };

  const reserve = async () => {
    if (!slot || busy) return;
    // 「시간 상관없음」 — 예약은 넣지 않는다. 담당자가 평소처럼 연락한다
    if (slot.any) {
      setDone(slot.label);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/reserve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, reservation: { day: slot.day, hour: slot.hour } }),
      });
      const j = (await r.json().catch(() => ({}))) as { ok?: boolean; message?: string };
      if (j.ok) {
        setDone(slot.label);
      } else {
        setError(j.message ?? "예약하지 못했어요. 다른 시간을 골라 주세요.");
        setSlot(null);
        setReload((k) => k + 1);
      }
    } catch {
      setError("예약 연결이 원활하지 않아요. 잠시 후 다시 눌러 주세요.");
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <div className={classes.box}>
        <p className={classes.done} role="status">
          {done === CALL_DONE ? (
            "주말 상담 담당자가 곧 전화드릴게요."
          ) : done === ANY_SLOT.label ? (
            "편하신 시간에 담당자가 연락드릴게요."
          ) : (
            <>
              <b>{done}</b>에 연락드릴게요.
            </>
          )}
        </p>
      </div>
    );
  }

  return (
    <div className={[classes.box, ready ? "" : classes.hidden].filter(Boolean).join(" ")}>
      <p className={classes.title}>
        {title} <span className={classes.titleHint}>선택</span>
      </p>
      {error && (
        <p className={classes.error} role="alert">
          {error}
        </p>
      )}
      <ConsultSlotPicker
        value={slot}
        onChange={(v) => {
          setSlot(v);
          if (v && methods) setMethod("reserve");
        }}
        reloadKey={reload}
        onReady={setReady}
        classes={classes}
        methods={methods}
        method={method}
        onMethodChange={chooseMethod}
      />
      <button
        type="button"
        className={classes.button}
        disabled={busy || (method === "ai" || method === "call" ? false : !slot)}
        onClick={() => void go()}
      >
        {busy
          ? method === "call"
            ? "신청하고 있어요…"
            : "예약하고 있어요…"
          : method === "ai"
            ? "AI 상담 시작하기"
            : method === "call"
              ? "전화 상담 신청하기"
              : slot?.any
                ? "이대로 할게요"
                : "이 시간으로 예약"}
      </button>
    </div>
  );
}
