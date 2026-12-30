/** 복습 화면(TpoReview)의 조각들: 플레이어, 지문, 답안 입력 */
import { BlankReport, blankState } from './BlankCheck';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, Volume2 } from 'lucide-react';
import { createCachedAudio, getGlobalAudioVolume, setGlobalAudioVolume } from '../../utils/mediaCache';
import { ReadingReviewPassage } from '../ReadingReviewPassage';
import { renderDailyLifePassage } from '../ReadDailyLifeTemplates';
import { capFirst, scriptLines, sentenceOf, type Rec, type ReviewItem } from './reviewModel';

export const LETTERS = 'ABCDEFGH';
type SetRec = (patch: Partial<Rec>) => void;
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/* ---------- 듣기 플레이어 ---------- */
const PACE_KEY = 'tpo-review-pace';
const PACES: [number, string][] = [[0.75, '느리게'], [1, '보통'], [1.25, '빠르게']];

export function Player({ url, label }: { url: string; label: string }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState(false);
  const [t, setT] = useState({ now: 0, all: 0 });
  const [volume, setVolume] = useState(getGlobalAudioVolume);
  const [pace, setPace] = useState(() => { const v = Number(localStorage.getItem(PACE_KEY)); return PACES.some(p => p[0] === v) ? v : 1; });

  useEffect(() => {
    let gone = false;
    let el: HTMLAudioElement | null = null;
    createCachedAudio(url).then(a => {
      if (gone) { a.pause(); return; }
      el = audio.current = a;
      const tick = () => setT({ now: a.currentTime, all: Number.isFinite(a.duration) ? a.duration : 0 });
      a.ontimeupdate = tick; a.onloadedmetadata = tick;
      a.onplay = () => setPlaying(true); a.onpause = () => setPlaying(false); a.onended = () => setPlaying(false);
      a.onerror = () => setError(true);
      a.load();
    }).catch(() => !gone && setError(true));
    return () => { gone = true; if (el) { el.onplay = el.onpause = el.onended = el.ontimeupdate = el.onerror = null; el.pause(); } audio.current = null; };
  }, [url]);

  const toggle = () => {
    const a = audio.current;
    if (!a) return;
    if (!a.paused) { a.pause(); return; }
    a.playbackRate = pace;
    a.play().catch(e => { if (e?.name !== 'AbortError') setError(true); });
  };
  const choosePace = (v: number) => { setPace(v); localStorage.setItem(PACE_KEY, String(v)); if (audio.current) audio.current.playbackRate = v; };

  return (
    <div className="tr-player">
      <div className="tr-row">
        <button type="button" className="tr-btn primary" onClick={toggle}>
          {playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}{playing ? '멈추기' : label}
        </button>
        <div className="tr-pace" role="group" aria-label="재생 속도">
          {PACES.map(([v, l]) => <button key={v} type="button" aria-pressed={pace === v} onClick={() => choosePace(v)}>{l}</button>)}
        </div>
        <label className="tr-vol" title="음량"><Volume2 size={17} />
          <input type="range" min={0} max={1} step={0.05} value={volume} aria-label="음량"
            onChange={e => { const v = Number(e.target.value); setVolume(v); setGlobalAudioVolume(v); if (audio.current) audio.current.volume = v; }} />
        </label>
      </div>
      <div className="tr-time">
        <span>{clock(t.now)}</span>
        <input type="range" min={0} max={t.all || 1} step={0.1} value={Math.min(t.now, t.all || 1)} disabled={!t.all} aria-label="재생 위치"
          onChange={e => { if (audio.current) audio.current.currentTime = Number(e.target.value); }} />
        <span>{clock(t.all)}</span>
      </div>
      {error && <p className="tr-note" role="alert">음원을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 열어 주세요.</p>}
    </div>
  );
}

export function Script({ text }: { text: string }) {
  return (
    <div className="tr-script"><h3>듣기 원문</h3>
      {scriptLines(text).map((l, i) => <p key={i}>{l.who && <b>{l.who}</b>}{l.text}</p>)}
    </div>
  );
}

/* ---------- 읽기 지문 ----------
   하이라이트가 DOM 을 직접 고치므로, 지문이 바뀔 때만 다시 그리도록 memo 로 감싼다. */
