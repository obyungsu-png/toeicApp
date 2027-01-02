import { idbCacheGet, idbCacheSet } from './listCache';

/**
 * 내 시험 — 사용자가 파일로 불러와 "이 기기의 브라우저에만" 저장하는 시험.
 * 서버(Supabase)로 전송하지 않는다.
 */
export type DocBlock =
  | { k: 'h'; t: string; align?: 'center'; size?: 's' | 'l'; font?: string; icon?: 'tree' | 'cheese' }
  | { k: 'p'; t: string; align?: 'right' | 'center'; raw?: boolean }
  | { k: 'lines' | 'ul' | 'nav' | 'head'; t: string[] }
  | { k: 'hr' }
  | { k: 'icon'; name: 'tools' }
  | { k: 'tag'; t: string }
  | { k: 'split'; l: string; r: string; box?: boolean }
  | { k: 'meta'; t: [string, string][] }
  | {
      k: 'table'; rows: string[][]; header?: boolean; total?: boolean; note?: string;
      bare?: boolean; inset?: boolean; rowsOnly?: boolean; centerHead?: boolean; centerAll?: boolean; shadeHead?: boolean;
    }
  | { k: 'chat'; style: 'bubble' | 'log' | 'plain'; msgs: [string, string, string, string][] };

export interface ExamDoc { frame: string; font?: string; narrow?: boolean; url?: string; loose?: boolean; blocks: DocBlock[] }

export interface ExamQuestion {
  num: number; text: string; choices: string[]; answer: string;
  explanation?: string; explanationSource?: 'official' | 'ai'; isNew?: boolean;
}

export interface ExamGroup { part: number; intro?: string; isNew?: boolean; /** 책에서 지문과 문제가 좌우 두 쪽에 나뉜 묶음 */ spread?: boolean; docs: ExamDoc[]; questions: ExamQuestion[] }

export interface MyExam {
  format: 'my-exam/v1'; id: string; title: string; minutes: number;
  /** 이 번호의 TPO 카드(화면에 보이는 번호) Reading 을 이 기기에서만 이 시험으로 연다 */
  tpo?: number;
  directions?: Record<string, string>; /** 파트별 권장 풀이 시간(분) */ suggested?: Record<string, number>; ending?: string; groups: ExamGroup[];
}

export interface ExamProgress { answers: Record<number, string>; page: number; left: number; done: boolean }

const KEY = 'my-exams';
const progressKey = (id: string) => `my-exam-progress:${id}`;

export function parseExam(text: string): MyExam {
  let e: any;
  try { e = JSON.parse(text); } catch { throw new Error('시험 파일(JSON)이 아닙니다.'); }
  const ok = e?.format === 'my-exam/v1' && typeof e.id === 'string' && typeof e.title === 'string'
    && Number.isFinite(e.minutes) && Array.isArray(e.groups) && e.groups.length > 0
    && e.groups.every((g: any) => Array.isArray(g?.docs) && g.docs.every((d: any) => Array.isArray(d?.blocks))
      && Array.isArray(g.questions) && g.questions.length > 0
      && g.questions.every((q: any) => Number.isFinite(q?.num) && typeof q.text === 'string'
        && Array.isArray(q.choices) && typeof q.answer === 'string'));
  if (!ok) throw new Error('지원하지 않는 시험 파일 형식입니다.');
  return e;
}

/** 모든 방문자에게 공개하는 토익 시험이 있는 TPO 번호 — public/exams/tpo-N.json */
const PUBLIC_TPOS = [1];

/** 공개 시험을 불러온다. 실패한 번호는 건너뛰며, 그 카드는 서버의 기존 내용을 그대로 쓴다. */
export async function loadPublicExams(): Promise<MyExam[]> {
  const list = await Promise.all(PUBLIC_TPOS.map(async n => {
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}exams/tpo-${n}.json`);
      return res.ok ? { ...parseExam(await res.text()), tpo: n } : null;
    } catch { return null; }
  }));
  return list.filter((e): e is NonNullable<typeof e> => e !== null);
}

export const loadExams = async (): Promise<MyExam[]> => (await idbCacheGet<MyExam[]>(KEY)) ?? [];

export async function saveExam(exam: MyExam): Promise<MyExam[]> {
  const next = [...(await loadExams()).filter(e => e.id !== exam.id), exam];
  await idbCacheSet(KEY, next);
  // idbCacheSet 은 실패해도 조용히 끝나므로 다시 읽어 확인한다.
  const saved = await loadExams();
  if (!saved.some(e => e.id === exam.id)) throw new Error('이 브라우저에 저장하지 못했습니다. 시크릿 모드인지 확인해 주세요.');
  return saved;
}

export async function removeExam(id: string): Promise<MyExam[]> {
  await idbCacheSet(KEY, (await loadExams()).filter(e => e.id !== id));
  clearProgress(id);
  return loadExams();
}

export function loadProgress(id: string): ExamProgress | null {
  try { return JSON.parse(localStorage.getItem(progressKey(id)) || 'null'); } catch { return null; }
}
export function saveProgress(id: string, p: ExamProgress) {
  try { localStorage.setItem(progressKey(id), JSON.stringify(p)); } catch { /* 저장 불가 환경 */ }
}
export function clearProgress(id: string) {
  try { localStorage.removeItem(progressKey(id)); } catch { /* 저장 불가 환경 */ }
}
