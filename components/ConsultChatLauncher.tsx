'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * 주말 상담 2단계 — 「AI 채팅으로 바로 상담」 (2026-12-10, 오피스 docs/주말상담_설계_1210.md §3)
 *   오피스 「주말 상담 설정」에서 AI 채팅이 켜진 시간에만 보인다(공개 조회 features.aiChat).
 *   누르면 신청 응답의 서명 표식(token)으로 오피스에 채팅방을 열고, 오피스 채팅 화면을 전체 화면 iframe 으로 띄운다.
 *   창을 닫으면 채팅 화면이 오피스에 「끝」을 알려 문의 메모가 남는다.
 *   2026-12-11 상담 방법 「즉시 채팅 상담」: autoOpen(신청하자마자 연다) · openSignal(바뀔 때마다 연다) · hideCard(안내 칸 없이 창만)
 */
export type ChatLauncherClasses = {
  box: string;
  hidden: string;
  title: string;
  desc: string;
  button: string;
  error: string;
  overlay: string;
  sheet: string;
  sheetHead: string;
  sheetTitle: string;
  close: string;
  frame: string;
};

const office = (process.env.NEXT_PUBLIC_OFFICE_URL ?? '').replace(/\/+$/, '');

export default function ConsultChatLauncher({
  token,
  classes,
  autoOpen = false,
  openSignal = 0,
  hideCard = false,
}: {
  token: string;
  classes: ChatLauncherClasses;
  /** 처음 그릴 때 바로 채팅을 연다(신청 폼에서 「즉시 채팅 상담」을 고른 경우) */
  autoOpen?: boolean;
  /** 0 보다 크고 바뀔 때마다 채팅을 연다(신청 뒤 상담 방법 칸의 「즉시 채팅 상담」) */
  openSignal?: number;
  /** 안내 칸(제목 · 설명 · 버튼)을 숨기고 채팅 창만 쓴다 */
  hideCard?: boolean;
}) {
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [chat, setChat] = useState('');
  const [open, setOpen] = useState(false);
  const [closedOnce, setClosedOnce] = useState(false);

  useEffect(() => {
    if (!office) return;
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 6000);
    fetch(`${office}/api/public/consult/availability`, { signal: ctl.signal, cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => setOn(!!j?.features?.aiChat))
      .catch(() => setOn(false))
      .finally(() => clearTimeout(t));
    return () => ctl.abort();
  }, []);

  // 채팅 창이 떠 있는 동안 뒤 화면이 스크롤되지 않게
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  // 바로 열기 — 한 번만(개발 모드 이중 실행에도). openSignal 은 값이 바뀔 때마다
  const autoDone = useRef(false);
  useEffect(() => {
    if (!autoOpen || autoDone.current || !office || !token) return;
    autoDone.current = true;
    void start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpen, token]);
  useEffect(() => {
    if (openSignal > 0 && office && token) void start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openSignal]);

  async function start() {
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`${office}/api/public/consult/chat/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      const j = (await res.json().catch(() => ({}))) as { chatToken?: string; error?: string };
      if (!res.ok || !j.chatToken) {
        setError(j.error ?? '채팅을 열지 못했어요. 잠시 후 다시 시도해 주세요.');
        return;
      }
      setChat(j.chatToken);
      setOpen(true);
    } catch {
      setError('연결이 원활하지 않아요. 잠시 후 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  }

  function close() {
    // 오피스에 「끝」을 직접 알린다(keepalive) — iframe 이 사라질 때 신호가 안 갈 수 있고,
    // 곧바로 「다시 열기」를 눌러도 끝난 방이 아니라 새 방이 열리게 (리뷰 반영 12-10)
    if (chat) {
      void fetch(`${office}/api/public/consult/chat/${encodeURIComponent(chat)}/close`, { method: 'POST', keepalive: true }).catch(() => {});
    }
    setOpen(false);
    setChat(''); // 닫힌 방은 끝 — 다시 누르면 새로 연다
    setClosedOnce(true);
  }

  return (
    <div className={hideCard ? undefined : `${classes.box} ${on || autoOpen ? '' : classes.hidden}`}>
      {!hideCard && (
      <>
      <strong className={classes.title}>{closedOnce ? '남겨주신 내용은 담당자에게 전달돼요' : '기다리지 말고 지금 바로 물어보세요'}</strong>
      <p className={classes.desc}>AI 상담사 평생이가 과정과 기간을 먼저 안내해 드려요. 수강료 · 학습 플랜은 담당자가 이어서 안내해요.</p>
      <button type="button" className={classes.button} onClick={() => void start()} disabled={busy}>
        {busy ? '채팅을 여는 중…' : closedOnce ? 'AI 채팅 다시 열기' : '평생이와 바로 채팅 상담'}
      </button>
      </>
      )}
      {error && <p className={classes.error}>{error}</p>}
      {open && chat && (
        <div className={classes.overlay} role="dialog" aria-modal="true" aria-label="AI 채팅 상담">
          <div className={classes.sheet}>
            <div className={classes.sheetHead}>
              <strong className={classes.sheetTitle}>평생이 AI 상담</strong>
              <button type="button" className={classes.close} onClick={close} aria-label="채팅 닫기">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
              </button>
            </div>
            <iframe className={classes.frame} src={`${office}/consult-chat/${encodeURIComponent(chat)}`} title="AI 채팅 상담" />
          </div>
        </div>
      )}
    </div>
  );
}
