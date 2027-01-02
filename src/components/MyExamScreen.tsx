import React, { useEffect, useMemo, useRef, useState } from 'react';
import './myExam.css';
import {
  DocBlock, ExamDoc, ExamQuestion, MyExam, clearProgress, loadProgress, saveProgress,
} from '../utils/myExam';

const LETTERS = ['A', 'B', 'C', 'D'];
type Answers = Record<number, string>;

/** *기울임* · **굵게** · __밑줄__ · {{131}} 빈칸 · A.M./P.M. 작은 대문자 */
function rich(text: string, raw?: boolean, answers?: Answers): React.ReactNode {
  const re = raw ? /(\{\{\d+\}\}|\b[AP]\.M\.|\n)/g : /(\{\{\d+\}\}|\*\*[^*]+\*\*|\*[^*]+\*|__[^_]+__|\b[AP]\.M\.|\n)/g;
  return text.split(re).map((s, i) => {
    if (!s) return null;
    if (s === '\n') return <br key={i} />;
    const blank = s.match(/^\{\{(\d+)\}\}$/);
    if (blank) {
      const a = answers?.[+blank[1]];
      return <span key={i} className={`mx-blank${a ? ' on' : ''}`}><i>{a ? `(${a})` : '-------'}</i><b>{blank[1]}.</b></span>;
    }
    if (/^[AP]\.M\.$/.test(s)) return <span key={i} className="mx-ampm">{s}</span>;
    if (!raw && s.length > 4 && s.startsWith('**')) return <strong key={i}>{s.slice(2, -2)}</strong>;
    if (!raw && s.length > 2 && s.startsWith('*') && s.endsWith('*')) return <em key={i}>{s.slice(1, -1)}</em>;
    if (!raw && s.length > 4 && s.startsWith('__') && s.endsWith('__')) return <u key={i}>{s.slice(2, -2)}</u>;
    return <React.Fragment key={i}>{s}</React.Fragment>;
  });
}

const Badge = ({ small }: { small?: boolean }) => (
  <span className={`mx-badge${small ? ' sm' : ''}`} aria-label="신유형">신<br />유형</span>
);

const Tree = () => (
  <svg className="mx-tree" viewBox="0 0 48 48" aria-hidden="true">
    <rect x="2" y="2" width="44" height="44" rx="5" fill="#d9d9d9" stroke="#444" strokeWidth="3" />
    <path d="M4 38q20-9 40 0v6H4z" fill="#888" />
    <path d="M30 7l8 11h-4l7 10h-8v9h-6v-9h-8l7-10h-4z" fill="#666" stroke="#333" />
    <path d="M9 29q4-5 8 0zM12 29h2v5h-2z" fill="#fff" stroke="#333" />
  </svg>
);

const Cheese = () => (
  <svg className="mx-cheese" viewBox="0 0 64 48" aria-hidden="true" stroke="#777" strokeWidth="1.5">
    <path d="M3 24L36 4q18 2 25 18L3 28z" fill="#d2d2d2" /><path d="M3 28l58-6v18L3 46z" fill="#b2b2b2" />
    <g fill="#8c8c8c"><ellipse cx="34" cy="14" rx="5" ry="3" /><ellipse cx="48" cy="17" rx="3" ry="2" /><circle cx="17" cy="36" r="4" /><circle cx="36" cy="33" r="3" /><circle cx="50" cy="33" r="4.5" /></g>
  </svg>
);

const Tools = () => (
  <svg className="mx-tools" viewBox="0 0 64 64" aria-hidden="true" fill="#bdbdbd" stroke="#444" strokeWidth="2" strokeLinejoin="round">
    <path d="M47 5a12 12 0 0 0-10 16L20 41a12 12 0 0 0-14 13l7-6 6 2 1 6-6 5a12 12 0 0 0 15-15l17-20A12 12 0 0 0 59 12l-7 6-6-2-1-6z" />
    <path d="M5 9q3-6 9-4l12 13-7 7L6 15z" fill="#999" /><path d="M23 24l3-3 24 26-3 3z" /><path d="M46 49l4-4 9 9-4 5z" />
  </svg>
);

