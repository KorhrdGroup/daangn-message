import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * 오피스 주말 상담 — 예약 넣기 (서버 전용, 비밀 키 CONSULT_LANDING_KEY). 2026-12-10, 오피스 docs/주말상담_설계_1210.md
 *   · 랜딩이 방금 저장한 문의 id 와 번호를 함께 보낸다. 오피스는 id · 번호 · 1시간 안 을 모두 맞춰야 예약을 붙인다.
 *   · 완료 화면에서 나중에 예약할 때는 신청 응답에 내려 준 「예약 표식」(문의 id + 번호 + 만료, 서명)만 믿는다 —
 *     브라우저가 보낸 번호를 그대로 믿으면 번호를 아는 남이 예약을 옮길 수 있다(리뷰 지적).
 *   · 예약이 안 돼도 신청(문의 저장)은 이미 끝난 상태다 — 호출한 쪽은 안내 문구만 보여 준다.
 */
export type OfficeReserveResult = { ok: true; slotAt: string } | { ok: false; message: string };

export async function reserveAtOffice(input: {
  consultationId: number;
  contact: string;
  day: string;
  hour: number;
  source: string;
}): Promise<OfficeReserveResult> {
  const base = (process.env.NEXT_PUBLIC_OFFICE_URL ?? '').replace(/\/$/, '');
  const key = process.env.CONSULT_LANDING_KEY;
  if (!base || !key) return { ok: false, message: '지금은 예약을 받지 않아요. 담당자가 확인 후 연락드릴게요.' };
  try {
    const r = await fetch(`${base}/api/public/consult/reserve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-consult-key': key },
      body: JSON.stringify(input),
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    const j = (await r.json().catch(() => ({}))) as { ok?: boolean; slotAt?: string; message?: string };
    if (j.ok && j.slotAt) return { ok: true, slotAt: j.slotAt };
    return { ok: false, message: j.message ?? '예약하지 못했어요. 담당자가 확인 후 연락드릴게요.' };
  } catch {
    return { ok: false, message: '예약 연결이 원활하지 않아요. 신청은 접수되었고 담당자가 연락드릴게요.' };
  }
}

/** 브라우저가 보낸 예약 칸 — 모양만 검사(진짜 검사는 오피스) */
// hour = 오피스 칸 번호(시작 시각 HHMM, 예: 1330 — 2026-12-11). 칸이 맞는지는 오피스가 본다
export function readReservation(raw: unknown): { day: string; hour: number } | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const day = String(r.day ?? '');
  const hour = Number(r.hour);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isInteger(hour) && hour >= 0 && hour <= 2359 ? { day, hour } : null;
}

const TOKEN_TTL_MS = 50 * 60_000;
const sign = (body: string, key: string) => createHmac('sha256', key).update(`consult-reserve:${body}`).digest('base64url');

/** 신청 응답에 내려 줄 예약 표식 — 문의 id + 번호 + 만료(50분). 키가 없으면 null(예약 칸도 안 뜬다) */
export function signReserveToken(consultationId: number, contact: string): string | null {
  const key = process.env.CONSULT_LANDING_KEY;
  const phone = String(contact).replace(/\D/g, '');
  if (!key || !Number.isSafeInteger(consultationId) || consultationId <= 0 || !phone) return null;
  const body = Buffer.from(`${consultationId}.${phone}.${Date.now() + TOKEN_TTL_MS}`).toString('base64url');
  return `${body}.${sign(body, key)}`;
}

/** 예약 표식 확인 — 서명 · 만료가 맞으면 문의 id 와 번호 */
export function verifyReserveToken(token: unknown): { consultationId: number; contact: string } | null {
  const key = process.env.CONSULT_LANDING_KEY;
  if (!key || typeof token !== 'string' || token.length > 300) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const want = Buffer.from(sign(body, key));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  const [id, phone, exp] = Buffer.from(body, 'base64url').toString().split('.');
  const consultationId = Number(id);
  if (!Number.isSafeInteger(consultationId) || !/^01\d{8,9}$/.test(phone ?? '') || !(Number(exp) > Date.now())) return null;
  return { consultationId, contact: phone };
}
