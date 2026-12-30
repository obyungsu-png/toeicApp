/**
 * 어휘 학습 — 왼쪽에서 DAY 를 고르면 오른쪽에 단어가 바로 나온다.
 * 플래시카드 · 단어 시험 · 시험지(PDF/Word)는 지금 고른 DAY 의 단어로 만든다.
 * 색과 버튼은 복습 화면(tpoReview.css)과 Test 탭(bank.css)의 것을 같이 쓴다.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, Download, Layers, PencilLine, Volume2 } from 'lucide-react';
import type { SATWord } from './vocaWordSets';
import { SATVocaTest } from './SATVocaTest';
import { cachedBook, fetchBook, type Book, type BookId } from './vocab/vocabBooks';
import { createPaper, formatDayFileTag, formatDayLabel } from './vocab/vocabPaper';
import { SetupDialog, synonymsOf, type Format, type TestType } from './vocab/VocabSetup';
import './review/tpoReview.css';
import './bank/bank.css';
import './vocab/vocab.css';

const THEME = '#1e6b73';
type Tab = BookId;
const TABS: { key: Tab; label: string; short: string; tip: string }[] = [
  { key: 'toeic-easy', label: 'TOEIC 어휘 vol.1', short: 'vol.1', tip: 'TOEIC 필수 어휘' },
  { key: 'toeic-hard', label: 'TOEIC 어휘 vol.2', short: 'vol.2', tip: 'TOEIC 고급 어휘' },
  { key: 'etymology', label: '기출단어', short: '기출', tip: '시험에 나온 단어를 모았어요' },
  { key: 'custom', label: '참고서 영단어', short: '참고서', tip: '참고서에 나온 단어' },
  { key: 'junior', label: '중3+고1 영단어', short: '중고등', tip: '중3+고1 기초 어휘 (vol.5)' },
];
const PAGE = 300;

/** "1-3, 7" → [1,2,3,7] */
function parseRange(text: string, ids: number[]): number[] {
  const want = new Set<number>();
  for (const part of text.split(/[,\s]+/)) {
    const m = /^(\d+)(?:[-~](\d+))?$/.exec(part);
    if (!m) continue;
    const a = +m[1], b = +(m[2] || m[1]);
    for (const id of ids) if (id >= Math.min(a, b) && id <= Math.max(a, b)) want.add(id);
  }
  return ids.filter(id => want.has(id));
}

function say(word: string) {
  if (!('speechSynthesis' in window)) return;
  const u = new SpeechSynthesisUtterance(word);
  u.lang = 'en-US'; u.rate = 0.9;
  speechSynthesis.cancel(); speechSynthesis.speak(u);
}

interface SATVocaPageProps {
  testType?: 'SAT' | 'ACT';
  onBack?: () => void;
  onSaveResult?: (result: any) => void;
}