function Block({ b, answers }: { b: DocBlock; answers: Answers }) {
  const r = (s: string, raw?: boolean) => rich(s, raw, answers);
  switch (b.k) {
    case 'h': return <h3 className={`mx-h ${b.size || ''} ${b.align || ''} ${b.font ? `f-${b.font}` : ''}`}>{r(b.t)}{b.icon === 'tree' && <Tree />}{b.icon === 'cheese' && <Cheese />}</h3>;
    case 'p': return <p className={b.align || ''}>{r(b.t, b.raw)}</p>;
    case 'hr': return <hr />;
    case 'icon': return <Tools />;
    case 'tag': return <div><span className="mx-tag">{b.t}</span></div>;
    case 'lines': return <div className="mx-lines">{b.t.map((t, i) => <div key={i}>{r(t)}</div>)}</div>;
    case 'head': return <div className="mx-head">{b.t.map((t, i) => <div key={i}>{r(t)}</div>)}</div>;
    case 'ul': return <ul>{b.t.map((t, i) => <li key={i}>{r(t)}</li>)}</ul>;
    case 'nav': return <div className="mx-nav">{b.t.map((t, i) => <span key={i}>{r(t)}</span>)}</div>;
    case 'split': return <div className={`mx-split${b.box ? ' box' : ''}`}><span>{r(b.l)}</span><span>{r(b.r)}</span></div>;
    case 'meta': return (
      <div className="mx-meta">{b.t.map(([k, v], i) => <div key={i}><span>{k}</span><span>{v}</span></div>)}</div>
    );
    case 'table': {
      const cols = Math.max(...b.rows.map(x => x.length));
      return (
        <div className="mx-tablewrap">
          <table className={`${b.bare ? 'bare' : ''} ${b.inset ? 'inset' : ''} ${b.rowsOnly ? 'rows' : ''} ${b.centerHead ? 'chead' : ''} ${b.shadeHead ? 'shade' : ''} ${b.centerAll ? 'call' : ''} ${cols > 4 ? 'wide' : ''}`}>
            <tbody>
              {b.rows.map((row, i) => (
                <tr key={i} className={b.header && i === 0 ? 'th' : b.total && i === b.rows.length - 1 ? 'total' : ''}>
                  {/* 표 안의 *는 각주 표시일 수 있어 짝이 맞을 때만 기울임 처리된다 */}
                  {row.map((c, j) => <td key={j}>{r(c)}</td>)}
                </tr>
              ))}
              {b.note && <tr><td colSpan={cols} className="note">{r(b.note)}</td></tr>}
            </tbody>
          </table>
        </div>
      );
    }
    case 'chat':
      if (b.style === 'plain') return (
        <div className="mx-sms">{b.msgs.map(([n, t, s], i) => (
          <div key={i}><div><b>{n}</b><span>[{r(t)}]</span></div>{r(s)}</div>))}</div>
      );
      return b.style === 'bubble'
      ? <div className="mx-bubbles">{b.msgs.map(([n, t, s, side], i) => (
          <div key={i} className={`mx-bubble ${side}`}><div><b>{n}</b><span>{r(t)}</span></div>{r(s)}</div>))}</div>
      : <div className="mx-log">{b.msgs.map(([n, t, s, me], i) => (
          <div key={i}><span className="who">{me && <i aria-hidden="true" />}{n}</span><span className="at">{t.startsWith('(') ? t : `[${t}]`}</span><span>{r(s)}</span></div>))}</div>;
    default: return null;
  }
}

