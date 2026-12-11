import { NextResponse } from 'next/server';
import { readReservation, reserveAtOffice, verifyReserveToken } from '@/lib/office-consult';

/**
 * 상담 예약 — 신청을 마친 화면에서 고른 시간 칸을 오피스에 넣는다 (2026-12-10 주말 상담, 오피스 docs/주말상담_설계_1210.md).
 *   POST { token, reservation: { day, hour } } — token 은 신청 응답이 내려 준 서명된 예약 표식(문의 id + 번호 + 만료).
 *   표식이 없거나 맞지 않으면 받지 않는다(남의 번호로 예약을 옮길 수 없게). 비밀 키는 서버에만.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { token?: unknown; reservation?: unknown } | null;
  const who = verifyReserveToken(body?.token);
  const slot = readReservation(body?.reservation);
  if (!who || !slot) {
    return NextResponse.json({ ok: false, message: '예약할 수 있는 시간이 지났어요. 담당자가 확인 후 연락드릴게요.' }, { status: 400 });
  }
  const result = await reserveAtOffice({ ...who, ...slot, source: '당근_문자랜딩' });
  if (!result.ok) console.warn('[reserve] 실패:', result.message);
  return NextResponse.json(result, { status: result.ok ? 200 : 409 });
}
