import React, { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { MyExam, loadExams, loadProgress, parseExam, removeExam, saveExam } from '../utils/myExam';
import { MyExamScreen } from './MyExamScreen';

/**
 * TPO 화면의 "내 시험" 칸. 다른 방문자에게는 보이지 않고,
 * 이 기기에 저장된 시험이 있거나 주소가 #/tpo-tests?my=1 일 때만 나타난다.
 */
export function MyExamSection() {
  const { search } = useLocation();
  const [exams, setExams] = useState<MyExam[]>([]);
  const [open, setOpen] = useState<MyExam | null>(null);
  const [error, setError] = useState('');
  const [confirmId, setConfirmId] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => { void loadExams().then(setExams); }, []);

  if (exams.length === 0 && new URLSearchParams(search).get('my') !== '1') return null;

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setError('');
      setExams(await saveExam(parseExam(await file.text())));
    } catch (err) {
      setError(err instanceof Error ? err.message : '파일을 불러오지 못했습니다.');
    }
  };

  return (
    <div className="w-full md:max-w-7xl md:mx-auto px-3 md:px-8 pt-4">
      <div className="rounded-2xl border border-[#1a6b3c]/25 bg-white p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#1a6b3c]">내 시험</h2>
            <p className="text-xs text-gray-500">이 기기에만 저장되며 서버로 전송되지 않습니다.</p>
          </div>
          <button type="button" onClick={() => fileRef.current?.click()}
            className="shrink-0 rounded-full border border-[#1a6b3c] px-3 py-1.5 text-xs font-semibold text-[#1a6b3c]">
            시험 파일 불러오기
          </button>
          <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={onFile} aria-label="시험 파일" />
        </div>
        {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}
        {exams.map(exam => {
          const p = loadProgress(exam.id);
          const count = exam.groups.reduce((n, g) => n + g.questions.length, 0);
          return (
            <div key={exam.id} className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-3">
              <div>
                <div className="text-sm font-bold text-gray-900">{exam.title}</div>
                <div className="text-xs text-gray-500">{count}문제 · {exam.minutes}분{p && !p.done ? ` · ${Object.keys(p.answers).length}문제 답함` : ''}</div>
              </div>
              <div className="flex gap-2">
                <button type="button" className="px-2 text-xs text-gray-500"
                  onBlur={() => setConfirmId('')}
                  onClick={async () => {
                    if (confirmId !== exam.id) { setConfirmId(exam.id); return; }
                    setConfirmId('');
                    setExams(await removeExam(exam.id));
                  }}>
                  {confirmId === exam.id ? '한 번 더 누르면 삭제' : '삭제'}
                </button>
                <button type="button" onClick={() => setOpen(exam)}
                  className="rounded-full bg-[#1a6b3c] px-4 py-1.5 text-sm font-semibold text-white">
                  {p?.done ? '결과 보기' : p ? '이어서 풀기' : '시작'}
                </button>
              </div>
            </div>
          );
        })}
      </div>
      {open && <MyExamScreen exam={open} onExit={() => setOpen(null)} />}
    </div>
  );
}
