import { useState, useRef, useEffect } from 'react';
// motion removed - using CSS animations
import { ChevronLeft, Star, StarOff, Check, X, Moon, Sun } from 'lucide-react';
import { TestResult } from './HistorySection';
import { ToeicAiWidget } from './ToeicAiWidget';
import { UniversalAudioPlayer } from './UniversalAudioPlayer';
import { getQuestionRangeLabel, buildGlobalSlots, getModuleSlots } from '../utils/readingQuestionUtils';
import { ReadingReviewToolbar, ReadingReviewActions } from './ReadingReviewToolbar';
import { VideoLectureButton } from './VideoLectureButton';
import { RelatedBoardPosts } from './RelatedBoardPosts';
import { buildQuestionKey } from '../utils/questionKey';
import { listVideosByPrefix } from '../utils/questionVideos';
import { WordPopup } from './WordPopup';
import { saveHighlight, loadHighlights, deleteAllHighlights, Highlight } from '../utils/readingHighlights';

/**
 * Reading review — Range API로 하이라이트/밑줄을 DOM에 적용 — 선택한 색상 반영
 */
function applyHighlightToRange(range: Range, type: 'h' | 'u', color: string) {
  const selectedText = range.toString();
  if (!selectedText) return;

  const mark = document.createElement(type === 'h' ? 'mark' : 'u');
  if (type === 'h') {
    mark.style.backgroundColor = color;
    mark.style.textDecoration = 'none';
  } else {
    mark.style.backgroundColor = 'transparent';
    mark.style.textDecoration = 'underline';
    mark.style.textDecorationColor = color;
    mark.style.textDecorationThickness = '2px';
  }

  try {
    range.surroundContents(mark);
  } catch {
    // surroundContents가 실패하는 경우 (여러 노드에 걸친 선택)
    // extractContents + insertNode 사용
    const contents = range.extractContents();
    mark.appendChild(contents);
    range.insertNode(mark);
  }
}

/**
 * CMS 지문 텍스트 파싱 — JSON 템플릿인 경우 본문 추출
 */
function parsePassageContent(rawPassage: string | null | undefined): string {
  if (!rawPassage) return '';
  try {
    const parsed = JSON.parse(rawPassage);
    if (parsed.fields?.body) return parsed.fields.body;
    if (parsed.passage) return parsed.passage;
    return rawPassage;
  } catch {
    return rawPassage;
  }
}

/**
 * 저장된 하이라이트를 DOM에 복원
 * - passageEl 내의 텍스트 노드를 순회하며 누적 offset으로 매칭
 */
function restoreHighlights(passageEl: HTMLElement, highlights: Highlight[], passageText: string) {
  if (!highlights.length) return;

  // 다크모드 감지 — 하이라이트된 텍스트가 다크 배경에서 보이도록 색상 조정
  const isDark = document.documentElement.classList.contains('dark');

  highlights.forEach(h => {
    if (h.end_offset > passageText.length) return;

    const walker = document.createTreeWalker(passageEl, NodeFilter.SHOW_TEXT);
    let node: Text | null;
    let currentOffset = 0;

    while ((node = walker.nextNode() as Text | null)) {
      const nodeText = node.nodeValue || '';
      const relativeStart = h.start_offset - currentOffset;
      const relativeEnd = h.end_offset - currentOffset;

      if (relativeStart >= 0 && relativeEnd <= nodeText.length && relativeEnd > 0) {
        try {
          const range = document.createRange();
          range.setStart(node, relativeStart);
          range.setEnd(node, relativeEnd);

          const mark = document.createElement(h.type === 'h' ? 'mark' : 'u');
          mark.style.backgroundColor = h.type === 'h' ? '#fff3a3' : 'transparent';
          mark.style.textDecoration = h.type === 'u' ? 'underline' : 'none';
          mark.style.textDecorationColor = h.type === 'u' ? '#1e6b73' : '';
          mark.style.textDecorationThickness = h.type === 'u' ? '2px' : '';
          // 다크모드에서 밝은 하이라이트 배경 위의 텍스트가 보이도록 어두운 색상 적용
          if (h.type === 'h' && isDark) {
            mark.style.color = '#1a1a1a';
          }

          try {
            range.surroundContents(mark);
          } catch {
            const contents = range.extractContents();
            mark.appendChild(contents);
            range.insertNode(mark);
          }
          break;
        } catch {
          // 실패 시 다음 노드에서 시도하지 않고 종료
          break;
        }
      }
      currentOffset += nodeText.length;
    }
  });
}

type SectionTab = 'Reading' | 'Listening';

interface QuestionReviewFullProps {
  result: TestResult;
  tpoTests?: any[];
  onBack: () => void;
  themeColor?: string;
  initialSection?: 'Reading' | 'Listening';
  initialIndex?: number;
  /** Reading/Listening 모듈 (모달에서 넘어온 모듈 유지용) */
  initialModule?: 1 | 2;
  /** 영상 접근 게이트에서 "로그인/가입" 눌렀을 때 호출 */
  onRequestLogin?: () => void;
}

interface ReviewQuestion {
  id: string;
  number: number;
  text: string;
  options: string[];
  userAnswer: string;
  correctAnswer: string;
  explanation?: string;
  isCorrect: boolean;
  hasAudio?: boolean;
  audioText?: string;
  scriptText?: string;
  dictationBlanks?: string;
  organization?: string;
  organizationBlanks?: string;
  passageText?: string;
  imageUrl?: string;
  audioUrl?: string;
  translation?: string;
  keyWords?: string[];
  analysis?: string;
  /** CMS에 정답이 등록되지 않아 채점 불가 — 사용자가 CMS에서 정답 등록 필요 */
  unscored?: boolean;
  /** 시도하지 않은 섹션의 문제 — 미답변 (회색 pill로 표시) */
  isUnanswered?: boolean;
}

interface FillBlankReviewConfig {
  id: string;
  passageText?: string;
  blanks: { answer: string; maxLength: number }[];
  fallbackSegments?: string[];
}