function Doc({ doc, badge, answers }: { doc: ExamDoc; badge?: boolean; answers: Answers }) {
  const body = doc.blocks.map((b, i) => <Block key={i} b={b} answers={answers} />);
  const win = doc.frame === 'browser' || doc.frame === 'mailwin' || doc.frame === 'chatwin';
  const metaFirst = (doc.frame === 'mailwin' || doc.frame === 'graybox') && (doc.blocks[0]?.k === 'meta' || doc.blocks[0]?.k === 'head');
  return (
    <div className={`mx-doc fr-${doc.frame} f-${doc.font || 'sans'}${doc.narrow ? ' narrow' : ''}${doc.loose ? ' loose' : ''}`}>
      {badge && <Badge />}
      {win && <div className="mx-titlebar" aria-hidden="true"><i /><i /></div>}
      {doc.url && <div className="mx-url">{doc.url}</div>}
      {(doc.frame === 'pins' || doc.frame === 'ringed') && [0, 1, 2, 3].map(i => <i key={i} className={`mx-dot d${i}`} aria-hidden="true" />)}
      {doc.frame === 'phone' && <div className="mx-speaker" aria-hidden="true" />}
      {metaFirst && body[0]}
      <div className="mx-body">{metaFirst ? body.slice(1) : body}</div>
      {doc.frame === 'chatwin' && <div className="mx-send" aria-hidden="true"><i /><span>Send</span></div>}
      {doc.frame === 'phone' && <div className="mx-homebtn" aria-hidden="true" />}
    </div>
  );
}

function Question({ q, value, done, onPick }: {
  q: ExamQuestion; value?: string; done: boolean; onPick: (n: number, l: string) => void;
}) {
  return (
    <div className="mx-q" id={`mx-q${q.num}`}>
      <div className="mx-num">{q.num}.{q.isNew && <Badge small />}</div>
      <div className="mx-qbody">
        {q.text && <div className="mx-stem">{rich(q.text)}</div>}
        <div role="radiogroup" aria-label={`${q.num}번`}>
          {q.choices.map((c, i) => {
            const l = LETTERS[i];
            const cls = [value === l ? 'sel' : '', done && l === q.answer ? 'right' : '', done && value === l && l !== q.answer ? 'wrong' : ''].join(' ');
            return (
              <button key={l} type="button" role="radio" aria-checked={value === l} disabled={done}
                className={`mx-choice ${cls}`} onClick={() => onPick(q.num, l)}>
                <span>({l})</span><span>{c}</span>
              </button>
            );
          })}
        </div>
        {done && (
          <div className="mx-ex">
            <b className={value === q.answer ? 'ok' : 'no'}>{value === q.answer ? '맞음' : value ? '틀림' : '미응답'} · 정답 ({q.answer})</b>
            {q.explanation && <p>{q.explanation}</p>}
            {q.explanation && q.explanationSource === 'ai' && <small>AI가 작성한 해설</small>}
          </div>
        )}
      </div>
    </div>
  );
}

const clock = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

