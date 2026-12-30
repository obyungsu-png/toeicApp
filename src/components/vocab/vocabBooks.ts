/** 서버에 저장된 단어장(어휘 vol.1 · vol.2 · 기출단어 · 참고서 · vol.5)을 읽는다. 한 번 읽은 것은 1시간 동안 브라우저에 둔다 */
import type { SATWord } from '../vocaWordSets';
import { SERVER_BASE_URL, getServerHeaders } from '../../utils/apiConfig';

export type BookId = 'toeic-easy' | 'toeic-hard' | 'etymology' | 'custom' | 'junior';
export type DayWord = SATWord & { dayNumber: number };
export interface VocabDay { id: number; name: string; note?: string; date?: string; month?: string }
export interface Book { days: VocabDay[]; words: DayWord[] }

const TTL = 60 * 60 * 1000;
const keyOf = (id: string) => `vocab_cache_v1_${id}`;

export function cachedBook(id: string): (Book & { fresh: boolean }) | null {
  try {
    const d = JSON.parse(localStorage.getItem(keyOf(id)) || 'null');
    return d?.words?.length ? { days: d.days || [], words: d.words, fresh: Date.now() - d.timestamp < TTL } : null;
  } catch { return null; }
}

async function getJson(path: string) {
  for (let i = 1; ; i++) {
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 30000);
    try {
      const res = await fetch(`${SERVER_BASE_URL}/${path}`, { headers: getServerHeaders(), signal: stop.signal });
      if (!res.ok) throw new Error(`${path}: ${res.status}`);
      return await res.json();
    } catch (e) {
      if (i >= 3) throw e;
      await new Promise(r => setTimeout(r, 1500 * i));
    } finally { clearTimeout(timer); }
  }
}

export async function fetchBook(id: string): Promise<Book> {
  const [w, d] = await Promise.all([getJson(`vocabulary/${id}`), getJson(`vocabulary-days/${id}`)]);
  const book: Book = { days: d.days || [], words: w.words || [] };
  try { localStorage.setItem(keyOf(id), JSON.stringify({ ...book, timestamp: Date.now() })); } catch { /* 저장 공간이 차면 다음에 다시 읽는다 */ }
  return book;
}
