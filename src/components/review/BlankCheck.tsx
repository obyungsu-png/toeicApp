import { useMemo } from 'react';
import { Volume2 } from 'lucide-react';
import { speakWithBritishFemaleVoice } from '../../utils/tts';
import { blankMeaning } from './blankWords';
import { blankRight, vocabOf, type Rec, type ReviewItem } from './reviewModel';

type SetRec = (p: Partial<Rec>) => void;

/** 두 낱말을 글자끼리 맞춰 보고, 서로 다른 글자에 표시한다 */
export function letterDiff(mine: string, answer: string) {
  const a = [...mine], b = [...answer], n = a.length, m = b.length;
  const same = (i: number, j: number) => a[i].toLowerCase() === b[j].toLowerCase();
  const t = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i][j] = same(i, j) ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  const left = a.map(c => ({ c, off: true })), right = b.map(c => ({ c, off: true }));
  for (let i = 0, j = 0; i < n && j < m;) {
    if (same(i, j)) { left[i++].off = false; right[j++].off = false; } else if (t[i + 1][j] >= t[i][j + 1]) i++; else j++;
  }
  return { mine: left, answer: right };
}
export const Letters = ({ list }: { list: { c: string; off: boolean }[] }) => <>{list.map((x, i) => (x.off ? <mark key={i}>{x.c}</mark> : x.c))}</>;

/** 빈칸이 든 낱말 전체. value 는 이 빈칸에 넣을 글자 */
function wordOf(it: ReviewItem, id: number, value: string) {
  const { normalizedPassage, blanks } = it.cloze!, tag = `[${id}]`;
  const word = normalizedPassage.split(/\s+|[—–,，]/).find(w => w.includes(tag)) || tag;
  return word.replace(/\[(\d+)\]/g, (_, n) => (Number(n) === id ? value : blanks.find(b => b.id === Number(n))?.answer || '')).replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '');
}

const stems = (w: string) => [w, w.replace(/ies$/, 'y'), w.replace(/(es|ed|ing|ly)$/, ''), w.replace(/(s|d)$/, ''), w.replace(/(ed|ing|es)$/, 'e'), w.replace(/(.)\1(ed|ing)$/, '$1')];
function meaningOf(word: string, vocab: Map<string, string>) {
  const w = word.toLowerCase(), all = stems(w);
  return vocab.get(w) || blankMeaning(w) || all.map(s => vocab.get(s)).find(Boolean) || all.map(blankMeaning).find(Boolean) || '';
}

/** 처음 확인했을 때(확인 없이 정답을 봤으면 지금) 맞았던 빈칸인지 */
const rightAtFirst = (it: ReviewItem, rec: Rec, id: number) => blankRight(it, { ...rec, blanks: rec.first || rec.blanks }, id);
/** 확인한 뒤 고치지 않은 칸만 색을 남긴다 */
export function blankState(it: ReviewItem, rec: Rec, id: number): '' | 'ok' | 'bad' {
  if (!rec.done && (!rec.check || !(id in rec.check) || rec.check[id] !== (rec.blanks?.[id] || ''))) return '';
  return blankRight(it, rec, id) ? 'ok' : 'bad';
}
const countRight = (it: ReviewItem, blanks: Rec['blanks']) => it.cloze!.blanks.filter(b => blankRight(it, { blanks }, b.id)).length;

