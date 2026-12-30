/** 문제은행 묶음 하나를 푸는 화면 */
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, Lightbulb, Pen, Search } from 'lucide-react';
import { ReviewAssistantPanel } from '../ReviewAssistantPanel';
import { ToeicAiWidget } from '../ToeicAiWidget';
import { tutorQuestionsFor } from '../../utils/tutorQuestions';
import { InkLayer, usePenLive, type InkPage } from '../review/InkLayer';
import { Analysis, Explain, GUIDE, Modal, Verdict, Words } from '../review/TpoReview';
import { warmPictures } from '../../utils/mediaCache';
import { BlankButtons } from '../review/BlankCheck';
import { Choices, Material, Player, Script, Sentence } from '../review/ReviewParts';
import { isOpen, rightCount, tally, vocabOf, type Progress, type Rec, type ReviewItem } from '../review/reviewModel';
import { itemsOf, loadSet, shownTitle, toeicTypeLabel, type BankMeta, type BankSet } from './bankStore';
import { applyNotes, useReviewNotes } from '../review/reviewNotes';

const EMPTY: Rec = {};
const TOOLS = [['exp', '해설', Lightbulb], ['ana', '분석', Search], ['voc', '단어', BookOpen]] as const;
type Tool = (typeof TOOLS)[number][0];
const read = <T extends object>(key: string): T => { try { return JSON.parse(localStorage.getItem(key) || '{}'); } catch { return {} as T; } };
/** 빈 기록은 남기지 않는다 */
const write = (key: string, v: object) => { try { if (Object.keys(v).length) localStorage.setItem(key, JSON.stringify(v)); else localStorage.removeItem(key); } catch { /* 저장 공간 부족 */ } };

interface Props { meta: BankMeta; startAt: 'first' | 'last'; onPrev?: () => void; onNext?: () => void; onDone: (n: number) => void }