export function MyExamScreen({ exam, mode, onExit }: { exam: MyExam; /** 카드의 Start / Review 버튼으로 열 때 */ mode?: 'start' | 'review'; onExit: () => void }) {
  const initial = useMemo(() => loadProgress(exam.id), [exam.id]);
  const [answers, setAnswers] = useState<Answers>(initial?.answers ?? {});
  const [page, setPage] = useState(Math.min(Math.max(initial?.page ?? 0, 0), exam.groups.length - 1));
  const [left, setLeft] = useState(initial?.left ?? exam.minutes * 60);
  const [done, setDone] = useState(initial?.done || mode === 'review');
  // 제출 전에 Review 로 연 경우: 풀던 기록을 건드리지 않고 해설만 보여 준다
  const [peek, setPeek] = useState(mode === 'review' && !initial?.done);
  const [panel, setPanel] = useState<'' | 'list' | 'submit' | 'reset'>(!initial?.done || mode === 'review' ? '' : mode === 'start' ? 'reset' : 'list');
  const [atQuestions, setAtQuestions] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  const leftRef = useRef<HTMLDivElement>(null);
  const rightRef = useRef<HTMLDivElement>(null);

  const all = useMemo(() => exam.groups.flatMap((g, gi) => g.questions.map(q => ({ ...q, gi, part: g.part }))), [exam]);
  const parts = useMemo(() => [...new Set(all.map(q => q.part))], [all]);
  const g = exam.groups[page];
  const isSheet = g.docs.length === 0;
  const firstOfPart = page === 0 || exam.groups[page - 1].part !== g.part;
  const unanswered = all.filter(q => !answers[q.num]).length;
  const score = (p?: number) => {
    const qs = all.filter(q => p === undefined || q.part === p);
    return { ok: qs.filter(q => answers[q.num] === q.answer).length, n: qs.length };
  };

  useEffect(() => { if (!peek) saveProgress(exam.id, { answers, page, left, done }); }, [exam.id, answers, page, left, done, peek]);
  useEffect(() => {
    if (done) return;
    const t = setInterval(() => setLeft(s => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [done]);
  useEffect(() => { if (!done && left === 0) { setDone(true); setPanel('list'); } }, [left, done]);

  const go = (i: number, num?: number) => {
    setPage(i);
    setPanel('');
    setAtQuestions(false);
    requestAnimationFrame(() => {
      mainRef.current?.scrollTo(0, 0);
      leftRef.current?.scrollTo(0, 0);
      rightRef.current?.scrollTo(0, 0);
      if (num) document.getElementById(`mx-q${num}`)?.scrollIntoView({ block: 'start' });
    });
  };
  const pick = (n: number, l: string) => setAnswers(({ [n]: prev, ...rest }) => (prev === l ? rest : { ...rest, [n]: l })); // 같은 보기를 다시 누르면 취소

  const nums = g.questions.map(q => q.num);
  const range = nums.length > 1 ? `${nums[0]}-${nums[nums.length - 1]}` : `${nums[0]}`;
  const dir = firstOfPart && exam.directions?.[g.part];
  const minutes = firstOfPart && exam.suggested?.[g.part];
  const directions = dir ? (<>
    <div className="mx-dir">
      {page === 0 && exam.directions?.general && <><h2>READING TEST</h2><p>{rich(exam.directions.general, true)}</p></>}
      <h2>PART {g.part}</h2>
      <p><b>Directions:</b> {dir}</p>
    </div>
    {minutes && <div className="mx-pace"><i aria-hidden="true" />PART {g.part} 권장 풀이 시간 <b>{minutes}분</b></div>}
  </>) : null;
  const questions = g.questions.map(q => <Question key={q.num} q={q} value={answers[q.num]} done={done} onPick={pick} />);
  const last = page === exam.groups.length - 1;
  const goOn = !done && (last
    ? exam.ending && <p className="mx-ending">{exam.ending}</p>
    : <button type="button" className="mx-goon" onClick={() => go(page + 1)}>GO ON TO THE NEXT PAGE</button>);
  // 풀 때는 책 모양(지문 아래 문제, 또는 펼친 두 쪽), 복습할 때는 왼쪽 지문 · 오른쪽 문제
  const layout = done ? 'mx-two' : `mx-book${g.spread ? ' mx-spread' : ''}`;
  const onBookScroll = () => {
    const m = mainRef.current, r = rightRef.current;
    if (m && r) setAtQuestions(r.getBoundingClientRect().top < m.getBoundingClientRect().top + m.clientHeight / 2);
  };
  const jump = () => {
    if (atQuestions) mainRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    else rightRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };

  return (
    <div className="mx-root">
      <header className="mx-top">
        <button type="button" onClick={onExit} aria-label="시험 나가기">✕</button>
        <div className="mx-title"><b>{exam.title}</b><span>PART {g.part} · {range}</span></div>
        {done
          ? <span className="mx-time">{score().ok} / {score().n}</span>
          : <span className={`mx-time${left < 300 ? ' low' : ''}`} role="timer">{clock(left)}</span>}
        <button type="button" className="mx-listbtn" onClick={() => setPanel(panel ? '' : 'list')}>{done ? '결과' : '답안지'}</button>
      </header>

      {isSheet ? (
        <main className="mx-sheet" ref={mainRef}><div>{directions}<div className="mx-cols">{questions}</div>{goOn}</div></main>
      ) : (
        <main className={layout} ref={mainRef} onScroll={done ? undefined : onBookScroll}>
          <section ref={leftRef} aria-label="지문">
            {directions}
            {g.intro && <p className="mx-intro"><b>Questions {range}</b> {g.intro}</p>}
            {g.docs.map((d, i) => <Doc key={`${page}-${i}`} doc={d} badge={i === 0 && g.isNew} answers={answers} />)}
          </section>
          <section ref={rightRef} aria-label="문제">{done ? questions : <div className="mx-cols">{questions}</div>}{goOn}</section>
          {!done && <button type="button" className="mx-jump" onClick={jump}>{atQuestions ? '지문 ↑' : '문제 ↓'}</button>}
        </main>
      )}

      <footer className="mx-bottom">
        <button type="button" disabled={page === 0} onClick={() => go(page - 1)}>‹ 이전</button>
        <span>{page + 1} / {exam.groups.length}</span>
        {page < exam.groups.length - 1
          ? <button type="button" className="next" onClick={() => go(page + 1)}>다음 ›</button>
          : <button type="button" className="next" onClick={() => setPanel(done ? 'list' : 'submit')}>{done ? '결과' : '제출'}</button>}
      </footer>

      {panel && (
        <div className="mx-overlay" onClick={() => setPanel('')}>
          <div className="mx-panel" role="dialog" aria-modal="true" aria-label="답안지" onClick={e => e.stopPropagation()}>
            {panel === 'submit' && <>
              <h2>제출할까요?</h2>
              <p>{unanswered ? `아직 답하지 않은 문제가 ${unanswered}개 있습니다.` : '모든 문제에 답했습니다.'}</p>
              <div className="mx-actions"><button type="button" onClick={() => setPanel('list')}>계속 풀기</button>
                <button type="button" className="next" onClick={() => { setDone(true); setPanel('list'); }}>제출하기</button></div>
            </>}
            {panel === 'reset' && <>
              <h2>처음부터 다시 풀까요?</h2>
              <p>지금 답안과 결과가 지워집니다.</p>
              <div className="mx-actions"><button type="button" onClick={() => setPanel('list')}>취소</button>
                <button type="button" className="next" onClick={() => { clearProgress(exam.id); setAnswers({}); setLeft(exam.minutes * 60); setDone(false); setPeek(false); go(0); }}>다시 풀기</button></div>
            </>}
            {panel === 'list' && <>
              <h2>{done ? `맞은 문제 ${score().ok} / ${score().n}` : `답안지 · 남은 문제 ${unanswered}개`}</h2>
              {parts.map(p => (
                <div key={p} className="mx-part">
                  <h3>PART {p}{done && <span>{score(p).ok} / {score(p).n}</span>}</h3>
                  <div className="mx-grid">{all.filter(q => q.part === p).map(q => (
                    <button key={q.num} type="button" onClick={() => go(q.gi, q.num)}
                      className={done ? (answers[q.num] === q.answer ? 'ok' : 'no') : answers[q.num] ? 'on' : ''}>
                      {q.num}<small>{answers[q.num] || '–'}</small>
                    </button>))}</div>
                </div>
              ))}
              <div className="mx-actions">
                <button type="button" onClick={() => setPanel('')}>닫기</button>
                {done ? <button type="button" className="next" onClick={() => setPanel('reset')}>다시 풀기</button>
                  : <button type="button" className="next" onClick={() => setPanel('submit')}>제출</button>}
              </div>
            </>}
          </div>
        </div>
      )}
    </div>
  );
}
