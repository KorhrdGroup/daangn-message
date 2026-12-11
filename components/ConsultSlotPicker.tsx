"use client";

/**
 * 상담 예약 시간 고르기 — 오피스 「주말 상담 설정」이 정한 날짜 · 칸을 보여 준다 (2026-12-10, 오피스 docs/주말상담_설계_1210.md)
 *   · 오피스 공개 조회(NEXT_PUBLIC_OFFICE_URL/api/public/consult/availability)를 처음 한 번 부른다.
 *   · 못 불러오거나 오피스에서 예약을 꺼 두면 아무것도 그리지 않는다(지금 폼 그대로 신청).
 *   · 찬 칸은 누를 수 없다. 열린 칸에는 「N자리 남음」(오피스가 보내는 left, 2026-12-11).
 *   · 맨 아래 「시간 상관없음」 — 예약 없이 편한 시간에 연락받기(value.any). 신청서에는 consult_time_memo 로 남긴다.
 *   · 같은 칸을 다시 누르면 고른 것이 풀린다(예약은 선택).
 *   · methods 를 켜면 맨 위에 상담 방법 세 갈래(2026-12-11 영업팀):
 *       평일 상담 예약(시간 칸) · 즉시 채팅 상담(AI, 오피스 aiChat 켜진 시간) · 즉시 통화 상담(주말 — CALL_OPEN 으로 잠가 둠)
 *     켜진 갈래가 예약 하나뿐이면 고르는 줄 없이 시간 칸만 보인다.
 * 랜딩마다 모양이 달라 클래스 이름을 밖에서 받는다.
 */
import { useEffect, useState } from "react";

export type SlotChoice = { day: string; hour: number; label: string; any?: boolean };

/** 「시간 상관없음」 — 예약을 넣지 않는다 */
export const ANY_SLOT: SlotChoice = { day: "", hour: 0, label: "시간 상관없음", any: true };
export const ANY_SLOT_MEMO = "시간 상관없음";

/** 상담 방법 — reserve 평일 상담 예약 · ai 즉시 채팅 상담 · call 즉시 통화 상담(주말) */
export type ConsultMethod = "reserve" | "ai" | "call";

/** 신청 뒤 「즉시 통화 상담」을 오피스에 알린다(신청 응답의 서명 표식). 실패하면 고객에게 보여 줄 문구 */
export async function requestInstantCall(token: string): Promise<{ ok: boolean; message?: string }> {
  const base = officeUrl();
  if (!base || !token) return { ok: false, message: "담당자가 확인 후 연락드릴게요." };
  try {
    const r = await fetch(`${base}/api/public/consult/instant`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });
    const j = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    return j.ok ? { ok: true } : { ok: false, message: j.error ?? "담당자가 확인 후 연락드릴게요." };
  } catch {
    return { ok: false, message: "연결이 원활하지 않아요. 담당자가 확인 후 연락드릴게요." };
  }
}

/** 「즉시 통화 상담(주말)」은 나중에 연다(2026-12-11 영업팀 — 지금은 평일 상담 예약 · 즉시 채팅 상담 두 갈래만) */
const CALL_OPEN = false;

/** icon — 제목 앞 그림(2026-12-11 영업팀). img 가 있으면 그림 파일(public/consult), 없으면 그림 글자 */
const METHOD_TEXT: Record<ConsultMethod, { icon: string; img?: string; title: string; desc: string }> = {
  reserve: { icon: "📅", img: "/consult/reserve.png", title: "평일 상담 예약", desc: "고른 날짜 · 시간에 전화드려요" },
  ai: { icon: "💬", img: "/consult/chat.png", title: "즉시 채팅 상담", desc: "AI 상담사 평생이가 바로 답해 드려요" },
  call: { icon: "📞", title: "즉시 통화 상담", desc: "주말 담당자가 바로 전화드려요" },
};