export function SATVocaPage({ onBack, onSaveResult }: SATVocaPageProps) {
  const [tab, setTab] = useState<Tab>('toeic-easy');
  const [books, setBooks] = useState<Partial<Record<BookId, Book>>>({});
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState<number[]>([1]);
  const [range, setRange] = useState('');
  const [hide, setHide] = useState(false);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [limit, setLimit] = useState(PAGE);
  const [reading, setReading] = useState(false);
  const [dialog, setDialog] = useState<'test' | 'paper' | null>(null);
  const [run, setRun] = useState<{ type: TestType | 'flashcard'; format: Format; words: SATWord[] } | null>(null);
  const main = useRef<HTMLElement>(null);

  useEffect(() => {
    let live = true;
    setFailed(false);
    const c = cachedBook(tab);
    if (c) setBooks(b => ({ ...b, [tab]: c }));
    fetchBook(tab).then(b => { if (live) setBooks(x => ({ ...x, [tab]: b })); })
      .catch(e => { console.error('단어장을 읽지 못했습니다:', e); if (live && !c) setFailed(true); });
    return () => { live = false; };
  }, [tab]);

  const book: Book | undefined = books[tab];
  const days = book?.days ?? [];
  const byDay = useMemo(() => {
    const m = new Map<number, SATWord[]>();
    for (const w of book?.words ?? []) { const l = m.get(w.dayNumber); if (l) l.push(w); else m.set(w.dayNumber, [w]); }
    return m;
  }, [book]);

  const words = useMemo(() => picked.flatMap(id => byDay.get(id) ?? []), [picked, byDay]);
  const hasNotes = words.some(w => w.definition || w.synonyms);

  useEffect(() => { setLimit(PAGE); setOpen(new Set()); main.current?.scrollTo?.({ top: 0 }); }, [picked, tab]);

  const one = picked.length === 1 ? days.find(d => d.id === picked[0]) : undefined;
  const title = one ? one.name : picked.length ? formatDayLabel(picked) : 'DAY를 골라 주세요';
  const paperLabel = one?.note ? `${one.name} · ${one.note}${one.date ? ` · ${one.date}` : ''}` : formatDayLabel(picked);

  const toggle = (id: number) => setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id].sort((a, b) => a - b)));
  const applyRange = () => {
    const got = parseRange(range, days.map(d => d.id));
    if (got.length) { setPicked(got); setReading(true); }
  };

  if (run) {
    return (
      <SATVocaTest
        testInfo={{
          type: 'sat_vocabulary', testType: run.type, words: run.words, totalQuestions: run.words.length, themeColor: THEME,
          questionFormat: run.format, subjectiveFormat: run.format === 'definition_to_eng' ? 'definition_to_eng' : 'kor_to_eng',
          optionPool: words, dayLabel: paperLabel,
        }}
        onExit={() => setRun(null)}
        onSaveResult={onSaveResult}
      />
    );
  }

  const cell = (key: string, text: string, lang?: string) => {
    if (!text) return null;
    if (!hide) return <span lang={lang}>{text}</span>;
    const masked = !open.has(key);
    return (
      <button type="button" lang={lang} className={masked ? 'vp-mask' : 'vp-open'} aria-label={masked ? '뜻 보기' : undefined}
        onClick={() => setOpen(s => { const n = new Set(s); if (!n.delete(key)) n.add(key); return n; })}>{text}</button>
    );
  };

  let month = '';
  return (
    <div className={`tr-root qb vp${reading ? ' reading' : ''}`}>
      <div className="qb-top">
        <div className="qb-title">
          {onBack && <button type="button" className="tr-btn" onClick={onBack}><ArrowLeft size={16} />유형</button>}
          <h1>어휘 학습</h1>
        </div>
        <div className="qb-sections" role="group" aria-label="단어장">
          {TABS.map(t => (
            <button key={t.key} type="button" aria-pressed={tab === t.key} aria-label={t.label}
              onClick={() => { if (t.key === tab) return; setTab(t.key); setPicked([1]); setRange(''); setReading(false); }}>
              <span className="vp-long">{t.label}</span><span className="vp-short">{t.short}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="qb-body">
        <aside className="qb-list" aria-label="DAY 목록">
          <div className="qb-filter">
            <p className="vp-tip">{TABS.find(t => t.key === tab)!.tip}</p>
            <form className="qb-search vp-range" onSubmit={e => { e.preventDefault(); applyRange(); }}>
              <input value={range} onChange={e => setRange(e.target.value)} placeholder="DAY 범위  예) 1-5, 8" aria-label="DAY 범위" />
              <button type="submit" disabled={!parseRange(range, days.map(d => d.id)).length}>선택</button>
            </form>
          </div>
          <div className="qb-scroll">
            {!book && <p className="qb-empty">{failed ? '단어를 불러오지 못했어요. 새로고침해 주세요.' : '단어를 불러오는 중이에요.'}</p>}
            {days.map(d => {
              const head = d.month && d.month !== month ? (month = d.month) : '';
              const on = picked.includes(d.id), n = byDay.get(d.id)?.length ?? 0;
              return (
                <div key={d.id}>
                  {head && <h3 className="vp-month">{head}</h3>}
                  <div className={`vp-day${on ? ' on' : ''}`}>
                    <button type="button" role="checkbox" aria-checked={on} aria-label={`${d.name} 함께 고르기`} title="여러 DAY 함께 고르기" className="vp-check" onClick={() => toggle(d.id)}><i>{on && <Check size={13} strokeWidth={3} />}</i></button>
                    <button type="button" className="vp-open-day" aria-current={on || undefined} onClick={() => { setPicked([d.id]); setReading(true); }}>
                      <b>{d.name}</b>{d.note && <span>{d.note}{d.date && ` · ${d.date}`}</span>}<em>{n}</em>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="qb-foot">
            <span>{picked.length}개 DAY 선택</span>
            <span className="vp-foot">
              <button type="button" className="qb-admin" disabled={!days.length} onClick={() => setPicked(picked.length === days.length ? [] : days.map(d => d.id))}>{picked.length === days.length && days.length ? '선택 해제' : '전체 선택'}</button>
              <button type="button" className="tr-btn primary vp-go" disabled={!picked.length} onClick={() => setReading(true)}>단어 보기</button>
            </span>
          </div>
        </aside>

        <main className="qb-main" ref={main}>
          <button type="button" className="tr-btn qb-back" onClick={() => setReading(false)}><ArrowLeft size={16} />DAY 목록</button>
          <div className="vp-head">
            <div className="vp-name">
              <h2>{title}</h2>
              {one?.note && <span className="tr-tag">{one.note}{one.date && ` · ${one.date}`}</span>}
              {!!words.length && <span className="vp-n">{words.length.toLocaleString()}단어</span>}
            </div>
            <div className="tr-row">
              <button type="button" className="tr-btn" aria-pressed={hide} disabled={!words.length} onClick={() => { setHide(!hide); setOpen(new Set()); }}>뜻 가리기</button>
              <button type="button" className="tr-btn" disabled={!words.length} onClick={() => setRun({ type: 'flashcard', format: 'eng_to_kor', words })}><Layers size={16} />플래시카드</button>
              <button type="button" className="tr-btn" disabled={!words.length} onClick={() => setDialog('paper')}><Download size={16} />시험지</button>
              <button type="button" className="tr-btn primary" disabled={!words.length} onClick={() => setDialog('test')}><PencilLine size={16} />단어 시험</button>
            </div>
          </div>
          {!words.length ? <p className="qb-empty vp-blank">{!book ? '단어를 불러오는 중이에요.' : picked.length ? '이 DAY에는 아직 단어가 없어요.' : '왼쪽에서 DAY를 고르면 단어가 나와요.'}</p> : (
            <>
              <div className={`vp-words${hasNotes ? '' : ' plain'}`}>
                {words.slice(0, limit).map((w, i) => (
                  <div className="vp-word" key={`${(w as any).dayNumber}|${w.english}|${i}`}>
                    <span className="vp-i">{i + 1}</span>
                    <div className="vp-en"><b lang="en">{w.english}</b><button type="button" title="발음 듣기" aria-label={`${w.english} 발음 듣기`} onClick={() => say(w.english)}><Volume2 size={15} /></button></div>
                    <div className="vp-ko">{cell(`k${i}`, w.korean)}{w.chinese && <small>{cell(`c${i}`, w.chinese, 'zh')}</small>}</div>
                    {hasNotes && <div className="vp-note">{cell(`d${i}`, w.definition, 'en')}{w.synonyms && <small>{cell(`s${i}`, `= ${synonymsOf(w).join(', ')}`, 'en')}</small>}</div>}
                  </div>
                ))}
              </div>
              {words.length > limit && <button type="button" className="tr-btn vp-more" onClick={() => setLimit(limit + PAGE)}>더 보기 ({(words.length - limit).toLocaleString()}개 남음)</button>}
            </>
          )}
        </main>
      </div>

      {dialog && (
        <SetupDialog kind={dialog} words={words} core={[]} coreFirst={false} title={title} onClose={() => setDialog(null)}
          onTest={(type, format, list) => { setDialog(null); setRun({ type, format, words: list }); }}
          onPaper={async (list, direction, file, mode) => {
            const paper = createPaper(list, paperLabel, formatDayFileTag(picked));
            await (file === 'pdf' ? paper.generatePdfDocument : paper.generateWordDocument)(mode, direction);
          }} />
      )}
    </div>
  );
}