const Passage = memo(function Passage({ text, title, image, testId, passageKey }: { text: string; title: string; image: string; testId: string; passageKey: string }) {
  const body = useMemo(() => renderDailyLifePassage(text) || <div className="tr-text">{text}</div>, [text]);
  return (
    <div className="tr-passage">
      {title && <h2 className="tr-title">{title}</h2>}
      {image && <img className="tr-photo" src={image} alt="" />}
      <ReadingReviewPassage passageText={text} testId={testId} passageKey={passageKey} maxHeight="none" language="ko">{body}</ReadingReviewPassage>
    </div>
  );
});

function Cloze({ it, rec, set }: { it: ReviewItem; rec: Rec; set: SetRec }) {
  const box = useRef<HTMLDivElement>(null);
  const { normalizedPassage, blanks } = it.cloze!;
  // 줄이 바뀌어도 빈칸이 든 단어가 갈라지지 않게 단어 단위로 묶는다
  const words = normalizedPassage.split(/(\s+)/);
  const move = (id: number, step: number) => {
    const list = [...(box.current?.querySelectorAll<HTMLInputElement>('input') || [])].filter(e => !e.readOnly || e.dataset.id === String(id));
    list[list.findIndex(e => e.dataset.id === String(id)) + step]?.focus();
  };
  return (
    <div className="tr-cloze" ref={box}>
      {words.map((w, i) => !/\[\d+\]/.test(w) ? w : (
        <span className="tr-word" key={i}>
          {w.split(/(\[\d+\])/).map((bit, j) => {
            const id = /^\[(\d+)\]$/.exec(bit)?.[1];
            const b = id != null ? blanks.find(x => x.id === Number(id)) : undefined;
            if (!b) return bit;
            const state = blankState(it, rec, b.id), val = rec.blanks?.[b.id] || '';
            return (
              <span key={j}>
                {/* 정답을 보면 빨간 칸 안에 정답이 들어가고, 내가 쓴 답은 지문 아래 표에 남는다 */}
                <input data-id={b.id} className={`tr-blank ${rec.done || state !== 'bad' ? state : 'bad fix'}`} style={{ width: `calc(${b.maxLength * 1.5}ch + 3px)` }} maxLength={b.maxLength}
                  value={rec.done && state === 'bad' ? b.answer : val} readOnly={!!rec.done || state === 'ok'} aria-invalid={state === 'bad' || undefined} autoComplete="off" autoCapitalize="none" spellCheck={false} aria-label={`${it.start + b.id}번 빈칸, ${b.maxLength}글자`}
                  onChange={e => { const v = e.target.value; set({ blanks: { ...rec.blanks, [b.id]: v } }); if (v.length === b.maxLength && v.length > val.length) move(b.id, 1); }}
                  onKeyDown={e => { if (e.key === 'Backspace' && !val) { e.preventDefault(); move(b.id, -1); } if (e.key === 'Enter') { e.preventDefault(); move(b.id, 1); } }} />
              </span>
            );
          })}
        </span>
      ))}
    </div>
  );
}

function Post({ image, name, text }: { image?: string; name: string; text: string }) {
  if (!text) return null;
  return <div className="tr-post stack"><div className="tr-who">{image && <img src={image} alt="" />}<b>{name}</b></div><p>{text}</p></div>;
}