type Availability = {
  features: { reservation: boolean; aiChat: boolean; instant: boolean };
  days: { day: string; label: string; slots: { hour: number; label: string; open: boolean; left?: number }[] }[];
};

export type SlotPickerClasses = {
  wrap?: string;
  dayRow?: string;
  dayChip?: string;
  dayChipSel?: string;
  hourGrid?: string;
  hourChip?: string;
  hourChipSel?: string;
  hourChipOff?: string;
  /** 칸 안 「N자리 남음」 글자 */
  left?: string;
  /** 「시간 상관없음」 칸(한 줄 다 차지) — hourChip 에 더해 붙는다 */
  anyChip?: string;
  note?: string;
  /** 상담 방법 세 갈래 줄 · 칸 · 고른 칸 · 칸 안 제목 · 설명 */
  methodRow?: string;
  methodChip?: string;
  methodChipSel?: string;
  methodTitle?: string;
  methodDesc?: string;
};

export function officeUrl(): string {
  return (process.env.NEXT_PUBLIC_OFFICE_URL ?? "").replace(/\/$/, "");
}

export default function ConsultSlotPicker({
  value,
  onChange,
  classes = {},
  reloadKey = 0,
  onReady,
  allowAny = true,
  methods = false,
  method = null,
  onMethodChange,
}: {
  value: SlotChoice | null;
  onChange: (v: SlotChoice | null) => void;
  classes?: SlotPickerClasses;
  /** 바뀌면 다시 불러온다(예약 실패 — 방금 마감 — 뒤) */
  reloadKey?: number;
  /** 예약 칸을 그릴 수 있는지(제목 줄을 같이 숨기려고) */
  onReady?: (available: boolean) => void;
  /** 「시간 상관없음」 칸을 보일지 */
  allowAny?: boolean;
  /** 상담 방법 세 갈래를 보일지 */
  methods?: boolean;
  method?: ConsultMethod | null;
  onMethodChange?: (m: ConsultMethod | null) => void;
}) {
  const [data, setData] = useState<Availability | null>(null);
  const [day, setDay] = useState<string | null>(null);

  useEffect(() => {
    const base = officeUrl();
    if (!base) {
      onReady?.(false);
      return;
    }
    let alive = true;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    fetch(`${base}/api/public/consult/availability`, { cache: "no-store", signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: Availability | null) => {
        if (!alive) return;
        const hasDays = !!j && Array.isArray(j.days) && j.days.length > 0;
        const ok = !!j && (hasDays || (methods && (!!j.features?.aiChat || (CALL_OPEN && !!j.features?.instant))));
        setData(ok ? { ...j!, days: hasDays ? j!.days : [] } : null);
        onReady?.(ok);
        if (hasDays) {
          setDay((cur) => {
            if (cur && j!.days.some((d) => d.day === cur)) return cur;
            return (j!.days.find((d) => d.slots.some((s) => s.open)) ?? j!.days[0]).day;
          });
        }
      })
      .catch(() => {
        if (alive) {
          setData(null);
          onReady?.(false);
        }
      })
      .finally(() => clearTimeout(timer));
    return () => {
      alive = false;
      ctrl.abort();
      clearTimeout(timer);
    };
    // onReady 는 부모가 매번 새로 만들어도 다시 부르지 않는다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadKey]);

  // 고른 칸이 새로 받은 목록에서 마감됐으면 풀어 준다
  useEffect(() => {
    if (!data || !value || value.any) return;
    const d = data.days.find((x) => x.day === value.day);
    const s = d?.slots.find((x) => x.hour === value.hour);
    if (!s || !s.open) onChange(null);
  }, [data, value, onChange]);

  // 오피스가 끈 갈래를 이미 골라 두었으면 풀어 준다
  useEffect(() => {
    if (!data || !method || !onMethodChange) return;
    const on = { reserve: data.days.length > 0, ai: !!data.features?.aiChat, call: CALL_OPEN && !!data.features?.instant };
    if (!on[method]) onMethodChange(null);
  }, [data, method, onMethodChange]);

  if (!data) return null;
  const cx = (...v: (string | false | undefined)[]) => v.filter(Boolean).join(" ");
  const options: ConsultMethod[] = methods
    ? (["reserve", "ai", "call"] as const).filter((m) =>
        m === "reserve" ? data.days.length > 0 : m === "ai" ? !!data.features?.aiChat : CALL_OPEN && !!data.features?.instant,
      )
    : [];
  const chooser = options.length > 1 || (options.length === 1 && options[0] !== "reserve");
  const showSlots = data.days.length > 0 && (!chooser || method === "reserve");
  const current = data.days.find((d) => d.day === day) ?? data.days[0];

  return (
    <div className={classes.wrap}>
      {chooser && (
        <div className={classes.methodRow} role="group" aria-label="상담 방법">
          {options.map((m) => (
            <button
              type="button"
              key={m}
              aria-pressed={method === m}
              className={cx(classes.methodChip, method === m && classes.methodChipSel)}
              onClick={() => onMethodChange?.(method === m ? null : m)}
            >
              <span className={classes.methodTitle}>
                {METHOD_TEXT[m].img ? (
                  // eslint-disable-next-line @next/next/no-img-element -- 24px 장식 그림, next/image 까지 쓸 일이 아니다
                  <img src={METHOD_TEXT[m].img} alt="" aria-hidden="true" width={24} height={24} style={{ display: "inline-block", verticalAlign: "-6px", marginRight: 4 }} />
                ) : (
                  <span aria-hidden="true">{METHOD_TEXT[m].icon} </span>
                )}
                {METHOD_TEXT[m].title}
              </span>
              <span className={classes.methodDesc}>{METHOD_TEXT[m].desc}</span>
            </button>
          ))}
        </div>
      )}
      {showSlots && current && (
      <>
      <div className={classes.dayRow} role="group" aria-label="상담 날짜">
        {data.days.map((d) => (
          <button
            type="button"
            key={d.day}
            aria-pressed={d.day === current.day}
            className={cx(classes.dayChip, d.day === current.day && classes.dayChipSel)}
            onClick={() => setDay(d.day)}
          >
            {d.label}
          </button>
        ))}
      </div>
      <div className={classes.hourGrid} role="group" aria-label={`${current.label} 상담 시간`}>
        {current.slots.map((s) => {
          const selected = !value?.any && value?.day === current.day && value.hour === s.hour;
          return (
            <button
              type="button"
              key={s.hour}
              disabled={!s.open}
              aria-pressed={selected}
              className={cx(classes.hourChip, selected && classes.hourChipSel, !s.open && classes.hourChipOff)}
              onClick={() => onChange(selected ? null : { day: current.day, hour: s.hour, label: `${current.label} ${s.label}` })}
            >
              {s.open ? s.label : `${s.label} 마감`}
              {s.open && typeof s.left === "number" && <span className={classes.left}>{s.left}자리 남음</span>}
            </button>
          );
        })}
        {allowAny && (
          <button
            type="button"
            aria-pressed={!!value?.any}
            className={cx(classes.hourChip, classes.anyChip, value?.any && classes.hourChipSel)}
            onClick={() => onChange(value?.any ? null : ANY_SLOT)}
          >
            시간 상관없음
          </button>
        )}
      </div>
      {value && <p className={classes.note}>{value.any ? "편하신 시간에 담당자가 연락드릴게요." : `${value.label}에 연락드릴게요.`}</p>}
      </>
      )}
      {chooser && method === "ai" && <p className={classes.note}>신청하시면 바로 AI 상담 채팅이 열려요.</p>}
      {chooser && method === "call" && <p className={classes.note}>신청하시면 주말 상담 담당자가 곧 전화드려요.</p>}
    </div>
  );
}
