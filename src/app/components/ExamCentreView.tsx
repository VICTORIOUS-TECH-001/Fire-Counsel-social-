import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  Lightbulb,
  Lock,
  Play,
  Plus,
  Scale,
  ScrollText,
  X,
} from 'lucide-react';
import { useApp } from '../AppContext';
import type {
  ExamDifficulty,
  ExamFormat,
  ExamRecord,
  MarkingOption,
  StudySourceType,
} from '../../shared/types';

type ExamScreen = 'hub' | 'builder-sources' | 'builder-settings' | 'active' | 'results';

export function ExamCentreView() {
  const { data, selectedExamId, setSelectedExamId, setRoute, apiFetch, t, pushToast } = useApp();

  const [screen, setScreen] = useState<ExamScreen>('hub');
  const [courseId, setCourseId] = useState('course-contract');
  const [sourceTypeFilter, setSourceTypeFilter] = useState<StudySourceType | 'all'>('all');
  const [selectedSourceIds, setSelectedSourceIds] = useState<string[]>([
    'src-offer-acceptance',
    'src-carlill',
    'src-ng-contract-notes',
  ]);

  // Step 2 settings
  const [examTitle, setExamTitle] = useState('Contract Law — Practice Exam');
  const [format, setFormat] = useState<ExamFormat>('Problem question');
  const [durationMinutes, setDurationMinutes] = useState(120);
  const [questionCount, setQuestionCount] = useState(3);
  const [difficulty, setDifficulty] = useState<ExamDifficulty>('Moderate');
  const [markingOption, setMarkingOption] = useState<MarkingOption>('Fire Counsel marking guide');

  // Active exam state
  const [activeExam, setActiveExam] = useState<ExamRecord | null>(null);
  const [currentQIdx, setCurrentQIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [secondsLeft, setSecondsLeft] = useState(7200);
  const [lastSavedText, setLastSavedText] = useState('Autosaved');
  const [submitting, setSubmitting] = useState(false);

  // Results tab
  const [resultTab, setResultTab] = useState<'review' | 'model' | 'improve'>('review');

  const courses = data?.courses ?? [];
  const allSources = data?.sources ?? [];
  const exams = data?.exams ?? [];

  const courseSources = useMemo(
    () => allSources.filter((s) => s.courseId === courseId),
    [allSources, courseId]
  );

  const filteredSources = useMemo(() => {
    if (sourceTypeFilter === 'all') return courseSources;
    return courseSources.filter((s) => s.type === sourceTypeFilter);
  }, [courseSources, sourceTypeFilter]);

  const sourceCoverage = useMemo(() => {
    if (courseSources.length === 0) return 0;
    const matched = courseSources.filter((s) => selectedSourceIds.includes(s.id)).length;
    return Math.min(100, Math.max(25, Math.round((matched / courseSources.length) * 100)));
  }, [courseSources, selectedSourceIds]);

  // Sync selectedExamId if passed from Workspace
  useEffect(() => {
    if (selectedExamId) {
      const found = exams.find((e) => e.id === selectedExamId);
      if (found) {
        setActiveExam(found);
        setAnswers(found.answers ?? {});
        setScreen(found.status === 'completed' ? 'results' : 'active');
      }
      setSelectedExamId(null);
    }
  }, [selectedExamId, exams, setSelectedExamId]);

  // Countdown timer during active exam
  useEffect(() => {
    if (screen !== 'active' || !activeExam) return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [screen, activeExam]);

  const formatTimer = (totalSec: number) => {
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
  };

  const toggleSource = (id: string) => {
    setSelectedSourceIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleCourseChange = (nextId: string) => {
    setCourseId(nextId);
    const course = courses.find((c) => c.id === nextId);
    if (course) setExamTitle(`${course.title} — Practice Exam`);
    const defaults = allSources.filter((s) => s.courseId === nextId).map((s) => s.id);
    setSelectedSourceIds(defaults);
  };

  const startExistingExam = (exam: ExamRecord) => {
    setActiveExam(exam);
    setAnswers(exam.answers ?? {});
    setCurrentQIdx(0);
    setSecondsLeft(exam.durationMinutes * 60);
    setScreen(exam.status === 'completed' ? 'results' : 'active');
  };

  const handleGenerateExam = async () => {
    if (selectedSourceIds.length === 0) {
      pushToast('Select at least one study source to generate an exam paper.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch<{ exam: ExamRecord }>('/api/exams', {
        method: 'POST',
        body: JSON.stringify({
          title: examTitle,
          courseId,
          sourceIds: selectedSourceIds,
          format,
          durationMinutes,
          questionCount,
          difficulty,
          markingOption,
        }),
      });
      setActiveExam(res.exam);
      setAnswers({});
      setCurrentQIdx(0);
      setSecondsLeft(res.exam.durationMinutes * 60);
      setScreen('active');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitExam = async () => {
    if (!activeExam) return;
    setSubmitting(true);
    try {
      const res = await apiFetch<{ exam: ExamRecord }>(`/api/exams/${activeExam.id}/submit`, {
        method: 'POST',
        body: JSON.stringify({ answers }),
      });
      setActiveExam(res.exam);
      setScreen('results');
      pushToast('Examination marked and saved to your results.', 'success');
    } finally {
      setSubmitting(false);
    }
  };

  const appendFormatting = (snippet: string) => {
    if (!activeExam) return;
    const q = activeExam.questions[currentQIdx];
    if (!q) return;
    setAnswers((prev) => ({
      ...prev,
      [q.id]: `${prev[q.id] ?? ''}${snippet}`,
    }));
    setLastSavedText(`Autosaved · ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
  };

  const upcomingCount = exams.filter((e) => e.status === 'upcoming').length;
  const inProgressCount = exams.filter((e) => e.status === 'in_progress').length;
  const completedExams = exams.filter((e) => e.status === 'completed');

  // --- HUB SCREEN ---
  if (screen === 'hub') {
    return (
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
              {t('exam.title')}
            </h1>
            <p className="text-sm text-zinc-400 mt-1">{t('exam.subtitle')}</p>
          </div>
          <button
            onClick={() => setScreen('builder-sources')}
            className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
            style={{ backgroundColor: 'var(--fc-accent)' }}
          >
            <Plus className="w-4 h-4" />
            <span>{t('exam.createBtn')}</span>
          </button>
        </div>

        {/* 3 Status Cards */}
        <div className="grid grid-cols-3 gap-3 sm:gap-4">
          <div className="p-4 rounded-2xl bg-[#141418] border border-[#272730]">
            <Calendar className="w-5 h-5 mb-2" style={{ color: 'var(--fc-accent)' }} />
            <div className="text-xs text-zinc-400">{t('exam.statUpcoming')}</div>
            <div className="font-display text-2xl font-bold text-white tabular-nums mt-0.5">
              {upcomingCount}
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-[#141418] border border-[#272730]">
            <Play className="w-5 h-5 mb-2" style={{ color: 'var(--fc-accent)' }} />
            <div className="text-xs text-zinc-400">{t('exam.statInProgress')}</div>
            <div className="font-display text-2xl font-bold text-white tabular-nums mt-0.5">
              {inProgressCount}
            </div>
          </div>
          <div className="p-4 rounded-2xl bg-[#141418] border border-[#272730]">
            <CheckCircle2 className="w-5 h-5 mb-2 text-emerald-500" />
            <div className="text-xs text-zinc-400">{t('exam.statResults')}</div>
            <div className="font-display text-2xl font-bold text-white tabular-nums mt-0.5">
              {completedExams.length}
            </div>
          </div>
        </div>

        {/* Examinations List */}
        <div className="space-y-3">
          <h2 className="font-display text-base font-semibold text-zinc-200">
            {t('exam.upcomingHeading')}
          </h2>
          <div className="divide-y divide-[#272730] rounded-2xl bg-[#141418] border border-[#272730]">
            {exams.map((ex) => (
              <div
                key={ex.id}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[#1B1B22] border border-[#272730] flex items-center justify-center shrink-0">
                    <Scale className="w-5 h-5" style={{ color: 'var(--fc-accent)' }} />
                  </div>
                  <div className="min-w-0">
                    <div className="font-display text-sm sm:text-base font-semibold text-white truncate">
                      {ex.title}
                    </div>
                    <div className="text-xs text-zinc-400 mt-1 flex flex-wrap items-center gap-2 tabular-nums">
                      <span>{ex.courseName}</span>
                      <span aria-hidden="true">·</span>
                      <span>{ex.durationMinutes} min</span>
                      <span aria-hidden="true">·</span>
                      <span>{ex.questionCount} questions</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          ex.status === 'completed'
                            ? 'text-emerald-400 font-medium'
                            : 'text-amber-400 font-medium'
                        }
                      >
                        {ex.status === 'completed'
                          ? `Scored ${ex.result?.percentage ?? 0}%`
                          : ex.status === 'in_progress'
                            ? 'In progress'
                            : 'Scheduled'}
                      </span>
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => startExistingExam(ex)}
                  className="self-start sm:self-auto px-4 py-2 rounded-lg border border-[#272730] bg-[#1B1B22] hover:border-[var(--fc-accent)] text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {ex.status === 'completed'
                    ? 'View Results'
                    : ex.status === 'in_progress'
                      ? 'Resume Exam'
                      : 'Start Exam'}
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // --- STEP 1: SELECT SOURCES ---
  if (screen === 'builder-sources') {
    const sourceTypes: { id: StudySourceType | 'all'; label: string; icon: React.ReactNode }[] = [
      { id: 'all', label: 'All Sources', icon: <BookOpen className="w-4 h-4" /> },
      { id: 'topic', label: 'Topics', icon: <BookOpen className="w-4 h-4" /> },
      { id: 'case', label: 'Cases', icon: <Scale className="w-4 h-4" /> },
      { id: 'legislation', label: 'Legislation', icon: <ScrollText className="w-4 h-4" /> },
      { id: 'document', label: 'Documents', icon: <FileText className="w-4 h-4" /> },
    ];

    return (
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setScreen('hub')}
            aria-label="Back to Examination Centre"
            className="p-2 rounded-lg border border-[#272730] text-zinc-300 hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <h1 className="font-display text-xl font-bold text-white">{t('exam.builderTitle')}</h1>
        </div>

        {/* Stepper */}
        <div className="flex items-center justify-between px-4 py-3 rounded-xl bg-[#141418] border border-[#272730] text-xs font-medium">
          <span className="text-white font-semibold">{t('exam.step1Label')}</span>
          <span className="h-px flex-1 mx-4 bg-[#272730]" />
          <span className="text-zinc-500">{t('exam.step2Label')}</span>
        </div>

        <div className="space-y-4 rounded-2xl bg-[#141418] border border-[#272730] p-5">
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1.5">Course</label>
            <select
              value={courseId}
              onChange={(e) => handleCourseChange(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#1B1B22] border border-[#272730] text-sm text-white"
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="text-xs font-medium text-zinc-400 mb-2">Choose source type</div>
            <div className="flex flex-wrap gap-2">
              {sourceTypes.map((st) => {
                const active = sourceTypeFilter === st.id;
                return (
                  <button
                    key={st.id}
                    onClick={() => setSourceTypeFilter(st.id)}
                    className={`px-3 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--fc-accent-soft)] border-[var(--fc-accent)] text-white'
                        : 'bg-[#1B1B22] border-[#272730] text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {st.icon}
                    <span>{st.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium text-zinc-400">Related Sources</div>
            {filteredSources.length === 0 ? (
              <div className="p-4 rounded-xl bg-[#191920] border border-[#272730] text-xs text-zinc-400">
                No sources in this filter yet. Try "All Sources" or add sources in Admin Studio.
              </div>
            ) : (
              <div className="space-y-2">
                {filteredSources.map((src) => {
                  const selected = selectedSourceIds.includes(src.id);
                  return (
                    <button
                      key={src.id}
                      onClick={() => toggleSource(src.id)}
                      className={`w-full flex items-center justify-between p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#1B1B22] border-[var(--fc-accent)] text-white'
                          : 'bg-[#16161B] border-[#272730] text-zinc-400 hover:border-zinc-600'
                      }`}
                    >
                      <div className="min-w-0 pr-3">
                        <div className="text-sm font-medium text-white truncate">{src.title}</div>
                        <div className="text-xs text-zinc-500 truncate">{src.citation}</div>
                      </div>
                      <span className="text-xs font-semibold shrink-0" style={selected ? { color: 'var(--fc-accent)' } : undefined}>
                        {selected ? 'Selected' : 'Add'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Source Coverage Meter */}
          <div className="p-4 rounded-xl bg-[#191920] border border-[#272730] space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-300 font-medium">{t('exam.coverageLabel')}</span>
              <span className="font-mono-num font-bold text-white">{sourceCoverage}%</span>
            </div>
            <div className="h-2 rounded-full bg-[#272730] overflow-hidden">
              <div
                className="h-full rounded-full transition-all"
                style={{ width: `${sourceCoverage}%`, backgroundColor: 'var(--fc-accent)' }}
              />
            </div>
            <div className="flex items-center gap-1.5 text-xs text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>
                {sourceCoverage >= 75
                  ? 'Excellent source coverage'
                  : 'Add more sources for broader question synthesis'}
              </span>
            </div>
          </div>

          <button
            onClick={() => setScreen('builder-settings')}
            className="w-full py-3 rounded-xl text-sm font-semibold text-white inline-flex items-center justify-center gap-2 cursor-pointer"
            style={{ backgroundColor: 'var(--fc-accent)' }}
          >
            <span>Continue</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  // --- STEP 2: EXAM SETTINGS ---
  if (screen === 'builder-settings') {
    return (
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setScreen('builder-sources')}
            aria-label="Back to sources"
            className="p-2 rounded-lg border border-[#272730] text-zinc-300 hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <h1 className="font-display text-xl font-bold text-white">Exam Settings</h1>
        </div>

        <div className="rounded-2xl bg-[#141418] border border-[#272730] p-5 space-y-5">
          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">Exam Title</label>
            <input
              value={examTitle}
              onChange={(e) => setExamTitle(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#1B1B22] border border-[#272730] text-sm text-white"
            />
          </div>

          <div>
            <div className="text-xs text-zinc-400 mb-2">Question Format</div>
            <div className="flex flex-wrap gap-2">
              {(['Essay', 'Problem question', 'Mixed'] as ExamFormat[]).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setFormat(fmt)}
                  className={`px-3.5 py-2 rounded-lg text-xs font-medium border cursor-pointer ${
                    format === fmt
                      ? 'bg-[var(--fc-accent-soft)] border-[var(--fc-accent)] text-white'
                      : 'bg-[#1B1B22] border-[#272730] text-zinc-400'
                  }`}
                >
                  {fmt}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-zinc-400 mb-1.5">Duration</label>
              <select
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className="w-full px-3 py-2.5 rounded-xl bg-[#1B1B22] border border-[#272730] text-sm text-white"
              >
                <option value={60}>1 hour</option>
                <option value={90}>1.5 hours</option>
                <option value={120}>2 hours</option>
                <option value={180}>3 hours</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1.5">Number of Questions</label>
              <select
                value={questionCount}
                onChange={(e) => setQuestionCount(Number(e.target.value))}
                className="w-full px-3 py-2.5 rounded-xl bg-[#1B1B22] border border-[#272730] text-sm text-white"
              >
                <option value={2}>2 questions</option>
                <option value={3}>3 questions</option>
                <option value={4}>4 questions</option>
                <option value={5}>5 questions</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">Difficulty</label>
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as ExamDifficulty)}
              className="w-full px-3 py-2.5 rounded-xl bg-[#1B1B22] border border-[#272730] text-sm text-white"
            >
              <option value="Foundational">Foundational</option>
              <option value="Moderate">Moderate</option>
              <option value="Rigorous">Rigorous</option>
            </select>
          </div>

          <div>
            <div className="text-xs text-zinc-400 mb-2">Marking Option</div>
            <div className="space-y-2">
              {(
                [
                  'Fire Counsel marking guide',
                  'Upload my marking scheme',
                  'Combined',
                ] as MarkingOption[]
              ).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setMarkingOption(opt)}
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-left text-sm flex items-center justify-between cursor-pointer ${
                    markingOption === opt
                      ? 'bg-[var(--fc-accent-soft)] border-[var(--fc-accent)] text-white'
                      : 'bg-[#1B1B22] border-[#272730] text-zinc-400'
                  }`}
                >
                  <span>{opt}</span>
                  {markingOption === opt && (
                    <CheckCircle2 className="w-4 h-4" style={{ color: 'var(--fc-accent)' }} />
                  )}
                </button>
              ))}
            </div>
          </div>

          <button
            onClick={handleGenerateExam}
            disabled={submitting}
            className="w-full py-3 rounded-xl text-sm font-semibold text-white cursor-pointer disabled:opacity-50"
            style={{ backgroundColor: 'var(--fc-accent)' }}
          >
            {submitting ? 'Generating paper...' : t('exam.generateBtn')}
          </button>
        </div>
      </div>
    );
  }

  // --- ACTIVE EXAMINATION ---
  if (screen === 'active' && activeExam) {
    const q = activeExam.questions[currentQIdx] ?? activeExam.questions[0];

    return (
      <div className="max-w-3xl mx-auto space-y-5">
        <div className="flex items-center justify-between gap-4 pb-3 border-b border-[#272730]">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setScreen('hub')}
              aria-label="Exit active exam"
              className="p-2 rounded-lg border border-[#272730] text-zinc-300 hover:text-white cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="font-display text-base font-bold text-white truncate">
                {activeExam.courseName}
              </div>
              <div className="text-xs text-zinc-400 truncate">{activeExam.title}</div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 font-mono-num text-sm font-bold shrink-0" style={{ color: 'var(--fc-accent)' }}>
            <Clock className="w-4 h-4" />
            <span>{formatTimer(secondsLeft)}</span>
          </div>
        </div>

        <div className="rounded-2xl bg-[#141418] border border-[#272730] p-5 space-y-4">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-white tabular-nums">
              Question {currentQIdx + 1} of {activeExam.questions.length}
            </span>
            <span className="text-zinc-400 tabular-nums">({q.marks} marks)</span>
          </div>
          <p className="text-sm sm:text-base text-zinc-100 leading-relaxed">{q.prompt}</p>
        </div>

        <div className="rounded-2xl bg-[#141418] border border-[#272730] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <label htmlFor="exam-answer-box" className="text-xs font-semibold text-zinc-300">
              Your Answer
            </label>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => appendFormatting(' **Authority:** ')}
                className="px-2.5 py-1 rounded bg-[#1B1B22] border border-[#272730] text-xs font-bold text-zinc-300 hover:text-white cursor-pointer"
              >
                B
              </button>
              <button
                type="button"
                onClick={() => appendFormatting(' _Held:_ ')}
                className="px-2.5 py-1 rounded bg-[#1B1B22] border border-[#272730] text-xs italic text-zinc-300 hover:text-white cursor-pointer"
              >
                I
              </button>
              <button
                type="button"
                onClick={() => appendFormatting('\n• Issue: ')}
                className="px-2.5 py-1 rounded bg-[#1B1B22] border border-[#272730] text-xs text-zinc-300 hover:text-white cursor-pointer"
              >
                List
              </button>
              <button
                type="button"
                onClick={() => appendFormatting('\nTherefore, ')}
                className="px-2.5 py-1 rounded bg-[#1B1B22] border border-[#272730] text-xs text-zinc-300 hover:text-white cursor-pointer"
              >
                Conclude
              </button>
            </div>
          </div>

          <textarea
            id="exam-answer-box"
            rows={9}
            value={answers[q.id] ?? ''}
            onChange={(e) => {
              const val = e.target.value;
              setAnswers((prev) => ({ ...prev, [q.id]: val }));
              setLastSavedText(
                `Autosaved · ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
              );
            }}
            placeholder="Type your structured legal/academic analysis here (cite relevant cases & statutes)..."
            className="w-full p-3.5 rounded-xl bg-[#0F0F13] border border-[#272730] text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-[var(--fc-accent)] outline-none leading-relaxed"
          />

          <div className="flex items-center gap-1.5 text-xs text-emerald-400">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{lastSavedText}</span>
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              disabled={currentQIdx === 0}
              onClick={() => setCurrentQIdx((i) => Math.max(0, i - 1))}
              className="px-4 py-2 rounded-lg border border-[#272730] text-xs font-medium text-zinc-300 disabled:opacity-40 cursor-pointer"
            >
              Previous
            </button>
            {currentQIdx < activeExam.questions.length - 1 ? (
              <button
                type="button"
                onClick={() =>
                  setCurrentQIdx((i) => Math.min(activeExam.questions.length - 1, i + 1))
                }
                className="px-4 py-2 rounded-lg text-xs font-semibold text-white cursor-pointer"
                style={{ backgroundColor: 'var(--fc-accent)' }}
              >
                Next
              </button>
            ) : (
              <span className="text-xs text-zinc-500">Final question</span>
            )}
          </div>
        </div>

        <button
          onClick={handleSubmitExam}
          disabled={submitting}
          className="w-full py-3.5 rounded-xl bg-[#191920] hover:bg-[#22222B] border border-[#2F2F3B] text-sm font-semibold text-white inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          <Lock className="w-4 h-4" style={{ color: 'var(--fc-accent)' }} />
          <span>{submitting ? 'Marking submission...' : t('exam.submitBtn')}</span>
        </button>
      </div>
    );
  }

  // --- RESULTS & MARKING ---
  if (screen === 'results' && activeExam?.result) {
    const res = activeExam.result;
    const radius = 44;
    const circumference = 2 * Math.PI * radius;
    const strokeOffset = circumference - (res.percentage / 100) * circumference;

    return (
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setScreen('hub')}
            aria-label="Back to Exam Hub"
            className="p-2 rounded-lg border border-[#272730] text-zinc-300 hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="font-display text-xl font-bold text-white">{t('exam.resultsTitle')}</h1>
            <div className="text-xs text-zinc-400">{activeExam.title}</div>
          </div>
        </div>

        {/* Circular Score Ring Summary */}
        <div className="p-6 rounded-2xl bg-[#141418] border border-[#272730] flex flex-col sm:flex-row items-center gap-6">
          <div className="relative w-28 h-28 shrink-0 flex items-center justify-center">
            <svg className="w-28 h-28 -rotate-90" viewBox="0 0 100 100">
              <circle cx="50" cy="50" r={radius} stroke="#272730" strokeWidth="9" fill="none" />
              <circle
                cx="50"
                cy="50"
                r={radius}
                stroke="var(--fc-accent)"
                strokeWidth="9"
                strokeLinecap="round"
                fill="none"
                strokeDasharray={circumference}
                strokeDashoffset={strokeOffset}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-display text-2xl font-bold text-white tabular-nums">
                {res.totalScore}
              </span>
              <span className="text-[11px] text-zinc-400 tabular-nums">/ {res.maxScore}</span>
            </div>
          </div>

          <div className="text-center sm:text-left">
            <div className="font-display text-2xl font-bold" style={{ color: 'var(--fc-accent)' }}>
              {res.percentage >= 75 ? 'Outstanding!' : res.percentage >= 60 ? 'Good Work!' : 'Keep Refining'}
            </div>
            <div className="text-sm text-zinc-300 mt-1">
              Performance:{' '}
              <span className="font-semibold" style={{ color: 'var(--fc-accent)' }}>
                {res.band}
              </span>
            </div>
            <p className="text-xs text-zinc-400 mt-2">{res.summaryFeedback}</p>
          </div>
        </div>

        {/* Question Breakdown */}
        <div className="rounded-2xl bg-[#141418] border border-[#272730] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-white">
              {t('exam.breakdownHeading')}
            </h2>
            <button
              onClick={() => setRoute('library')}
              className="text-xs font-medium hover:underline cursor-pointer"
              style={{ color: 'var(--fc-accent)' }}
            >
              View sources
            </button>
          </div>

          <div className="divide-y divide-[#272730]">
            {res.breakdown.map((b, idx) => (
              <div key={b.questionId} className="py-3 flex items-center justify-between gap-4">
                <div className="flex items-center gap-2.5 text-sm text-zinc-200">
                  <CheckCircle2
                    className={`w-4 h-4 ${
                      b.awardedMarks / b.maxMarks >= 0.65 ? 'text-emerald-500' : 'text-amber-500'
                    }`}
                  />
                  <span>Question {idx + 1}</span>
                </div>
                <span className="font-mono-num text-sm font-semibold text-white">
                  {b.awardedMarks} / {b.maxMarks}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Feedback Callout */}
        <div className="rounded-2xl bg-[#141418] border border-[#272730] p-5 flex items-start gap-3">
          <Lightbulb className="w-5 h-5 shrink-0 mt-0.5" style={{ color: 'var(--fc-accent)' }} />
          <div className="flex-1">
            <div className="font-display text-sm font-semibold text-white">
              {t('exam.feedbackHeading')}
            </div>
            <p className="text-xs text-zinc-400 mt-1 leading-relaxed">{res.summaryFeedback}</p>
          </div>
          <button
            onClick={() => setScreen('hub')}
            aria-label="Close results"
            className="text-zinc-500 hover:text-zinc-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Answer Review / Model Answer / Improve Next Time Tabs */}
        <div className="rounded-2xl bg-[#141418] border border-[#272730] overflow-hidden">
          <div className="flex border-b border-[#272730]">
            {(
              [
                { id: 'review', label: 'Answer review' },
                { id: 'model', label: 'Model answer' },
                { id: 'improve', label: 'Improve next time' },
              ] as const
            ).map((tb) => (
              <button
                key={tb.id}
                onClick={() => setResultTab(tb.id)}
                className={`flex-1 py-3 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                  resultTab === tb.id
                    ? 'text-white border-[var(--fc-accent)]'
                    : 'text-zinc-400 border-transparent hover:text-zinc-200'
                }`}
              >
                {tb.label}
              </button>
            ))}
          </div>

          <div className="p-5 space-y-4">
            {activeExam.questions.map((q, idx) => {
              const b = res.breakdown[idx];
              return (
                <div key={q.id} className="pb-4 border-b border-[#272730] last:border-none last:pb-0 space-y-1.5">
                  <div className="text-xs font-semibold text-zinc-300">
                    Question {idx + 1} · {b?.awardedMarks ?? 0}/{q.marks} marks
                  </div>
                  {resultTab === 'review' && (
                    <p className="text-sm text-zinc-400 whitespace-pre-wrap">
                      {activeExam.answers[q.id]?.trim() || 'No response submitted.'}
                    </p>
                  )}
                  {resultTab === 'model' && (
                    <p className="text-sm text-zinc-300 leading-relaxed">{q.modelAnswer}</p>
                  )}
                  {resultTab === 'improve' && (
                    <div className="text-sm text-zinc-300 space-y-1">
                      <p>{b?.feedback}</p>
                      {b && b.missingConcepts.length > 0 && (
                        <p className="text-xs text-amber-400">
                          Key authorities/concepts to cite: {b.missingConcepts.join(', ')}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  return null;
}