export function QuestionReviewFull({
  result,
  tpoTests = [],
  onBack,
  themeColor = '#005f61',
  initialSection,
  initialIndex = 0,
  initialModule = 1,
  onRequestLogin,
}: QuestionReviewFullProps) {
  const [activeSection, setActiveSection] = useState<SectionTab>(initialSection || (result.category as SectionTab) || 'Reading');
  const [activeModule, setActiveModule] = useState<number>(initialModule);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(initialIndex);
  const [bookmarkedQuestions, setBookmarkedQuestions] = useState<Set<string>>(new Set());
  const [isPlaying, setIsPlaying] = useState(false);
  const [showTranslation, setShowTranslation] = useState(false);
  const [showTranscript, setShowTranscript] = useState(false);
  const [audioProgress, setAudioProgress] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const progressInterval = useRef<number | null>(null);
  const listeningAudioRef = useRef<HTMLAudioElement | null>(null);

  // Listening Dictation + Organization 빈칸 입력 상태
  const [dictationAnswers, setDictationAnswers] = useState<Record<number, string>>({});
  const [dictationChecked, setDictationChecked] = useState(false);
  const [orgAnswers, setOrgAnswers] = useState<Record<number, string>>({});
  const [orgChecked, setOrgChecked] = useState(false);

  // 문제 전환 시 Dictation/Organization 상태 초기화
  useEffect(() => {
    setDictationAnswers({});
    setDictationChecked(false);
    setOrgAnswers({});
    setOrgChecked(false);
  }, [currentQuestionIndex, activeSection]);

  // Reading review — 하이라이트/밑줄/단어 뜻 팝업 도구 상태
  const [activeTool, setActiveTool] = useState<'highlight' | 'underline' | null>(null);
  const [activeColor, setActiveColor] = useState<string>('#fff3a3');
  const [toolsOpen, setToolsOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [language, setLanguage] = useState<'en' | 'ko'>(() => {
    return (localStorage.getItem('wordLookupLanguage') as 'en' | 'ko') || 'en';
  });
  const [popupData, setPopupData] = useState<{ word: string; context?: string; x: number; y: number } | null>(null);
  // Listening/Speaking — 오디오 재생 시간 (타임스탬프 기반 문장 하이라이트 싱크용)
  const [audioCurrentTime, setAudioCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);

  // Reading review — 하이라이트 저장/로드 (Supabase)
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const passageRef = useRef<HTMLDivElement | null>(null);

  // 영상 등록된 question_key 집합 (Q 네비게이션에 🎥 뱃지 표시용)
  // test + section 바뀔 때마다 한 번 fetch 로 해당 섹션 전체 영상 조회.
  const [sectionVideoKeys, setSectionVideoKeys] = useState<Set<string>>(new Set());

  // TPO 번호 — 결과 레코드에 저장된 낸부 testNumber를 최우선 사용.
  // (testName 정규식 파싱은 "TPO 2026년 1월" 형식에서 2026을 번호로 오인하는 버그가 있었음)
  const tpoNumber = (() => {
    if (result.testNumber != null) return result.testNumber;
    const match = result.testName.match(/TPO\s+(\d+)/i);
    return match ? parseInt(match[1]) : null;
  })();
  
  // Find the matching test: testType + testNumber 동시 매칭 우선 (Test 1 결과가 TPO 1을 잘못 집는 것 방지)
  const resultType = String(result.type || result.bankType || '').toLowerCase();
  const currentTPOTest = tpoTests.find((test: any) =>
    test.testNumber === tpoNumber &&
    String(test.testType || '').toLowerCase() === resultType
  ) || tpoTests.find((test: any) =>
    test.testNumber === tpoNumber ||
    test.testName === result.testName ||
    `${test.testType} ${test.testNumber}` === result.testName
  ) || tpoTests.find((test: any) => test.testNumber === tpoNumber);

  // 현재 리딩 review 지문 식별자 — testId / passageKey
  const currentTestId = currentTPOTest?.testNumber != null
    ? `${currentTPOTest.testType || 'tpo'}-${currentTPOTest.testNumber}`
    : result.testName;
  const currentPassageKey = `reading-m${activeModule}`;

  if (typeof window !== 'undefined') {
  }

  // 섹션 바뀌거나 테스트 바뀔 때마다 영상 등록된 question_key 전체 fetch
  useEffect(() => {
    let cancelled = false;
    if (!tpoNumber) { setSectionVideoKeys(new Set()); return; }
    const fam = resultType === 'test' ? 'test' : resultType === 'training' ? 'training' : 'tpo';
    const prefix = `${fam}:${tpoNumber}:${activeSection.toLowerCase()}:`;
    (async () => {
      const list = await listVideosByPrefix(prefix);
      if (!cancelled) setSectionVideoKeys(new Set(list.map(v => v.question_key)));
    })();
    return () => { cancelled = true; };
  }, [tpoNumber, resultType, activeSection]);

  // sectionType 정확 일치 우선 → 없으면 대소문자 무시 (CMS에 'reading'/'Reading' 혼재)
  const currentSection = currentTPOTest?.sections?.find((s: any) => s.sectionType === activeSection)
    || currentTPOTest?.sections?.find((s: any) => String(s.sectionType || '').toLowerCase() === activeSection.toLowerCase());
  const passageText = currentSection?.passages?.[0]?.content || null;

  // 섹션 전체 슬롯 (엔진 표시 순서 + CW 빈칸 확장) — 모듈별 문제 수/번호 매핑의 기준
  const allSlots = buildGlobalSlots(currentSection?.questions || []);
  const moduleSlots = (activeSection === 'Reading' || activeSection === 'Listening')
    ? getModuleSlots(allSlots, activeModule === 2 ? 2 : 1)
    : allSlots;
  const moduleGlobalStart = moduleSlots.length > 0 ? moduleSlots[0].start : 1;

  // 이 모듈을 실제로 시도했는지 여부 (모듈 전체 범위 기준, 단일 소스).
  // 이전에는 Complete Words 지문 렌더링과 사이드바 Review Note가 각자
  // "이 CW 10문항 구간에만" 오답이 있는지로 좁게 판단했는데, 그 구간을
  // 전부 맞혀서 오답 기록이 하나도 없으면 "시도 안 함(미답변)"으로 잘못
  // 표시되는 버그가 있었다. 아래 배지(맞은/틀린/안 푼) 계산과 동일하게
  // "모듈 전체 범위" 기준으로 한 번만 계산해서 모든 곳에서 재사용한다.
  const moduleSlotTotal = moduleSlots.reduce((sum, s) => sum + s.count, 0);
  const moduleGlobalEndShared = moduleGlobalStart + (moduleSlotTotal > 0 ? moduleSlotTotal : (result.totalQuestions || 0)) - 1;
  const isModuleAttempted = result.wrongAnswers.some(w => {
    const num = parseInt(String(w.questionId || '').replace(/^blank-/i, ''));
    return !isNaN(num) && num >= moduleGlobalStart && num <= moduleGlobalEndShared;
  });

  // Complete Words review — 전역 슬롯 기반 범위 판정
  // TPO3/5/6 Reading M1처럼 CW 지문이 2개(로컬 1-10, 11-20)인 경우도 올바르게 처리:
  // 현재 로컬 번호가 어느 CW 슬롯 범위에 속하는지로 지문/blank-N 매핑을 결정한다.
  const cwSlots = moduleSlots.filter(s => s.isCompleteWords);
  const mcqSlots = moduleSlots.filter(s => !s.isCompleteWords);
  const cwRanges = cwSlots.map(s => ({
    question: s.question,
    localStart: s.start - moduleGlobalStart + 1,
    localEnd: s.start - moduleGlobalStart + 1 + s.count - 1,
    globalStart: s.start,
  }));
  const currentLocalNum = currentQuestionIndex + 1;
  const activeCwRange = cwRanges.find(r => currentLocalNum >= r.localStart && currentLocalNum <= r.localEnd) || null;
  // MC 문제의 슬롯 조회 (passageTitle 등 CMS 데이터 매핑용)
  const mcqSlotForLocal = (localNum: number) => {
    const global = moduleGlobalStart + localNum - 1;
    return mcqSlots.find(s => global >= s.start && global < s.start + s.count) || null;
  };

  const readingCompleteWordsQuestion = activeSection === 'Reading'
    ? (activeCwRange?.question || cwRanges[0]?.question || null)
    : null;
  const readingCompleteWordsConfig: FillBlankReviewConfig | null = activeSection === 'Reading' && readingCompleteWordsQuestion
    ? {
        id: readingCompleteWordsQuestion.id || `reading-complete-words-${activeModule}`,
        passageText: readingCompleteWordsQuestion.passageText,
        blanks: Array.isArray(readingCompleteWordsQuestion.blanks) ? readingCompleteWordsQuestion.blanks : [],
      }
    : null;

  // Build questions from result data (for Reading/Listening)
  const questions: ReviewQuestion[] = (() => {
    const qs: ReviewQuestion[] = [];
    const wrongQs = result.wrongAnswers;

    // 모듈 슬롯 기반 — 리뷰 문제 수 = 실제 TPO 모듈 문제 수와 정확히 일치
    // (CW 빈칸 확장 포함, 오답 매칭은 전역 연속 번호 기준)
    // cwRanges/mcqSlotForLocal은 컴포넌트 스코프에 정의됨
    const isCwLocalNum = (localNum: number) =>
      cwRanges.some(r => localNum >= r.localStart && localNum <= r.localEnd);

    // Total = 모듈 슬롯 수 (CMS 기준). 없으면 결과값 fallback
    const cmsCount = moduleSlots.reduce((sum, s) => sum + s.count, 0);
    const totalQ = cmsCount > 0 ? cmsCount : (result.totalQuestions || 0);

    // 모듈 시도 여부: 컴포넌트 스코프의 isModuleAttempted(공용, 모듈 전체 범위 기준)를 그대로 사용.
    // 예전에는 여기서 별도로 재계산했는데, Complete Words 지문/사이드바 쪽의
    // (버그가 있던) 좁은 범위 계산과 기준이 달라 같은 화면에서 서로 다른
    // "미답변" 판정이 나오는 원인이 되었다. 이제 한 군데(공용 변수)만 계산한다.
    const moduleGlobalEnd = moduleGlobalStart + totalQ - 1;
    const attemptedSection = isModuleAttempted || wrongQs.some(w => {
      const num = parseInt(String(w.questionId).replace(/^blank-/i, ''));
      return !isNaN(num) && num >= moduleGlobalStart && num <= moduleGlobalEnd;
    });

    for (let i = 0; i < totalQ; i++) {
      const qNum = i + 1; // 모듈 로컬 번호
      const globalQNum = moduleGlobalStart + i;
      const inCwRange = isCwLocalNum(qNum);
      const slot = inCwRange ? null : mcqSlotForLocal(qNum);
      const realQ = slot?.question;
      const wrong = wrongQs.find(w =>
        w.questionId === String(globalQNum) ||
        parseInt(w.questionId) === globalQNum ||
        (inCwRange && w.questionId === `blank-${globalQNum}`)
      );
      const isWrong = !!wrong;
      // 미답변 = 오답 기록이 없고 시도하지 않은 섹션의 문제 (회색 pill로 표시)
      // 정답 = 오답 기록이 없고 시도한 섹션의 문제
      const isUnanswered = !isWrong && !attemptedSection;
      const isCorrect = !isWrong && attemptedSection;

      if (realQ) {
        // Use real CMS question data
        const ca = isWrong ? (wrong?.correctAnswer || realQ.correctAnswer || 'A') : (realQ.correctAnswer || 'A');
        const isUnscored = ca === '(정답 미등록)';
        qs.push({
          id: realQ.id || `q-${i}`,
          number: qNum,
          text: realQ.questionText || realQ.text || `Question ${qNum}`,
          options: isUnscored ? [] : (realQ.options || (wrong ? generateOptions(wrong.correctAnswer, wrong.userAnswer) : ['Option A', 'Option B', 'Option C', 'Option D'])),
          userAnswer: isWrong ? (wrong?.userAnswer || '') : (realQ.correctAnswer || 'A'),
          correctAnswer: ca,
          explanation: wrong?.explanation,
          isCorrect,
          hasAudio: activeSection === 'Listening',
          audioText: realQ.scriptText || realQ.audioText || undefined,
          scriptText: realQ.scriptText,
          dictationBlanks: realQ.dictationBlanks,
          organization: realQ.organization,
          organizationBlanks: realQ.organizationBlanks,
          audioUrl: realQ.audioUrl,
          passageText: realQ.passageText || passageText,
          imageUrl: realQ.imageUrl,
          translation: realQ.translation || realQ.koreanTranslation,
          keyWords: realQ.keyWords || realQ.vocabulary,
          analysis: realQ.analysis || realQ.explanation,
          unscored: isUnscored,
          isUnanswered,
        });
      } else {
        // No CMS data — minimal placeholder. Wrong answers still show their detail below.
        const ca2 = wrong?.correctAnswer || 'A';
        const isUnscored2 = ca2 === '(정답 미등록)';
        qs.push({
          id: `correct-${i}`,
          number: i + 1,
          text: wrong?.questionText || `Question ${i + 1}`,
          options: isUnscored2 ? [] : (wrong ? generateOptions(wrong.correctAnswer, wrong.userAnswer) : ['Option A', 'Option B', 'Option C', 'Option D']),
          userAnswer: wrong?.userAnswer || 'A',
          correctAnswer: ca2,
          isCorrect,
          hasAudio: activeSection === 'Listening',
          audioText: activeSection === 'Listening' ? 'Audio transcript for this question.' : undefined,
          passageText: passageText,
          unscored: isUnscored2,
          isUnanswered,
        });
      }
    }
    
    // Add remaining wrong answers that weren't covered by the loop
    // Skip blank-N IDs (they belong to Complete Words / FillBlanks Q1-10, shown separately)
    wrongQs.forEach((wrong) => {
      // Skip FillBlanks entries (blank-1, blank-2, ...) — shown in Complete Words review
      if (/^blank-/i.test(wrong.questionId)) return;
      const alreadyAdded = qs.find(q => q.id === wrong.questionId || String(q.number) === wrong.questionId);
      if (!alreadyAdded) {
        const num = parseInt(wrong.questionId);
        // Only add if within the expected totalQ range (prevent extra pills beyond 20)
        if (!num || num < 1 || num > totalQ) return;
        qs.push({
          id: wrong.questionId,
          number: num,
          text: wrong.questionText,
          options: generateOptions(wrong.correctAnswer, wrong.userAnswer),
          userAnswer: wrong.userAnswer,
          correctAnswer: wrong.correctAnswer,
          explanation: wrong.explanation,
          isCorrect: false,
          hasAudio: activeSection === 'Listening',
          audioText: activeSection === 'Listening' ? 'Audio transcript for this question.' : undefined,
          passageText: passageText,
        });
      }
    });
    
    // Sort by question number and cap at totalQ to ensure exactly 20 pills
    qs.sort((a, b) => a.number - b.number);
    return qs.slice(0, totalQ);
  })();

  const showReadingCompleteWordsReview = activeSection === 'Reading' && !!activeCwRange && !!readingCompleteWordsConfig;

  // Determine total questions based on section/module
  const totalQuestions = questions.length;

  const currentQuestion = questions[currentQuestionIndex] || questions[0];
  const correctCount = questions.filter(q => q.isCorrect).length;
  // 정답/오답/미답변/unscored 개수
  const wrongCount = questions.filter(q => !q.isCorrect && !q.unscored && !q.isUnanswered).length;
  const unansweredCount = questions.filter(q => q.isUnanswered).length;
  const unscoredCount = questions.filter(q => q.unscored).length;

  // Calculate time display
  const timeMinutes = result.timeSpent ? Math.floor(result.timeSpent / 60) : 0;
  const timeSeconds = result.timeSpent ? result.timeSpent % 60 : 0;
  const timeDisplay = `${timeMinutes}'${String(timeSeconds).padStart(2, '0')}"`;

  const toggleBookmark = (qId: string) => {
    setBookmarkedQuestions(prev => {
      const next = new Set(prev);
      if (next.has(qId)) next.delete(qId);
      else next.add(qId);
      return next;
    });
  };

  // Reading review — 단어 뜻 언어 전환 핸들러
  const handleLanguageChange = (lang: 'en' | 'ko') => {
    setLanguage(lang);
    localStorage.setItem('wordLookupLanguage', lang);
  };

  // Reading review — 툴 + 색상 변경 핸들러
  const handleToolChange = (tool: 'highlight' | 'underline' | null, color?: string) => {
    setActiveTool(tool);
    if (color) setActiveColor(color);
  };

  // Reading review — 하이라이트/밑줄 모두 지우기
  const handleClearAllHighlights = async () => {
    setActiveTool(null);
    // DOM에서 <mark>, <u> 제거 (원래 텍스트로 복원)
    [passageRef.current].forEach(container => {
      if (!container) return;
      const marks = container.querySelectorAll('mark, u');
      marks.forEach(m => {
        const parent = m.parentNode;
        if (parent) {
          while (m.firstChild) {
            parent.insertBefore(m.firstChild, m);
          }
          parent.removeChild(m);
          parent.normalize();
        }
      });
    });
    // Supabase에서 삭제
    if (currentTestId && currentPassageKey) {
      await deleteAllHighlights(currentTestId, currentPassageKey);
    }
    setHighlights([]);
  };

  // Reading review — 지문 영역 mouseup 핸들러
  const handlePassageMouseUp = async (
    e: React.MouseEvent,
    passageText: string,
    testId: string,
    passageKey: string
  ) => {
    // Tools 버튼이 눌려(도구 영역 열림) 있을 때만 드래그 동작 — 밑줄/하이라이트/사전
    if (!toolsOpen) return;

    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;

    const selectedText = selection.toString().trim();
    if (!selectedText) return;

    const range = selection.getRangeAt(0);
    const words = selectedText.split(/\s+/);

    if (activeTool) {
      // 하이라이트/밑줄 적용
      const type = activeTool === 'highlight' ? 'h' : 'u';

      // 표시된 지문 텍스트에서 offset 계산 (JSON 파싱 후)
      const passageContent = parsePassageContent(passageText);
      const startOffset = passageContent.indexOf(selectedText);

      // DOM에 적용 — 항상 적용 (Complete Words처럼 offset 매칭이 안 되어도 시각적 하이라이트/밑줄)
      applyHighlightToRange(range, type, activeColor);

      // Supabase에 저장 — offset을 찾은 경우만 저장 (수강권 확인은 saveHighlight 내부에서 처리)
      if (startOffset !== -1) {
        const endOffset = startOffset + selectedText.length;
        const id = await saveHighlight({
          test_id: testId,
          passage_key: passageKey,
          start_offset: startOffset,
          end_offset: endOffset,
          type,
        });

        // 로컬 상태에 추가
        setHighlights(prev => [...prev, {
          id: id || undefined,
          test_id: testId,
          passage_key: passageKey,
          start_offset: startOffset,
          end_offset: endOffset,
          type,
          expires_at: '',
        }]);
      }

      selection.removeAllRanges();
    } else if (words.length === 1) {
      // 단어 팝업 표시 — 클릭한 단어 바로 아래에 표시
      const passageContent = parsePassageContent(passageText);
      setPopupData({
        word: selectedText,
        context: passageContent,
        x: e.clientX,
        y: e.clientY + 20,
      });
      selection.removeAllRanges();
    }
  };

  // Reset audio states on question change
  useEffect(() => {
    setIsPlaying(false);
    setAudioProgress(0);
    if (listeningAudioRef.current) listeningAudioRef.current.pause();
  }, [currentQuestionIndex]);

  // Reading review — 지문이 표시될 때 Supabase에서 하이라이트 로드
  useEffect(() => {
    if (activeSection !== 'Reading') return;
    if (!currentTestId || !currentPassageKey) return;

    let cancelled = false;
    loadHighlights(currentTestId, currentPassageKey)
      .then(loaded => {
        if (!cancelled) setHighlights(loaded);
      })
      .catch(() => {
        if (!cancelled) setHighlights([]);
      });

    return () => { cancelled = true; };
  }, [activeSection, currentTestId, currentPassageKey]);

  // Reading review — 하이라이트가 로드/변경되면 DOM에 복원
  useEffect(() => {
    if (activeSection !== 'Reading') return;
    if (!passageRef.current) return;

    const passageContent = parsePassageContent(currentQuestion?.passageText);
    if (passageContent) {
      restoreHighlights(passageRef.current, highlights, passageContent);
    }
  }, [highlights, activeSection, currentQuestion]);

  const sectionTabs: SectionTab[] = ['Reading', 'Listening'];

  const renderCompleteWordsPassage = () => {
    if (!readingCompleteWordsConfig) return null;

    const inputWidth = (blank: { answer: string; maxLength: number }) => `${Math.max(blank.maxLength || 3, (blank.answer || '').length) * 14 + 8}px`;

    const rawPassage = readingCompleteWordsConfig.passageText || '';
    
    // Normalize: convert [answer:maxLen] → [N] and build blanks array if needed
    let normalizedPassage = rawPassage;
    let extractedBlanks: { answer: string; maxLength: number }[] = readingCompleteWordsConfig.blanks || [];
    
    if (/\[[^\]]+:\d+\]/.test(rawPassage)) {
      // CMS format: word[answer:maxLen] → extract and replace with [N]
      const newBlanks: { answer: string; maxLength: number }[] = [];
      let idx = 0;
      normalizedPassage = rawPassage.replace(/\[([^\]]+):(\d+)\]/g, (_: string, answer: string, maxLen: string) => {
        newBlanks.push({ answer: answer.trim(), maxLength: parseInt(maxLen) });
        return `[${idx++}]`;
      });
      if (newBlanks.length > 0) extractedBlanks = newBlanks;
    }

    if (normalizedPassage) {
      const parts: React.ReactNode[] = [];
      const regex = /\[(\d+)\]/g;
      let lastIndex = 0;
      let match: RegExpExecArray | null;
      let key = 0;

      // 현재 CW 지문의 전역 blank 범위 (M1은 1-10, M2는 11-20 등).
      // 모듈 전환 시 이전 모듈 답변이 남아 보이지 않도록 반드시 이 범위만으로 판단해야 함.
      const rangeStart = activeCwRange?.globalStart ?? 1;

      // Complete Words 시도 여부: 모듈 전체 범위 기준 공용 플래그(isModuleAttempted)를 사용.
      // (예전에는 이 CW 10문항 구간에만 오답이 있는지로 좁게 판단해서, 그 구간을
      // 전부 맞히면 오답 기록이 없어 "시도 안 함(미답변)"으로 잘못 표시되는 버그가 있었음)
      const attemptedCompleteWords = isModuleAttempted;

      while ((match = regex.exec(normalizedPassage)) !== null) {
        const blankIndex = Number(match[1]);
        const blank = extractedBlanks[blankIndex];
        const beforeText = normalizedPassage.slice(lastIndex, match.index);

        if (beforeText) parts.push(<span key={`text-${key++}`}>{beforeText}</span>);
        if (blank) {
          // 전역 blank 번호(예: M2 첫 blank = 11)로 wrongAnswers 검색
          const globalBlankNum = rangeStart + blankIndex;
          const wrongEntry = result.wrongAnswers.find(w => {
            const id = (w.questionId || '').toLowerCase();
            if (id === String(globalBlankNum) || id === `blank-${globalBlankNum}` || id === `q${globalBlankNum}`
              || id === `reading-${globalBlankNum}` || id === `complete-words-${globalBlankNum}`) return true;
            // 범위 questionId ("11-20") + userAnswer 콤마 분리 지원
            const rangeMatch = id.match(/^(\d+)\s*-\s*(\d+)$/);
            if (rangeMatch) {
              const s = parseInt(rangeMatch[1]);
              const e = parseInt(rangeMatch[2]);
              return globalBlankNum >= s && globalBlankNum <= e && !!w.userAnswer?.split(',')[globalBlankNum - s];
            }
            return false;
          });
          const userAnswerForBlank = (() => {
            if (!wrongEntry) return null;
            const wid = (wrongEntry.questionId || '').toLowerCase();
            const rangeMatch = wid.match(/^(\d+)\s*-\s*(\d+)$/);
            if (rangeMatch) {
              const s = parseInt(rangeMatch[1]);
              return wrongEntry.userAnswer?.split(',')?.[globalBlankNum - s]?.trim() || null;
            }
            return wrongEntry.userAnswer?.trim() || null;
          })();

          // 3가지 상태: 정답(초록), 오답(빨강+취소선), 안 풼(회색)
          const isBlankWrong = !!wrongEntry && userAnswerForBlank !== blank.answer;
          const isBlankCorrect = !wrongEntry && attemptedCompleteWords;
          // 안 푼 경우 (시도 안 했거나, wrongEntry 없고 시도 안 함)

          parts.push(
            <span key={`blank-${blankIndex}`} className="inline-flex flex-col items-center mx-0.5 align-bottom">
              <span
                className={`inline-block border-b-2 px-1 text-xs font-bold min-w-[24px] text-center rounded-sm ${
                  isBlankWrong
                    ? 'border-red-500 text-red-700 bg-red-50'
                    : isBlankCorrect
                    ? 'border-green-500 text-green-700 bg-green-50'
                    : 'border-gray-400 text-gray-500 bg-gray-100'
                }`}
                style={{ minWidth: inputWidth(blank) }}
              >
                {blank.answer}
              </span>
              {isBlankWrong && userAnswerForBlank && (
                <span className="text-[9px] text-gray-400 line-through">{userAnswerForBlank}</span>
              )}
            </span>
          );
        }

        lastIndex = match.index + match[0].length;
      }

      // 버그 수정: lastIndex는 정규화된 문자열(normalizedPassage, [답:길이] → [번호]로
      // 치환되어 원본보다 짧음) 기준 위치인데, 예전 코드는 이걸 원본 raw 문자열
      // (readingCompleteWordsConfig.passageText, 치환 전이라 훨씬 김)과 비교/슬라이스했다.
      // 그 결과 이 조건이 거의 항상 참이 되어, 원본 텍스트의 뒷부분이 [정답:길이] 원본
      // 표기가 그대로 남은 채로 지문 끝에 중복 출력되는 버그가 있었다.
      // → 반드시 같은 문자열(normalizedPassage)을 기준으로 비교/슬라이스해야 한다.
      if (lastIndex < normalizedPassage.length) {
        parts.push(<span key={`text-${key++}`}>{normalizedPassage.slice(lastIndex)}</span>);
      }

      return parts;
    }

    if (readingCompleteWordsConfig.fallbackSegments) {
      return readingCompleteWordsConfig.blanks.flatMap((blank, index) => {
        const nodes: React.ReactNode[] = [];
        const prefix = readingCompleteWordsConfig.fallbackSegments?.[index];
        const suffix = index === readingCompleteWordsConfig.blanks.length - 1
          ? readingCompleteWordsConfig.fallbackSegments?.[index + 1]
          : null;

        if (prefix) nodes.push(<span key={`segment-${index}`}>{prefix}</span>);
        nodes.push(
          <input
            key={`fallback-blank-${index}`}
            type="text"
            readOnly
            disabled
            value={blank.answer}
            className="gap-input filled"
            style={{ width: inputWidth(blank) }}
          />
        );
        if (suffix) nodes.push(<span key={`segment-tail-${index}`}>{suffix}</span>);

        return nodes;
      });
    }

    return null;
  };

  // Module tab label helper
  const getModuleTabLabel = (mod: number) => {
    return `Module ${mod}`;
  };

  return (
    <div className={`fixed inset-0 bg-white dark:bg-gray-900 z-50 flex flex-col overflow-hidden ${darkMode ? 'dark' : ''}`}>
      {/* Top bar */}
      <div className="border-b border-gray-200 dark:border-gray-700 px-4 md:px-6 py-2 shrink-0">
        <button
          onClick={onBack}
          className="flex items-center gap-1 text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-gray-100 transition-colors mb-1"
        >
          <ChevronLeft className="w-4 h-4" />
          <span className="text-xs font-medium">Back</span>
        </button>

        {/* Section Tabs */}
        <div className="flex justify-center mb-1 md:mb-2">
          <div className="inline-flex bg-gray-100 dark:bg-gray-800 rounded-full p-0.5">
            {sectionTabs.map(tab => (
              <button
                key={tab}
                className={`px-3 md:px-6 py-1.5 md:py-2 rounded-full text-xs md:text-sm font-bold transition-all cursor-pointer ${
                  activeSection === tab
                    ? 'bg-[#1e6b73] text-white'
                    : 'text-gray-600 dark:text-gray-300 hover:text-gray-800 dark:hover:text-gray-100'
                }`}
                style={{
                  backgroundColor: activeSection === tab ? themeColor : undefined
                }}
                onClick={() => { setActiveSection(tab); setCurrentQuestionIndex(0); }}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {/* Module/Task Tabs */}
        <div className="flex items-center justify-center">
          <div className="flex gap-3 md:gap-4">
            {[1, 2].map(mod => (
              <button
                key={mod}
                onClick={() => { setActiveModule(mod); setCurrentQuestionIndex(0); }}
                className={`text-xs md:text-base font-medium pb-1 md:pb-1.5 border-b-2 transition-all ${
                  activeModule === mod
                    ? 'border-gray-900 text-gray-900 dark:border-gray-100 dark:text-gray-100'
                    : 'border-transparent text-gray-400 hover:text-gray-600 dark:hover:text-gray-300'
                }`}
              >
                {getModuleTabLabel(mod)}
              </button>
            ))}
          </div>
        </div>

        {/* Question Navigation + Stats */}
        <div className="relative flex flex-wrap items-center justify-center mt-2 gap-2">
          {/* Question Pills only — flex-wrap 허용 */}
          <div className="flex flex-wrap gap-1.5 justify-center items-center">
            {(activeSection === 'Reading' || activeSection === 'Listening') && questions.map((q, idx) => {
              const isCurrent = idx === currentQuestionIndex;
              const isCorrect = q.isCorrect;
              const fam = resultType === 'test' ? 'test' : resultType === 'training' ? 'training' : 'tpo';
              const hasVideo = tpoNumber ? sectionVideoKeys.has(`${fam}:${tpoNumber}:${activeSection.toLowerCase()}:${q.number}`) : false;
              return (
                <button
                  key={q.id}
                  onClick={() => setCurrentQuestionIndex(idx)}
                  className={`relative w-7 h-7 md:w-9 md:h-9 rounded-full text-[11px] md:text-sm font-bold flex items-center justify-center transition-all ${
                    isCurrent
                      ? 'text-white shadow-lg scale-110'
                      : q.unscored
                      ? 'bg-amber-50 text-amber-600 border border-amber-200 hover:bg-amber-100'
                      : isCorrect
                      ? 'bg-emerald-50 text-emerald-600 border border-emerald-200 hover:bg-emerald-100'
                      : q.isUnanswered
                      ? 'bg-gray-100 text-gray-400 border border-gray-200 hover:bg-gray-200'
                      : 'bg-red-50 text-red-600 border border-red-200 hover:bg-red-100'
                  }`}
                  style={{
                    backgroundColor: isCurrent ? themeColor : undefined,
                    borderColor: isCurrent ? themeColor : undefined
                  }}
                  title={`Q${q.number} — ${q.unscored ? '정답 미등록' : isCorrect ? '정답' : q.isUnanswered ? '미답변' : '오답'}${hasVideo ? ' · 🎥 영상 있음' : ''}`}
                >
                  Q{q.number}
                  {hasVideo && (
                    <span
                      className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full ring-2 ring-white dark:ring-gray-900"
                      style={{ backgroundColor: '#dc2626' }}
                      aria-label="영상 있음"
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Reading controls: Tools + colors + DarkMode + actions — always inline */}
          {activeSection === 'Reading' && (
            <div className="flex items-center gap-2 shrink-0 flex-nowrap overflow-x-auto max-w-full">
              <button
                onClick={() => setToolsOpen(!toolsOpen)}
                className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-colors shrink-0 ${
                  toolsOpen
                    ? 'bg-[#1e6b73] text-white shadow-sm'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-200 dark:hover:bg-gray-600'
                }`}
              >
                Tools
              </button>

              {toolsOpen && (
                <div className="shrink-0">
                  <ReadingReviewToolbar
                    activeTool={activeTool}
                    activeColor={activeColor}
                    onToolChange={handleToolChange}
                    onClearAll={handleClearAllHighlights}
                    language={language}
                    onLanguageChange={handleLanguageChange}
                    colorsOnly
                  />
                </div>
              )}

              <button
                onClick={() => setDarkMode(!darkMode)}
                className={`p-1.5 rounded-lg transition-colors shrink-0 ${
                  darkMode
                    ? 'bg-gray-700 text-yellow-300'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-200 dark:hover:bg-gray-600'
                }`}
                title={darkMode ? '라이트 모드' : '다크 모드'}
              >
                {darkMode ? <Sun size={16} /> : <Moon size={16} />}
              </button>

              {toolsOpen && (
                <div className="shrink-0">
                  <ReadingReviewActions
                    onClearAll={handleClearAllHighlights}
                    language={language}
                    onLanguageChange={handleLanguageChange}
                    resetKey={`${activeSection}-${currentQuestionIndex}`}
                  />
                </div>
              )}
            </div>
          )}

          {/* Listening / Writing / Speaking — Tools(하이라이트/밑줄/사전) + DarkMode */}
          {activeSection !== 'Reading' && (
            <div className="flex items-center gap-2 shrink-0 flex-nowrap overflow-x-auto max-w-full">
              <button
                onClick={() => setToolsOpen(!toolsOpen)}
                className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-colors shrink-0 ${
                  toolsOpen
                    ? 'bg-[#1e6b73] text-white shadow-sm'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-200 dark:hover:bg-gray-600'
                }`}
              >
                Tools
              </button>

              {toolsOpen && (
                <div className="shrink-0">
                  <ReadingReviewToolbar
                    activeTool={activeTool}
                    activeColor={activeColor}
                    onToolChange={handleToolChange}
                    onClearAll={handleClearAllHighlights}
                    language={language}
                    onLanguageChange={handleLanguageChange}
                    colorsOnly
                  />
                </div>
              )}

              {toolsOpen && (
                <div className="shrink-0">
                  <ReadingReviewActions
                    onClearAll={handleClearAllHighlights}
                    language={language}
                    onLanguageChange={handleLanguageChange}
                    resetKey={`${activeSection}-${currentQuestionIndex}`}
                  />
                </div>
              )}

              <button
                onClick={() => setDarkMode(!darkMode)}
                className={`p-1.5 rounded-lg transition-colors shrink-0 ${
                  darkMode
                    ? 'bg-gray-700 text-yellow-300'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-200 dark:hover:bg-gray-600'
                }`}
                title={darkMode ? '라이트 모드' : '다크 모드'}
              >
                {darkMode ? <Sun size={16} /> : <Moon size={16} />}
              </button>
            </div>
          )}

          {/* Stats — 자연스러운 flex flow */}
          <div className="hidden md:flex items-center gap-3 text-xs text-gray-600 dark:text-gray-300 shrink-0 ml-auto">
            {(
              <div className="flex items-center gap-2 flex-wrap">
                <div className="flex items-center gap-2 px-2.5 py-1 bg-gray-100 dark:bg-gray-800 rounded-lg">
                  <span className="text-gray-500 dark:text-gray-400 text-sm">Score</span>
                  <strong className="text-gray-900 dark:text-gray-100 text-sm">{correctCount}<span className="text-gray-400 font-normal">/{totalQuestions}</span></strong>
                  <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                    correctCount/totalQuestions >= 0.8 ? 'bg-green-100 text-green-700' :
                    correctCount/totalQuestions >= 0.6 ? 'bg-yellow-100 text-yellow-700' :
                    'bg-red-100 text-red-700'
                  }`}>{Math.round(correctCount/totalQuestions*100)}%</span>
                </div>
                {/* 정답/오답/미답변/unscored 개수 배지 — 사용자가 한눈에 파악 가능 */}
                <div className="flex items-center gap-1 text-[10px] font-bold">
                  <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700">맞은 {correctCount}</span>
                  <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-700">틀린 {wrongCount}</span>
                  <span className="px-1.5 py-0.5 rounded bg-gray-200 text-gray-600">안 푼 {unansweredCount}</span>
                  {unscoredCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-700">미채점 {unscoredCount}</span>
                  )}
                </div>
              </div>
            )}
            <span>
              Time: <strong className="text-gray-900 dark:text-gray-100">{timeDisplay}</strong>
            </span>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto">
        {/* ===== READING / LISTENING CONTENT ===== */}
        {(activeSection === 'Reading' || activeSection === 'Listening') && (
          showReadingCompleteWordsReview ? (
            <div className="max-w-6xl mx-auto px-4 md:px-6 py-3 flex flex-col md:flex-row gap-4">
              <div className="flex-1 min-w-0">
                <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 p-3 md:p-5 shadow-sm">
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <p className="text-xs text-gray-500 dark:text-gray-400">
                        {activeCwRange ? `Q${activeCwRange.localStart}-Q${activeCwRange.localEnd}` : (readingCompleteWordsQuestion ? getQuestionRangeLabel(readingCompleteWordsQuestion, 1) : 'Q1-Q10')}
                      </p>
                      <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100 mt-0.5">Complete Words</h3>
                    </div>
                    <button
                      onClick={() => toggleBookmark(readingCompleteWordsConfig?.id || '')}
                      className="flex items-center gap-1 text-xs text-gray-500 hover:text-yellow-500 transition-colors"
                    >
                      {bookmarkedQuestions.has(readingCompleteWordsConfig?.id || '') ? (
                        <Star className="w-3.5 h-3.5 text-yellow-500 fill-yellow-500" />
                      ) : (
                        <StarOff className="w-3.5 h-3.5" />
                      )}
                      <span>{bookmarkedQuestions.has(readingCompleteWordsConfig?.id || '') ? 'Bookmarked' : 'Bookmark'}</span>
                    </button>
                  </div>

                  <p className="mb-3 text-base md:text-lg text-black dark:text-gray-100 font-bold text-center">
                    Fill in the missing letters in the paragraph.
                  </p>

                  <div
                    ref={passageRef}
                    className="text-sm md:text-lg leading-[1.7] text-black dark:text-gray-100"
                    style={{ wordWrap: 'break-word', overflowWrap: 'break-word' }}
                    onMouseUp={(e) => {
                      // Complete Words passageText의 [answer:maxLen] → answer 로 정규화하여 offset 매칭
                      const rawPassage = readingCompleteWordsConfig?.passageText || '';
                      const normalizedForLookup = rawPassage.replace(/\[([^\]]+):(\d+)\]/g, '$1');
                      handlePassageMouseUp(e, normalizedForLookup, currentTestId, `${currentPassageKey}-complete-words`);
                    }}
                  >
                    {renderCompleteWordsPassage()}
                  </div>
                </div>

                <div className="flex justify-between mt-4 pb-3">
                  <button
                    onClick={() => setCurrentQuestionIndex(Math.max(0, currentQuestionIndex - 1))}
                    disabled={currentQuestionIndex === 0}
                    className="px-4 py-2 rounded-lg text-sm font-medium border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                  >
                    ← Previous
                  </button>
                  <button
                    onClick={() => setCurrentQuestionIndex(Math.min(totalQuestions - 1, currentQuestionIndex + 1))}
                    disabled={currentQuestionIndex === totalQuestions - 1}
                    className="px-4 py-2 rounded-lg text-sm font-medium text-white disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                    style={{ backgroundColor: themeColor }}
                  >
                    Next →
                  </button>
                </div>
              </div>

              <div className="w-full md:w-80 shrink-0">
                <div className="bg-gray-50 dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-4 sticky top-4">
                  <h4 className="text-sm font-bold text-gray-800 dark:text-gray-100 mb-3">Review Note</h4>
                  <p className="text-sm text-gray-600 dark:text-gray-300 leading-relaxed mb-4">
                    Reading Module {activeModule}의 {activeCwRange ? `Q${activeCwRange.localStart}-Q${activeCwRange.localEnd}` : 'Q1-Q10'}은 TPO 기준 Complete Words 유형입니다. 빈칸별로 내 답 / 정답 / 미답변을 구분해 표시합니다.
                  </p>
                  <div className="space-y-2">
                    {(() => {
                      // Parse blanks from CMS format if needed
                      const rawP = readingCompleteWordsConfig?.passageText || '';
                      let displayBlanks = readingCompleteWordsConfig?.blanks || [];
                      if (/\[[^\]]+:\d+\]/.test(rawP)) {
                        const parsed: {answer:string;maxLength:number}[] = [];
                        rawP.replace(/\[([^\]]+):(\d+)\]/g, (_:string, ans:string, ml:string) => {
                          parsed.push({answer:ans.trim(), maxLength:parseInt(ml)});
                          return '';
                        });
                        if (parsed.length > 0) displayBlanks = parsed;
                      }
                      // blank-N ID는 전역 슬롯 번호 기준 (CW2 지문이면 11부터 시작)
                      const globalBlankStart = activeCwRange?.globalStart ?? 1;
                      // 모듈 시도 여부: 컴포넌트 스코프의 isModuleAttempted(모듈 전체 범위 기준)를 재사용.
                      // (예전에는 이 CW 10문항 구간에만 오답이 있는지로 좁게 판단해서, 그 구간을
                      // 전부 맞히면 오답 기록이 없어 "시도 안 함(미답변)"으로 잘못 표시되는 버그가 있었음.
                      // 이 값은 상단 맞은/틀린/안 푼 배지와 지문 렌더링에서 쓰는 것과 동일한 값이라
                      // 세 곳의 판정이 항상 일치한다.)
                      const attemptedRange = isModuleAttempted;
                      return displayBlanks.map((blank, index) => {
                        const globalBlankNum = globalBlankStart + index;
                        const wrongEntry = result.wrongAnswers.find(w =>
                          w.questionId === `blank-${globalBlankNum}` || w.questionId === String(globalBlankNum)
                        );
                        // 정답: wrongEntry 없음 + 이 범위를 시도한 상태여야 함
                        const isCorrect = !wrongEntry && attemptedRange;
                        // 미답변: 이 범위를 아예 시도 안 함, 또는 채점 시 '(빈칸)' 기록
                        const isUnattempted = !wrongEntry && !attemptedRange;
                        // 미답변: 채점 시 '(빈칸)'으로 기록됨 — 오답과 구분해 회색 표시
                        const isOmitted = !!wrongEntry && (
                          wrongEntry.userAnswer === '(빈칸)' ||
                          wrongEntry.userAnswer === '(미답변)' ||
                          !wrongEntry.userAnswer
                        );
                        const isUnscoredBlank = !!wrongEntry && wrongEntry.correctAnswer === '(정답 미등록)';
                        const userAns = wrongEntry?.userAnswer || null;
                        const stateCls = isUnscoredBlank
                          ? 'border-amber-200 bg-amber-50'
                          : isCorrect
                            ? 'border-green-200 bg-green-50'
                            : (isOmitted || isUnattempted)
                              ? 'border-gray-200 bg-gray-50'
                              : 'border-red-200 bg-red-50';
                        const stateTextCls = isUnscoredBlank
                          ? 'text-amber-700'
                          : isCorrect
                            ? 'text-green-700'
                            : (isOmitted || isUnattempted)
                              ? 'text-gray-500'
                              : 'text-red-700';
                        return (
                          <div key={`answer-key-${index}`} className={`flex items-center justify-between rounded-lg border px-3 py-2 text-sm ${stateCls}`}>
                            <span className="text-gray-500">Q{globalBlankNum}</span>
                            <div className="flex items-center gap-2">
                              {!isCorrect && !isOmitted && !isUnattempted && userAns && (
                                <span className="text-xs text-red-400 line-through">{userAns}</span>
                              )}
                              {(isOmitted || isUnattempted) && (
                                <span className="text-xs text-gray-400">미답변</span>
                              )}
                              <span className={`font-semibold ${stateTextCls}`}>
                                {blank.answer || '(정답 미등록)'}
                              </span>
                              {isUnscoredBlank
                                ? <span className="text-xs text-amber-500">채점불가</span>
                                : isCorrect
                                  ? <Check className="w-3.5 h-3.5 text-green-500" />
                                  : (isOmitted || isUnattempted)
                                    ? <span className="w-3.5 h-3.5 rounded-full bg-gray-300 inline-block" />
                                    : <X className="w-3.5 h-3.5 text-red-500" />
                              }
                            </div>
                          </div>
                        );
                      });
                    })()}
                  </div>
                </div>
              </div>
            </div>
          ) : (
          <div className="max-w-7xl mx-auto px-4 md:px-6 py-3 flex flex-col md:flex-row gap-4">
            {/* Left Panel: Passage (for Reading) - Equal width 50% */}
            {activeSection === 'Reading' && (
              <div className="w-full md:w-1/2 order-1 md:order-none flex flex-col gap-2">
                <div
                  ref={passageRef}
                  className="bg-gray-50 dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-3 md:p-4 h-full overflow-y-auto"
                  style={{ maxHeight: '62vh' }}
                  onMouseUp={(e) => handlePassageMouseUp(e, currentQuestion?.passageText || '', currentTestId, currentPassageKey)}
                >
                  {(() => {
                    // Use passageText from the already-correctly-mapped currentQuestion
                    // (currentQuestion is built with correct CMS offset for Q11-20)
                    const rawPassage = currentQuestion?.passageText || null;

                    // Also try to get passageTitle from the mapped CMS question
                    // 전역 슬롯으로 현재 로컬 번호의 CMS 문제를 조회 (CW 빈칸 수/지문 개수와 무관하게 정확)
                    const mappedCmsQ = mcqSlotForLocal(currentLocalNum)?.question || null;
                    const passageTitle = mappedCmsQ?.passageTitle || null;

                    // Parse JSON template if needed
                    const passageContent = parsePassageContent(rawPassage) || null;

                    return passageContent ? (
                      <>
                        {passageTitle && (
                          <h4 className="text-lg md:text-xl font-bold text-gray-900 dark:text-gray-100 mb-3">{passageTitle}</h4>
                        )}
                        {/* 텍스트는 ref 콜백으로 주입 — 하이라이트(mark/u) DOM 직접 조작과
                            React 자식 렌더가 충돌해 insertBefore NotFoundError가 나던 것을 방지.
                            React는 빈 <p>만 관리하고, 텍스트는 dataset 비교로 같을 때 재주입하지 않아
                            하이라이트가 유지됨 */}
                        <p
                          ref={(el) => {
                            if (el && el.dataset.passage !== passageContent) {
                              el.dataset.passage = passageContent;
                              el.textContent = passageContent;
                            }
                          }}
                          className="text-sm md:text-lg font-medium text-gray-800 dark:text-gray-100 leading-relaxed whitespace-pre-wrap"
                        />
                      </>
                    ) : (
                      <p className="text-sm text-gray-400 dark:text-gray-500 italic">지문을 불러올 수 없습니다.</p>
                    );
                  })()}
                </div>
              </div>
            )}

            {/* Left Panel: Audio Player (for Listening) - Equal width 50% */}
            {activeSection === 'Listening' && (() => {
              // currentQuestion에서 직접 데이터 사용 — 모듈 필터링 후에도 올바른 문제 데이터 보장
              // realQ(slot) 매핑이 실패한 경우 CMS 섹션에서 직접 조회하는 fallback 포함
              const cmsFallbackQ = mcqSlotForLocal(currentQuestionIndex + 1)?.question || null;
              const transcript = currentQuestion?.scriptText || currentQuestion?.audioText || cmsFallbackQ?.scriptText || cmsFallbackQ?.audioText;
              const translation = currentQuestion?.translation || cmsFallbackQ?.translation;
              const keyWords: string[] = currentQuestion?.keyWords || cmsFallbackQ?.keyWords || [];
              const analysis = currentQuestion?.analysis || currentQuestion?.explanation || cmsFallbackQ?.analysis || cmsFallbackQ?.explanation;
              return (
                <div className="w-full md:w-1/2 order-1 md:order-none">
                  <div className="bg-gray-50 dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-4 md:p-5 h-full overflow-y-auto">
                    {/* Listening Image (CMS) — full face visible */}
                    {currentQuestion?.imageUrl ? (
                      <div className="rounded-lg overflow-hidden mb-4 border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-700 flex items-center justify-center" style={{ maxHeight: '320px' }}>
                        <img
                          src={currentQuestion.imageUrl}
                          alt="Listening question context"
                          className="w-full h-auto object-contain"
                          style={{ maxHeight: '320px' }}
                        />
                      </div>
                    ) : (
                      <div className="rounded-lg mb-4 border-2 border-dashed border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-700 flex items-center justify-center text-gray-300 dark:text-gray-500 text-xs" style={{ height: '180px' }}>
                        No image
                      </div>
                    )}

                    {/* Audio Player — UniversalAudioPlayer: URL 변경 시 자동 reload.
                        모바일에선 우하단 위젯(Play 버튼)으로 대체하므로 숨김 */}
                    {(currentQuestion?.audioUrl || cmsFallbackQ?.audioUrl) ? (
                      <div className="mb-3 hidden md:block">
                        <UniversalAudioPlayer
                          key={`listen-audio-${currentQuestionIndex}`}
                          audioUrl={currentQuestion?.audioUrl || cmsFallbackQ?.audioUrl}
                          qNum={currentQuestionIndex + 1}
                          label="Play Audio"
                          color="#0d3b4a"
                          onTimeUpdate={(t, d) => { setAudioCurrentTime(t); if (d) setAudioDuration(d); }}
                          onEnded={() => setAudioCurrentTime(0)}
                        />
                      </div>
                    ) : (
                      <div className="mb-3 text-xs text-gray-400 italic px-1">
                        CMS에 등록된 오디오가 없습니다.
                      </div>
                    )}

                    {/* Script Sync — 타임스탬프 있을 때 문장 단위 하이라이트 (오디오 재생 싱크) */}
                    {transcript && (currentQuestion as any)?.sentenceTimestamps && (() => {
                      const ts: Array<{ start: number; end: number }> = (currentQuestion as any).sentenceTimestamps;
                      if (!Array.isArray(ts) || ts.length === 0) return null;
                      // Narrator 줄 제거 + 문장 분할 (ReviewAssistantPanel과 동일 규칙)
                      const lines = transcript.split('\n').map(l => l.trim()).filter(l => l && !/^Narrator\s*:/i.test(l));
                      const joined = lines.join(' ');
                      const sentences = (joined.match(/[^.!?]+[.!?]+["']?\s*/g) || [joined]).map(s => s.trim()).filter(s => s.length > 1);
                      // 타임스탬프 개수와 문장 수가 다르면 하이라이트 안 함 (매칭 어긋남 방지)
                      if (sentences.length !== ts.length) return null;
                      // 현재 재생 시간이 속한 문장 인덱스
                      let activeIdx = -1;
                      for (let i = 0; i < ts.length; i++) {
                        if (audioCurrentTime >= ts[i].start) activeIdx = i; else break;
                      }
                      return (
                        <div className="mt-4 border-t border-gray-200 dark:border-gray-700 pt-3">
                          <p className="text-xs font-bold text-[#2d7a7c] uppercase tracking-wide mb-2">🎵 Script Sync</p>
                          <div className="space-y-1.5">
                            {sentences.map((s, i) => (
                              <p
                                key={i}
                                className={`text-sm leading-relaxed rounded-lg px-2 py-1 transition-colors cursor-pointer ${
                                  i === activeIdx
                                    ? 'bg-[#2d7a7c]/15 text-[#0d3b4a] dark:text-[#5fbfc4] font-medium'
                                    : 'text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700'
                                }`}
                              >
                                {s}
                              </p>
                            ))}
                          </div>
                        </div>
                      );
                    })()}

                    {/* Dictation — 리스닝 스크립트 빈칸 채우기 */}
                    {transcript && (() => {
                      const blankList = ((currentQuestion?.dictationBlanks || cmsFallbackQ?.dictationBlanks || '').split(',').map((w: string) => w.trim()).filter(Boolean));
                      const blankSet = new Set(blankList.map((w: string) => w.toLowerCase()));
                      const tokens = transcript.split(/(\s+)/);
                      let blankIdx = 0;
                      return (
                        <div className="mt-4 border-t border-gray-200 dark:border-gray-700 pt-3">
                          <div className="flex items-center justify-between mb-2">
                            <p className="text-xs font-bold text-[#2d7a7c] uppercase tracking-wide">✨ Dictation</p>
                            {blankList.length > 0 && (
                              <div className="flex gap-2">
                                <button
                                  onClick={() => setDictationChecked(!dictationChecked)}
                                  className="text-xs px-2 py-1 rounded bg-[#2d7a7c] text-white hover:bg-[#1e5a5c]"
                                >
                                  {dictationChecked ? '정답 숨기기' : '정답 확인'}
                                </button>
                                <button
                                  onClick={() => { setDictationAnswers({}); setDictationChecked(false); }}
                                  className="text-xs px-2 py-1 rounded border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
                                >
                                  초기화
                                </button>
                              </div>
                            )}
                          </div>
                          <p className="text-sm leading-relaxed text-gray-800 dark:text-gray-100 whitespace-pre-wrap">
                            {blankList.length === 0 ? (
                              transcript
                            ) : (
                              tokens.map((token, i) => {
                                const lower = token.toLowerCase().replace(/[^a-z0-9']/g, '');
                                if (lower && blankSet.has(lower)) {
                                  const idx = blankIdx++;
                                  const userAns = dictationAnswers[idx] || '';
                                  const isCorrect = userAns.toLowerCase().trim() === lower;
                                  return (
                                    <input
                                      key={i}
                                      type="text"
                                      value={userAns}
                                      onChange={(e) => setDictationAnswers({ ...dictationAnswers, [idx]: e.target.value })}
                                      className={`inline-block mx-1 px-2 py-0.5 border rounded text-sm ${
                                        dictationChecked
                                          ? (isCorrect
                                            ? 'border-emerald-400 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300'
                                            : 'border-red-400 bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-300')
                                          : 'border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100'
                                      }`}
                                      style={{ width: `${Math.max(60, token.length * 10)}px` }}
                                      placeholder="..."
                                    />
                                  );
                                }
                                return <span key={i}>{token}</span>;
                              })
                            )}
                          </p>
                          {blankList.length > 0 && dictationChecked && (
                            <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">
                              빈칸: {blankList.join(', ')}
                            </p>
                          )}
                        </div>
                      );
                    })()}

                    {/* Organization — 구조/요약 빈칸 채우기 (Announcement/Conversation/Lecture용) */}
                    {(() => {
                      const orgText = currentQuestion?.organization;
                      if (!orgText) return null;
                      const orgBlankList = (currentQuestion?.organizationBlanks || '').split(',').map((w: string) => w.trim()).filter(Boolean);
                      const orgBlankSet = new Set(orgBlankList.map((w: string) => w.toLowerCase()));
                      const tokens = orgText.split(/(\s+)/);
                      let blankIdx = 0;
                      return (
                        <div className="mt-4 border-t border-gray-200 dark:border-gray-700 pt-3">
                          <div className="flex items-center justify-between mb-2">
                            <p className="text-xs font-bold text-[#2d7a7c] uppercase tracking-wide">📋 Organization</p>
                            {orgBlankList.length > 0 && (
                              <div className="flex gap-2">
                                <button
                                  onClick={() => setOrgChecked(!orgChecked)}
                                  className="text-xs px-2 py-1 rounded bg-[#2d7a7c] text-white hover:bg-[#1e5a5c]"
                                >
                                  {orgChecked ? '정답 숨기기' : '정답 확인'}
                                </button>
                                <button
                                  onClick={() => { setOrgAnswers({}); setOrgChecked(false); }}
                                  className="text-xs px-2 py-1 rounded border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
                                >
                                  초기화
                                </button>
                              </div>
                            )}
                          </div>
                          <p className="text-sm leading-relaxed text-gray-800 dark:text-gray-100 whitespace-pre-wrap">
                            {orgBlankList.length === 0 ? (
                              orgText
                            ) : (
                              tokens.map((token, i) => {
                                const lower = token.toLowerCase().replace(/[^a-z0-9']/g, '');
                                if (lower && orgBlankSet.has(lower)) {
                                  const idx = blankIdx++;
                                  const userAns = orgAnswers[idx] || '';
                                  const isCorrect = userAns.toLowerCase().trim() === lower;
                                  return (
                                    <input
                                      key={i}
                                      type="text"
                                      value={userAns}
                                      onChange={(e) => setOrgAnswers({ ...orgAnswers, [idx]: e.target.value })}
                                      className={`inline-block mx-1 px-2 py-0.5 border rounded text-sm ${
                                        orgChecked
                                          ? (isCorrect
                                            ? 'border-emerald-400 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300'
                                            : 'border-red-400 bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-300')
                                          : 'border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100'
                                      }`}
                                      style={{ width: `${Math.max(60, token.length * 10)}px` }}
                                      placeholder="..."
                                    />
                                  );
                                }
                                return <span key={i}>{token}</span>;
                              })
                            )}
                          </p>
                          {orgBlankList.length > 0 && orgChecked && (
                            <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">
                              빈칸: {orgBlankList.join(', ')}
                            </p>
                          )}
                        </div>
                      );
                    })()}

                  </div>
                </div>
              );
            })()}

            {/* Right: Question Content - Equal width 50% */}
            <div className="w-full md:w-1/2 shrink-0 order-2 md:order-none">
              <>
                <div
                  key={currentQuestion?.id}
                  className="animate-[fadeIn_0.2s_ease-out]"
                >
                  <p className="text-xs md:text-sm font-medium text-gray-500 dark:text-yellow-300 mb-2 md:mb-3">
                    Question {currentQuestionIndex + 1} of {totalQuestions}
                  </p>

                  <p className="text-sm md:text-lg font-semibold text-gray-900 dark:text-gray-50 mb-3 md:mb-4 leading-relaxed">
                    {currentQuestion?.text}
                  </p>

                  <div className="space-y-2 mb-4 md:mb-5">
                    {currentQuestion?.unscored ? (
                      // 정답 미등록 — 채점 불가 안내 배너
                      <div className="rounded-lg border-2 border-dashed border-amber-300 dark:border-amber-600 bg-amber-50 dark:bg-amber-900/30 p-4 md:p-5">
                        <div className="flex items-start gap-3">
                          <div className="shrink-0 w-9 h-9 rounded-full bg-amber-100 dark:bg-amber-800 flex items-center justify-center">
                            <svg className="w-5 h-5 text-amber-600 dark:text-amber-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/>
                              <line x1="12" y1="9" x2="12" y2="13"/>
                              <line x1="12" y1="17" x2="12.01" y2="17"/>
                            </svg>
                          </div>
                          <div className="flex-1">
                            <p className="text-sm md:text-base font-bold text-amber-800 dark:text-amber-200 mb-1">
                              채점 불가 — CMS에 정답 미등록
                            </p>
                            <p className="text-xs md:text-sm text-amber-700 dark:text-amber-300 leading-relaxed">
                              이 문제는 CMS에 정답(correctAnswer)이 등록되어 있지 않아 자동 채점에서 제외되었습니다.
                              <br />
                              CMS 관리 화면에서 해당 문제의 정답을 등록해 주세요. 정답 등록 후 다시 풀면 정상적으로 채점됩니다.
                            </p>
                            {currentQuestion?.userAnswer && currentQuestion.userAnswer !== '(미답변)' && (
                              <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">
                                제출한 답: <strong>{currentQuestion.userAnswer}</strong>
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    ) : (
                    currentQuestion?.options.map((option, idx) => {
                      // 옵션에서 A./B./C./D. 접두사 제거 (실제 시험 형식)
                      const cleanOption = option.replace(/^[A-D]\.\s*/, '');
                      const optionLetter = String.fromCharCode(65 + idx);
                      const isUserAnswer = cleanOption === currentQuestion.userAnswer || option === currentQuestion.userAnswer || optionLetter === currentQuestion.userAnswer;
                      const isCorrectAnswer = cleanOption === currentQuestion.correctAnswer || option === currentQuestion.correctAnswer || optionLetter === currentQuestion.correctAnswer;

                      return (
                        <div
                          key={idx}
                          className={`flex items-start gap-2 p-2 md:p-3 rounded-lg border transition-all ${
                            isCorrectAnswer
                              ? 'bg-emerald-50 dark:bg-emerald-900/40 border-emerald-200 dark:border-emerald-700'
                              : isUserAnswer && !currentQuestion.isCorrect
                              ? 'bg-red-50 dark:bg-red-900/40 border-red-200 dark:border-red-700'
                              : 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700'
                          }`}
                        >
                          <span className={`text-sm md:text-lg flex-1 ${
                            isCorrectAnswer
                              ? 'text-emerald-700 dark:text-emerald-300 font-semibold'
                              : isUserAnswer && !currentQuestion.isCorrect
                              ? 'text-red-700 dark:text-red-300 font-medium'
                              : 'text-gray-700 dark:text-gray-100 font-medium'
                          }`}>
                            {cleanOption}
                          </span>
                          {isCorrectAnswer && (
                            <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                          )}
                          {isUserAnswer && !currentQuestion.isCorrect && !isCorrectAnswer && (
                            <X className="w-4 h-4 text-red-500 shrink-0" />
                          )}
                        </div>
                      );
                    })
                    )}
                  </div>

                  {currentQuestion?.explanation && (
                    <div className="bg-blue-50 dark:bg-blue-900/30 border border-blue-200 dark:border-blue-700 rounded-lg p-3 mb-4">
                      <p className="text-xs font-bold text-blue-800 dark:text-blue-200 mb-1">Explanation</p>
                      <p className="text-xs text-blue-700 dark:text-blue-300">{currentQuestion.explanation}</p>
                    </div>
                  )}

                  {/* 선생님 강의 영상 + 관련 Board Q&A — 둘 다 자동으로 숨겨짐(해당 데이터 없으면) */}
                  {currentQuestion && tpoNumber && (() => {
                    const qKey = buildQuestionKey({
                      family:         (resultType === 'test' ? 'test' : resultType === 'training' ? 'training' : 'tpo'),
                      testNumber:     tpoNumber,
                      section:        activeSection.toLowerCase() as 'reading' | 'listening' | 'writing' | 'speaking',
                      questionNumber: currentQuestion.number,
                    });
                    return (
                      <div className="mb-4">
                        <VideoLectureButton
                          questionKey={qKey}
                          themeColor={themeColor}
                          onRequestLogin={onRequestLogin}
                        />
                        <RelatedBoardPosts questionKey={qKey} themeColor={themeColor} />
                      </div>
                    );
                  })()}

                  <div className="flex items-center justify-between border-t border-gray-200 dark:border-gray-700 pt-3">
                    {(() => {
                      // 정답 미등록(unscored)인 경우 — 채점 불가 표시
                      if (currentQuestion?.unscored) {
                        return (
                          <div className="flex flex-col gap-1 text-xs md:text-sm">
                            <span className="text-amber-600 dark:text-amber-400 font-semibold">
                              ⚠️ 미채점 (CMS 정답 미등록)
                            </span>
                            {currentQuestion?.userAnswer && currentQuestion.userAnswer !== '(미답변)' && (
                              <span className="text-gray-500">
                                제출한 답: <strong>{currentQuestion.userAnswer}</strong>
                              </span>
                            )}
                          </div>
                        );
                      }
                      // Convert full-text answer to letter (A/B/C/D) using option index
                      const toLetter = (ans: string | undefined) => {
                        if (!ans) return '-';
                        const opts = currentQuestion?.options || [];
                        const idx = opts.findIndex(o => o === ans);
                        if (idx >= 0) return String.fromCharCode(65 + idx);
                        // Already a letter?
                        if (/^[A-D]$/i.test(ans.trim())) return ans.trim().toUpperCase();
                        return ans;
                      };
                      return (
                        <div className="flex flex-col gap-1 text-xs md:text-sm">
                          <span className="text-gray-600">
                            My Answer: <strong className={currentQuestion?.isCorrect ? 'text-emerald-600' : 'text-red-600'}>
                              {toLetter(currentQuestion?.userAnswer)}
                            </strong>
                          </span>
                          <span className="text-gray-600">
                            Correct Answer: <strong className="text-emerald-600">
                              {toLetter(currentQuestion?.correctAnswer)}
                            </strong>
                          </span>
                        </div>
                      );
                    })()}
                    <button
                      onClick={() => toggleBookmark(currentQuestion?.id || '')}
                      className="flex items-center gap-1 text-xs text-gray-500 hover:text-yellow-500 transition-colors"
                    >
                      {bookmarkedQuestions.has(currentQuestion?.id || '') ? (
                        <Star className="w-3.5 h-3.5 text-yellow-500 fill-yellow-500" />
                      ) : (
                        <StarOff className="w-3.5 h-3.5" />
                      )}
                      <span>{bookmarkedQuestions.has(currentQuestion?.id || '') ? 'Bookmarked' : 'Bookmark'}</span>
                    </button>
                  </div>
                </div>
              </>

              {/* Navigation Buttons */}
              <div className="flex justify-between mt-3 md:mt-4 pb-3">
                <button
                  onClick={() => setCurrentQuestionIndex(Math.max(0, currentQuestionIndex - 1))}
                  disabled={currentQuestionIndex === 0}
                  className="px-4 py-2 rounded-lg text-sm font-medium border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                >
                  ← Previous
                </button>
                <button
                  onClick={() => setCurrentQuestionIndex(Math.min(totalQuestions - 1, currentQuestionIndex + 1))}
                  disabled={currentQuestionIndex === totalQuestions - 1}
                  className="px-4 py-2 rounded-lg text-sm font-medium text-white disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                  style={{ backgroundColor: themeColor }}
                >
                  Next →
                </button>
              </div>
            </div>
          </div>
          )
        )}

      </div>

      {/* Footer */}
      <div className="border-t border-gray-200 dark:border-gray-700 px-4 py-2 text-center text-xs text-gray-400 dark:text-gray-500 shrink-0">
        © {new Date().getFullYear()} TOEIC TPO Practice Platform. All Rights Reserved.
      </div>

      {/* AI 튜터 위젯 — History 리뷰 결과 화면. 우측 하단 FAB + 슬라이드인 팝업
          모든 섹션에서 pinnable=true — Listening/Reading 리뷰에서도 스크립트·지문을
          복습하면서 AI 튜터를 띄워놓을 수 있도록 고정 기능 확장 */}
      <ToeicAiWidget
        position="right"
        zIndex={60}
        contextLabel={`Review · ${activeSection} (Q${currentQuestionIndex + 1})`}
        pinnable={true}
        suggestedQuestions={
          activeSection === 'Reading'
            ? [
                '🔍 이 문제 정답의 근거가 지문 어디에 있어?',
                '❌ 내가 고른 보기가 왜 틀렸어? 함정 짚어줘',
                '✅ 정답과 매력적인 오답의 차이 설명해줘',
                '💡 이런 문제 유형(예: Inference / Vocabulary) 풀이 전략',
                '📚 지문의 핵심 단어·표현 뜻 알려줘',
              ]
            : activeSection === 'Listening'
            ? [
                '🎧 이 문제의 정답 단서가 들린 지점(키워드)을 짚어줘',
                '❌ 왜 내 답이 틀렸지? 들린 내용과 다른 이유',
                '🗣️ 화자의 태도·뉘앙스 분석해줘',
                '🧩 Main Idea / Attitude / Inference 문제 접근법',
                '📝 스크립트의 핵심 어휘·표현 5가지',
              ]
            : undefined
        }
      />

      {/* 단어 뜻 팝업 — 리딩 review에서 단어 클릭 시 표시 */}
      {popupData && (
        <WordPopup
          word={popupData.word}
          context={popupData.context}
          language={language}
          x={popupData.x}
          y={popupData.y}
          onClose={() => setPopupData(null)}
        />
      )}
    </div>
  );
}

// Helper function to generate options from correct and user answers
function generateOptions(correctAnswer: string, userAnswer: string): string[] {
  const options = [correctAnswer];
  if (userAnswer !== correctAnswer) {
    options.push(userAnswer);
  }
  const fillers = [
    'None of the above',
    'All of the above',
    'Cannot be determined',
    'Not mentioned in the passage'
  ];
  let i = 0;
  while (options.length < 4 && i < fillers.length) {
    if (!options.includes(fillers[i])) {
      options.push(fillers[i]);
    }
    i++;
  }
  return options.sort(() => Math.random() - 0.5);
}