/** 정답 확인(맞고 틀림만) → 고쳐 쓰기 → 정답 보기 */
export function BlankButtons({ it, rec, set }: { it: ReviewItem; rec: Rec; set: SetRec }) {
  const blanks = it.cloze?.blanks || [];
  if (!blanks.length) return <button type="button" className="tr-btn" disabled={!!rec.done} onClick={() => set({ done: 1 })}>정답 보기</button>;
  const typed = Object.values(rec.blanks || {}).some(v => v?.trim());
  const fresh = !rec.check || blanks.some(b => rec.check![b.id] !== (rec.blanks?.[b.id] || ''));
  const check = () => {
    const snap = Object.fromEntries(blanks.map(b => [b.id, rec.blanks?.[b.id] || '']));
    set({ check: snap, first: rec.first || snap, ...(countRight(it, snap) === blanks.length ? { done: 1 as const } : {}) });
  };
  const again = () => {
    const keep = Object.fromEntries(blanks.filter(b => rightAtFirst(it, rec, b.id)).map(b => [b.id, (rec.first || rec.blanks)![b.id]]));
    set({ blanks: keep, check: keep, first: undefined, done: undefined });
  };
  if (rec.done) return blanks.every(b => rightAtFirst(it, rec, b.id)) ? null : <button type="button" className="tr-btn" onClick={again}>틀린 단어만 다시 쓰기</button>;
  return (
    <>
      <button type="button" className={`tr-btn${typed && fresh ? ' primary' : ''}`} disabled={!typed || !fresh} onClick={check}>정답 확인</button>
      <button type="button" className="tr-btn" onClick={() => set({ done: 1 })}>정답 보기</button>
    </>
  );
}

export function BlankVerdict({ it, rec }: { it: ReviewItem; rec: Rec }) {
  const all = it.cloze?.blanks.length || 0;
  if (!all || (!rec.done && !rec.first)) return null;
  const now = countRight(it, rec.blanks), first = rec.first ? countRight(it, rec.first) : now;
  if (!rec.done) {
    const n = countRight(it, rec.check);
    return <p className="tr-result bad" aria-live="polite">{all}개 가운데 {n}개 맞았어요. 빨간 칸 {all - n}개를 다시 써 보세요.</p>;
  }
  if (now === all) return <p className="tr-result ok" aria-live="polite">{first === all ? `${all}개 모두 맞았어요!` : `처음 ${first}개에서 고쳐 써서 ${all}개 모두 맞았어요!`}</p>;
  return <p className="tr-result bad" aria-live="polite">{all}개 가운데 {now}개 맞았어요.{now > first ? ` 처음 ${first}개에서 ${now - first}개를 고쳤어요.` : ''} 틀린 단어는 지문 아래에 모아 두었어요.</p>;
}

/** 지문 아래: 틀렸던 단어의 내 답 · 정답 · 뜻 */
export function BlankReport({ it, rec }: { it: ReviewItem; rec: Rec }) {
  const vocab = useMemo(() => new Map(vocabOf([it]).map(([w, m]) => [w.toLowerCase(), m])), [it]);
  if (!rec.done || !it.cloze) return null;
  const rows = it.cloze.blanks.filter(b => !rightAtFirst(it, rec, b.id)).map(b => {
    const fixed = blankRight(it, rec, b.id), now = rec.blanks?.[b.id]?.trim(), typed = (fixed ? rec.first?.[b.id]?.trim() : now || rec.first?.[b.id]?.trim()) || '';
    const answer = wordOf(it, b.id, b.answer);
    return { id: b.id, fixed, typed, answer, diff: letterDiff(typed ? wordOf(it, b.id, typed) : '', answer), meaning: meaningOf(answer, vocab) };
  }).sort((a, b) => +a.fixed - +b.fixed);
  if (!rows.length) return null;
  return (
    <section className="tr-wrong" aria-label="틀린 단어">
      <h3>틀린 단어 {rows.length}개</h3>
      <table>
        <thead><tr><th>번호</th><th>내가 쓴 답</th><th>정답</th><th>뜻</th></tr></thead>
        <tbody>{rows.map(r => (
          <tr key={r.id}>
            <td>{it.start + r.id}</td>
            <td lang="en" className="mine">{r.typed ? <Letters list={r.diff.mine} /> : <i>안 씀</i>}</td>
            <td lang="en" className="right">
              {r.typed ? <Letters list={r.diff.answer} /> : r.answer}
              <button type="button" title="발음 듣기" aria-label={`${r.answer} 발음 듣기`} onClick={() => speakWithBritishFemaleVoice({ text: r.answer, delay: 0 })}><Volume2 size={15} /></button>
              {r.fixed && <small>고쳐서 맞힘</small>}
            </td>
            <td>{r.meaning || '–'}</td>
          </tr>
        ))}</tbody>
      </table>
    </section>
  );
}
