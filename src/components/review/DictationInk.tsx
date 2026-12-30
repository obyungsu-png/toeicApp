import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { penStyle, usePenStyle } from '../pen/PenTool';
import { InkLayer, type InkPage } from './InkLayer';

const KEY = 'dictation-ink';
const load = (): Record<string, InkPage> => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; } };

/**
 * 받아쓰기 창 안의 필기 — 복습 화면과 같은 펜 · 형광펜 · 지우개.
 * 필기는 받아쓰기 글마다(pageKey) 이 컴퓨터(localStorage)에 저장한다.
 */
export function DictationInk({ pageKey, open, onClose, children }: { pageKey: string; open: boolean; onClose: () => void; children: ReactNode }) {
  const [page, setPage] = useState<InkPage | undefined>(() => load()[pageKey]);
  const box = useRef<HTMLDivElement>(null);
  const { tool } = usePenStyle();

  /* 창을 여는 동안만 쓰는 도구 — 닫으면 문제판에서 쓰던 도구로 돌아간다 */
  useEffect(() => {
    const before = penStyle.get().tool;
    penStyle.set({ tool: 'none' });
    return () => penStyle.set({ tool: before });
  }, []);
  useEffect(() => { if (open) penStyle.set({ tool: 'draw' }); }, [open]);

  const save = (next: InkPage | undefined) => {
    setPage(next);
    const all = load();
    if (next) all[pageKey] = next; else delete all[pageKey];
    try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* 저장 공간이 없으면 화면에만 남긴다 */ }
  };

  /* 펜이 켜져 있어도 빈칸 입력과 듣기 버튼은 그대로 눌린다 */
  const under = (e: MouseEvent | PointerEvent) => (e.target as Element).classList.contains('pt-ink')
    ? document.elementsFromPoint(e.clientX, e.clientY).map(el => el.closest<HTMLElement>('button,input,audio')).find(el => el && box.current?.contains(el))
    : undefined;

  return (
    <div className={`dc-ink${open || page || tool !== 'none' ? ' inked' : ''}`} ref={box}
      onPointerDownCapture={e => {
        if (under(e)) { e.stopPropagation(); return; }
        // 빈칸에 커서가 남아 있으면 Ctrl+Z 가 필기 대신 글자를 되돌린다
        if ((e.target as Element).classList.contains('pt-ink')) (document.activeElement as HTMLElement | null)?.blur?.();
      }}
      onClickCapture={e => {
        const el = under(e); if (!el) return;
        e.stopPropagation();
        if (el.tagName === 'INPUT') el.focus(); else el.click();
      }}>
      {children}
      <InkLayer page={page} onChange={save} open={open} onClose={onClose} beside={BesidePanel} />
    </div>
  );
}

/** 받아쓰기 창 바로 바깥에 붙인다. 자리가 없으면(휴대폰) 창 안 오른쪽 아래 */
function BesidePanel({ children }: { children: ReactNode }) {
  const [pos, setPos] = useState({ left: -999, top: 0 });
  const bar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    let last = '';
    const panel = document.querySelector('.dc-panel');
    const place = () => {
      const r = panel?.getBoundingClientRect(), b = bar.current; if (!r || !b) return;
      const w = b.offsetWidth, h = b.offsetHeight;
      const left = innerWidth - r.right >= w + 12 ? r.right + 6 : r.left >= w + 250 ? r.left - w - 6 : Math.min(r.right, innerWidth) - w - 10;
      const next = { left, top: Math.max(8, Math.min(r.bottom - h - 14, innerHeight - h - 8)) };
      if (JSON.stringify(next) !== last) { last = JSON.stringify(next); setPos(next); }
    };
    place();
    // 창을 끌거나 크기 · 자리를 바꿀 때만 따라간다
    const mo = new MutationObserver(place);
    if (panel) mo.observe(panel, { attributes: true, attributeFilter: ['style', 'class'] });
    window.addEventListener('resize', place);
    return () => { mo.disconnect(); window.removeEventListener('resize', place); };
  }, []);
  return createPortal(<div ref={bar} className="pt-scope pt-beside dc-penbar" style={pos}>{children}</div>, document.body);
}