/* ---------- 왼쪽: 읽거나 들을 자료 ---------- */
export function Material({ it, rec, set, testId, passageKey }: { it: ReviewItem; rec: Rec; set: SetRec; testId: string; passageKey: string }) {
  const { q } = it;
  if (it.kind === 'blanks') return (
    <>
      {it.passageTitle && <h2 className="tr-title">{it.passageTitle}</h2>}
      {it.cloze?.blanks.length ? <><Cloze it={it} rec={rec} set={set} /><BlankReport it={it} rec={rec} /></> : <p className="tr-text">{it.passageText || '지문이 아직 등록되지 않았어요.'}</p>}
    </>
  );
  if (it.kind === 'sentence') return (
    <>
      <h2 className="tr-title">Make an appropriate sentence.</h2>
      {q.context && <p className="tr-context">{q.context}</p>}
      <Post image={q.avatar1ImageUrl} name="Question" text={q.questionText} />
      {q.avatar2ImageUrl && <div className="tr-post stack"><div className="tr-who"><img src={q.avatar2ImageUrl} alt="" /><b>Answer</b></div><p className="tr-note">단어를 놓아 대답을 완성하세요.</p></div>}
    </>
  );
  if (it.section === 'Listening') return (
    <>
      {it.imageUrl && <img className="tr-photo" src={it.imageUrl} alt="" />}
      {it.audioUrl ? <Player key={it.audioUrl} url={it.audioUrl} label="문제 듣기" /> : <p className="tr-context tr-note">이 문제에는 음원이 없어요.{it.scriptText ? ' 원문을 읽고 풀어 보세요.' : ''}</p>}
      {rec.done || !it.audioUrl ? it.scriptText && <Script text={it.scriptText} /> : <p className="tr-note">답을 고르면 듣기 원문이 나와요.</p>}
    </>
  );
  return it.passageText
    ? <Passage key={passageKey} text={it.passageText} title={it.passageTitle} image={it.imageUrl} testId={testId} passageKey={passageKey} />
    : <p className="tr-note">지문이 아직 등록되지 않았어요.</p>;
}

/* ---------- 오른쪽: 답 ---------- */
export function Choices({ it, rec, set }: { it: ReviewItem; rec: Rec; set: SetRec }) {
  if (!it.options.length) return <p className="tr-note">보기가 아직 등록되지 않은 문제예요.</p>;
  return (
    <div className="tr-opts" role="group" aria-label="보기">
      {it.options.map((o, i) => {
        const cls = !rec.done || it.answer < 0 ? '' : i === it.answer ? ' correct' : i === rec.pick ? ' wrong' : '';
        return (
          <button key={i} type="button" className={`tr-opt${cls}`} aria-disabled={rec.done ? true : undefined} aria-pressed={rec.pick === i}
            onClick={() => { if (!rec.done) set({ pick: i, done: 1 }); }}>
            <span className="tr-letter">{LETTERS[i]}</span><span>{o}</span>{cls === ' correct' && <span className="sr-only">정답</span>}
          </button>
        );
      })}
    </div>
  );
}

export function Sentence({ it, rec, set }: { it: ReviewItem; rec: Rec; set: SetRec }) {
  const { parts, bank } = it.sentence!;
  const need = parts.filter(p => !p.fixed).length;
  const slots = Array.from({ length: need }, (_, i) => rec.slots?.[i] ?? -1);
  const shown = sentenceOf(it, rec);
  const put = (w: number) => { const i = slots.indexOf(-1); if (i >= 0) set({ slots: slots.map((s, j) => (j === i ? w : s)) }); };
  let n = 0;
  return (
    <>
      <div className="tr-slots" aria-label="문장">
        {parts.map((p, i) => {
          // 문장 맨 앞 글자는 무엇을 놓든 대문자로 보인다
          if (p.fixed) return <span key={i}>{i ? p.text : capFirst(p.text)}</span>;
          const at = n++, ok = shown[i]?.toLowerCase() === p.text.toLowerCase();
          return (
            <button key={i} type="button" className={`tr-slot${rec.done ? (ok ? ' ok' : ' bad') : ''}`} disabled={!!rec.done || slots[at] < 0}
              aria-label={shown[i] ? `${at + 1}번째 자리: ${shown[i]}, 누르면 빼기` : `${at + 1}번째 빈자리`} onClick={() => set({ slots: slots.map((s, j) => (j === at ? -1 : s)) })}>
              {(i ? shown[i] : shown[i] && capFirst(shown[i]!)) || '\u00a0'}
            </button>
          );
        })}
        <span>{it.q.sentenceEnding || /[?.!]$/.exec(it.answerText)?.[0] || '.'}</span>
      </div>
      <div className="tr-bank" role="group" aria-label="단어">
        {bank.map((w, i) => <button key={i} type="button" className="tr-token" disabled={!!rec.done || slots.includes(i)} onClick={() => put(i)}>{w}</button>)}
      </div>
    </>
  );
}