export function BankPractice({ meta, startAt, onPrev, onNext, onDone }: Props) {
  const key = `qbank-p:${meta.id}`, inkKey = `qbank-ink:${meta.id}`;
  const notes = useReviewNotes(meta.id);
  const [set, setSet] = useState<BankSet | null>(null);
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [at, setAt] = useState(0);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState<Progress>(() => read<Progress>(key));
  const [ink, setInk] = useState(() => read<Record<string, InkPage>>(inkKey)), [pen, setPen] = useState(false), penLive = usePenLive();
  useEffect(() => write(inkKey, ink), [inkKey, ink]);
  const [tries, setTries] = useState(0);
  const [tool, setTool] = useState<Tool | null>(null), [tutor, setTutor] = useState(false), [ask, setAsk] = useState<string>();
  useEffect(() => setTool(null), [at]);

  useEffect(() => {
    let gone = false;
    setError('');
    loadSet(meta.id).then(s => {
      if (gone) return;
      const list = s ? itemsOf(s) : [];
      if (!list.length) { setError('이 묶음에는 아직 문제가 없어요.'); return; }
      void warmPictures(list.map(x => [{ imageUrl: x.imageUrl }, x.q])); // 사진을 미리 받아 둔다
      setSet(s); setItems(list); setAt(startAt === 'last' ? list.length - 1 : 0);
    }).catch(() => !gone && setError('문제를 불러오지 못했어요.'));
    return () => { gone = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meta.id, meta.updatedAt, tries]);

  useEffect(() => {
    if (!items.length) return;
    write(key, progress);
    onDone(items.filter(x => progress[x.key]?.done).reduce((n, x) => n + x.count, 0));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [progress, items]);

  const prev = at > 0 ? () => setAt(at - 1) : onPrev, next = at < items.length - 1 ? () => setAt(at + 1) : onNext;
  const keys = useRef({ prev, next }); keys.current = { prev, next };
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.ctrlKey || e.metaKey || e.altKey || t.closest?.('input,textarea,select,[contenteditable],[role="dialog"]') || document.querySelector('.tr-shade,.review-panel-modal')) return;
      if (e.key === 'ArrowLeft') keys.current.prev?.();
      else if (e.key === 'ArrowRight') keys.current.next?.();
      else if (e.key === ' ' && !t.closest?.('button,a,audio,video')) {
        const play = document.querySelector<HTMLButtonElement>('.qb-main [data-play], .qb-main .tr-player .tr-btn.primary');
        if (play) { e.preventDefault(); play.click(); }
      }
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, []);

  if (error) return <div className="qb-blank"><p role="alert">{error}</p><button type="button" className="tr-btn" onClick={() => setTries(tries + 1)}>다시 불러오기</button></div>;
  const it = items[at];
  if (!it || !set) return <p className="qb-empty">문제를 불러오는 중이에요.</p>;

  const rec = progress[it.key] || EMPTY;
  const setRec = (patch: Partial<Rec>) => setProgress(p => ({ ...p, [it.key]: { ...p[it.key], ...patch } }));
  const retry = () => setProgress(p => { const n = { ...p }; delete n[it.key]; return n; });
  const ready = it.kind === 'blanks' ? Object.values(rec.blanks || {}).some(Boolean) : it.kind === 'sentence' && !!it.sentence && (rec.slots || []).filter(s => s >= 0).length === it.sentence.parts.filter(p => !p.fixed).length;
  const score = tally(items, progress), graded = items.some(x => !isOpen(x));
  /** 이 세트 안에서 몇 번째 문항인지 */
  const position = items.slice(0, at).reduce((n, x) => n + x.count, 0) + 1;

  /** 문항 id 는 묶음마다 q1, q2 로 같으므로 AI 분석을 묶음별로 따로 저장하게 한다 */
  const unique = { ...it, key: `${meta.id}|${meta.updatedAt}|${it.key}` };
  const variant = it.section === 'Reading' ? 'reading' : 'listening';

  const layer = (
    <InkLayer key={`ink-${it.key}`} page={ink[it.key]} open={pen} onClose={() => setPen(false)}
      onChange={page => setInk(all => { const n = { ...all }; if (page) n[it.key] = page; else delete n[it.key]; return n; })} />
  );
  const controls = (
    <div className="tr-row tr-nav">
      <button type="button" className="tr-btn" disabled={!prev} onClick={prev}><ArrowLeft size={15} />이전</button>
      <span className="qb-count">{position}{it.count > 1 ? `–${position + it.count - 1}` : ''} / {score.total}</span>
      {it.kind === 'blanks' ? <BlankButtons it={it} rec={rec} set={setRec} /> : <button type="button" className="tr-btn" disabled={!!rec.done} onClick={() => setRec({ done: 1 })}>{ready ? '답 확인' : isOpen(it) ? '예시 답안 보기' : '정답 보기'}</button>}
      <button type="button" className="tr-btn" disabled={!progress[it.key]} onClick={retry}>다시 풀기</button>
      <button type="button" className="tr-btn primary" disabled={!next} onClick={next}>다음<ArrowRight size={15} /></button>
    </div>
  );

  return (
    <>
      <div className="qb-head">
        <p className="qb-crumb"><b>{toeicTypeLabel(meta.type)}</b> · {meta.date} · {shownTitle(meta.title)}</p>
        <span className="tr-score">{graded ? <>맞힌 문제 <b>{score.ok}</b> / {score.total} (푼 문제 {score.done})</> : <>푼 문제 <b>{score.done}</b> / {score.total}</>}</span>
      </div>
      {items.length > 1 && <div className="tr-chips" role="navigation" aria-label="문제 번호">
        {items.map((x, i) => { const r = progress[x.key] || EMPTY, n = rightCount(x, r); return (
          <button key={x.key} type="button" className={`tr-chip${!r.done ? '' : n == null ? ' seen' : n === x.count ? ' ok' : ' bad'}`} aria-current={i === at || undefined}
            aria-label={`${x.label}번${!r.done ? '' : n == null ? ', 풀었음' : n === x.count ? ', 맞힘' : ', 틀림'}`} onClick={() => setAt(i)}>{x.label}</button>
        ); })}
      </div>}
      <div className={`tr-board${pen || ink[it.key] ? ' inked' : ''}`}>
        <section className="tr-pane tr-left"><Material it={it.kind === 'blanks' ? applyNotes(it, notes) : it} rec={rec} set={setRec} testId={meta.id} passageKey={`${meta.id}-${it.group}`} /></section>
        <section className="tr-pane tr-right" key={it.key}>
          <div className="tr-qhead"><span className="tr-qnum">{it.label}</span><span className="tr-tag">{toeicTypeLabel(it.type)}</span></div>
          {(it.sentence || it.kind !== 'sentence') && <p className="tr-guide">{GUIDE[it.kind]}</p>}
          {it.kind === 'choice' && it.q.questionText && <p className="tr-stem">{it.q.questionText}</p>}
          {it.kind === 'choice' && <Choices it={it} rec={rec} set={setRec} />}
          {it.kind === 'sentence' && (it.sentence ? <Sentence it={it} rec={rec} set={setRec} /> : <p className="tr-text">{(it.q.words || []).join(' / ')}</p>)}
          <Verdict it={it} rec={rec} set={setRec} />
          {controls}
        </section>
        {layer}
      </div>
      <div className="qb-tools">
        <ReviewAssistantPanel section={it.section} variant={variant} contentKey={unique.key} questionType={it.type} onStartTraining={() => {}} hidePlay
          onOpenAiTutor={() => { setAsk(undefined); setTutor(true); }} audioUrl={it.audioUrl || undefined} scriptText={it.scriptText || undefined}
          sentenceTimestamps={it.q.sentenceTimestamps} translationNote={it.q.translationNote} vocabularyNote={it.q.vocabularyNote}
          extraTools={[['pen', '펜', Pen] as const, ...TOOLS].map(([id, label, Icon]) => { const on = id === 'pen' ? pen : tool === id; return (
            <button key={id} type="button" className="review-widget-card" data-active={on || undefined} data-pen-live={(id === 'pen' && penLive && !pen) || undefined} aria-pressed={on}
              style={{ ['--w-accent' as string]: 'var(--accent)', ['--w-soft' as string]: 'var(--soft)', ['--w-border' as string]: 'var(--accent)' }} onClick={() => (id === 'pen' ? setPen(!pen) : setTool(on ? null : id))}>
              <Icon size={20} /><span className="review-widget-label">{label}</span>
            </button>
          ); })} />
      </div>
      <ToeicAiWidget position="right" zIndex={86} showFab={false} open={tutor} onOpenChange={setTutor} pinnable initialQuestion={ask}
        contextLabel={`${it.section} · ${it.type}`} suggestedQuestions={tutorQuestionsFor(it.section, it.type)}
        questionData={{ ...applyNotes(it, notes).q, passageText: it.passageText, scriptText: it.scriptText, userAnswer: rec.pick != null ? it.options[rec.pick] : rec.text }} />
      {tool && (
        <Modal title={`${TOOLS.find(t => t[0] === tool)![1]} · ${it.label}번`} onClose={() => setTool(null)}>
          {tool === 'voc' ? <Words list={vocabOf(items.filter(x => x.group === it.group).map(x => applyNotes(x, notes)))} reading={it.section === 'Reading'} />
            : !rec.done ? <div className="tr-block"><p>아직 풀지 않은 문제예요.</p><div className="tr-row tr-nav"><button type="button" className="tr-btn primary" onClick={() => setRec({ done: 1 })}>{isOpen(it) ? '바로 보기' : '정답 보고 열기'}</button></div></div>
            : tool === 'ana' ? <Analysis key={unique.key} it={applyNotes(unique, notes)} rec={rec} loading={notes === undefined} />
            : <Explain key={unique.key} it={applyNotes(unique, notes)} rec={rec} loading={notes === undefined} />}
        </Modal>
      )}
      <p className="qb-tip">스페이스 키로 듣고, ← → 키로 문제를 넘길 수 있어요.</p>
    </>
  );
}
