import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  Lock,
  Play,
  Plus,
  Scale,
  ScrollText,
} from 'lucide-react';
import { useApp } from '../AppContext';
import { ExamResultsDashboard } from './ExamResultsDashboard';
import type {
  ExamDifficulty,
  ExamFormat,
  ExamRecord,
  ExamMarkingJob,
  ExamMarkingReport,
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
  const [markingJob, setMarkingJob] = useState<ExamMarkingJob | null>(null);
  const [markingReport, setMarkingReport] = useState<ExamMarkingReport | null>(null);
  const [markingError, setMarkingError] = useState('');
  const [uploadingDocument, setUploadingDocument] = useState(false);
  const [uploadedSubmissionName, setUploadedSubmissionName] = useState('');
  const [uploadedRubricName, setUploadedRubricName] = useState('');
  const [allowAiProcessing, setAllowAiProcessing] = useState(false);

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
        setScreen(found.status === 'completed' || Boolean(found.markingJobId) ? 'results' : 'active');
      }
      setSelectedExamId(null);
    }
  }, [selectedExamId, exams, setSelectedExamId]);

  useEffect(() => {
    if (screen !== 'results' || !activeExam?.markingJobId) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      try {
        const status = await apiFetch<{
          job: ExamMarkingJob;
          report: ExamMarkingReport | null;
          exam: ExamRecord;
          documents?: { kind: string; fileName: string }[];
        }>(`/api/exams/${activeExam.id}/marking`);
        if (!active) return;
        setMarkingJob(status.job);
        setMarkingReport(status.report);
        setActiveExam(status.exam);
        setUploadedSubmissionName(status.documents?.find((document) => document.kind === 'submission')?.fileName ?? '');
        setUploadedRubricName(status.documents?.find((document) => document.kind === 'rubric')?.fileName ?? '');
        setMarkingError('');
        if (!['COMPLETED', 'NEEDS_MANUAL_REVIEW', 'FAILED'].includes(status.job.stage)) {
          timer = setTimeout(poll, 1100);
        }
      } catch {
        if (active) setMarkingError('We could not refresh the examiner status. Your submission is saved; reopen this examination to check again.');
      }
    };
    void poll();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [screen, activeExam?.id, activeExam?.markingJobId, apiFetch]);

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
    if (activeExam?.id !== exam.id) {
      setMarkingJob(null);
      setMarkingReport(null);
      setMarkingError('');
      setUploadedSubmissionName('');
      setUploadedRubricName('');
    }
    setActiveExam(exam);
    setAllowAiProcessing(false);
    setAnswers(exam.answers ?? {});
    setCurrentQIdx(0);
    setSecondsLeft(exam.durationMinutes * 60);
    setScreen(exam.status === 'completed' || Boolean(exam.markingJobId) ? 'results' : 'active');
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
      setAllowAiProcessing(false);
      setMarkingJob(null);
      setMarkingReport(null);
      setMarkingError('');
      setUploadedSubmissionName('');
      setUploadedRubricName('');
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
      const res = await apiFetch<{ exam: ExamRecord; job: ExamMarkingJob; report: ExamMarkingReport | null }>(`/api/exams/${activeExam.id}/submit`, {
        method: 'POST',
        body: JSON.stringify({ answers, allowAiProcessing }),
      });
      setActiveExam(res.exam);
      setMarkingJob(res.job);
      setMarkingReport(res.report);
      setMarkingError('');
      setScreen('results');
      pushToast('Submission saved. Examiner processing has started.', 'success');
    } finally {
      setSubmitting(false);
    }
  };

  const handleExamDocumentUpload = async (
    event: React.ChangeEvent<HTMLInputElement>,
    kind: 'submission' | 'rubric',
  ) => {
    const file = event.target.files?.[0];
    if (!file || !activeExam) return;
    if (file.size > 15 * 1024 * 1024) {
      pushToast('Choose a file no larger than 15 MB.', 'error');
      event.target.value = '';
      return;
    }
    setUploadingDocument(true);
    try {
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Could not read selected file.'));
        reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
        reader.readAsDataURL(file);
      });
      await apiFetch(`/api/exams/${activeExam.id}/documents`, {
        method: 'POST',
        body: JSON.stringify({ fileName: file.name, mimeType: file.type, data, kind }),
      });
      if (kind === 'submission') {
        setUploadedSubmissionName(file.name);
        pushToast('Answer script saved. Printed text is extracted; handwriting or uncertain pages require examiner review.', 'success');
      } else {
        setUploadedRubricName(file.name);
        pushToast('Marking scheme extracted and stored. It still requires examiner mapping to question-level criteria.', 'success');
      }
    } catch (error) {
      pushToast(error instanceof Error ? error.message : 'Document could not be processed.', 'error');
    } finally {
      event.target.value = '';
      setUploadingDocument(false);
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
  const completedExams = exams.filter((e) => e.status === 'completed' && Boolean(e.result));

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
                          ex.result
                            ? 'text-emerald-400 font-medium'
                            : ex.markingJobId || ex.status === 'in_progress'
                              ? 'text-amber-400 font-medium'
                              : 'text-zinc-400 font-medium'
                        }
                      >
                        {ex.result
                          ? `Scored ${ex.result.percentage}%`
                          : ex.markingJobId
                            ? 'Examiner review'
                            : ex.status === 'in_progress'
                              ? 'In progress'
                              : ex.status === 'completed'
                                ? 'Submitted'
                                : 'Scheduled'}
                      </span>
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => startExistingExam(ex)}
                  className="self-start sm:self-auto px-4 py-2 rounded-lg border border-[#272730] bg-[#1B1B22] hover:border-[var(--fc-accent)] text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {ex.result
                    ? 'View Results'
                    : ex.markingJobId || ex.status === 'completed'
                      ? 'View Status'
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
          <p className="text-xs leading-5 text-zinc-500">Automated marks require an examiner-approved, question-specific rubric and a verified server-side AI provider. AI output is provisional only; otherwise the submission is routed for manual review.</p>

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

        <div className="rounded-2xl border border-[#272730] bg-[#141418] p-4 space-y-2">
          <div className="text-sm font-semibold text-zinc-200">Optional answer script</div>
          <p className="text-xs leading-5 text-zinc-500">Attach a PDF or photo to retain the original for examiner review. Printed-text extraction runs locally; handwriting is not recognized. The current Fire Counsel AI router accepts text-only messages, so uploaded page images are never sent to it and answer scripts require manual review.</p>
          {uploadedSubmissionName && <p className="text-xs text-emerald-300">Saved: {uploadedSubmissionName}</p>}
          <label className="inline-flex cursor-pointer items-center rounded-lg border border-[#383842] px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-[#1d1d24]">
            {uploadingDocument ? 'Saving script…' : uploadedSubmissionName ? 'Script attached' : 'Attach answer script'}
            <input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(event) => void handleExamDocumentUpload(event, 'submission')} disabled={uploadingDocument || Boolean(uploadedSubmissionName)} className="sr-only" />
          </label>
        </div>

        {(markingOption === 'Upload my marking scheme' || markingOption === 'Combined') && <div className="rounded-2xl border border-[#272730] bg-[#141418] p-4 space-y-2">
          <div className="text-sm font-semibold text-zinc-200">Examiner marking scheme</div>
          <p className="text-xs leading-5 text-zinc-500">Attach the exact approved scheme before submitting. Uploading preserves and extracts it; a qualified examiner still has to map and verify question criteria.</p>
          {uploadedRubricName && <p className="text-xs text-emerald-300">Saved: {uploadedRubricName}</p>}
          <label className="inline-flex cursor-pointer items-center rounded-lg border border-[#383842] px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-[#1d1d24]">
            {uploadingDocument ? 'Extracting scheme…' : uploadedRubricName ? 'Scheme attached' : 'Attach marking scheme'}
            <input type="file" accept=".pdf,.jpg,.jpeg,.png,.docx" onChange={(event) => void handleExamDocumentUpload(event, 'rubric')} disabled={uploadingDocument || Boolean(uploadedRubricName)} className="sr-only" />
          </label>
        </div>}

        <label htmlFor="exam-ai-processing-consent" className="flex items-start gap-3 rounded-xl border border-[#272730] bg-[#141418] p-4 text-xs leading-5 text-zinc-400 cursor-pointer">
          <input
            id="exam-ai-processing-consent"
            type="checkbox"
            checked={allowAiProcessing}
            onChange={(event) => setAllowAiProcessing(event.target.checked)}
            className="mt-1 h-4 w-4 shrink-0 accent-orange-500"
          />
          <span>I allow my typed answers, question text, approved criteria, and linked source excerpts to be processed by Fire Counsel’s AI router and the provider it selects (including automatic failover) for a provisional marking draft, if enabled. The current router is text-only: attached page images are not sent to AI and uploaded scripts require manual review. Leave unchecked to submit without AI processing. No AI draft is a final grade.</span>
        </label>

        <button
          onClick={handleSubmitExam}
          disabled={submitting || uploadingDocument}
          className="w-full py-3.5 rounded-xl bg-[#191920] hover:bg-[#22222B] border border-[#2F2F3B] text-sm font-semibold text-white inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
        >
          <Lock className="w-4 h-4" style={{ color: 'var(--fc-accent)' }} />
          <span>{submitting ? 'Marking submission...' : t('exam.submitBtn')}</span>
        </button>
      </div>
    );
  }

  // --- PERSISTED MARKING JOB / MANUAL REVIEW ---
  if (screen === 'results' && activeExam && !activeExam.result) {
    const stages: ExamMarkingJob['stage'][] = ['SUBMITTED', 'QUEUED', 'EXTRACTING', 'VISUAL_CHECK', 'RETRIEVING_MATERIALS', 'MARKING', 'VALIDATING', 'SAVING', 'COMPLETED'];
    const terminal = markingJob && ['NEEDS_MANUAL_REVIEW', 'FAILED'].includes(markingJob.stage);
    return (
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center gap-3">
          <button onClick={() => setScreen('hub')} aria-label="Back to Exam Hub" className="p-2 rounded-lg border border-[#272730] text-zinc-300 hover:text-white cursor-pointer"><ArrowLeft className="w-4 h-4" /></button>
          <div><h1 className="font-display text-xl font-bold text-white">Results Centre</h1><div className="text-xs text-zinc-400">{activeExam.title}</div></div>
        </div>
        <section className="rounded-2xl border border-[#30303b] bg-[#141418] p-5 sm:p-7 space-y-5" aria-live="polite">
          <div>
            <div className="text-xs uppercase tracking-[0.16em] text-zinc-500">ExamMark · Processing status</div>
            <h2 className="mt-2 text-lg font-semibold text-white">
              {markingJob?.stage === 'NEEDS_MANUAL_REVIEW' ? 'Examiner review required' : markingJob?.stage === 'FAILED' ? 'Processing stopped' : 'Preparing your examination report'}
            </h2>
            <p className="mt-2 text-sm leading-6 text-zinc-400">
              {markingJob?.reviewReason || markingJob?.error || 'Your submission is safely saved. The marking pipeline is progressing through document extraction, source retrieval, and validation.'}
            </p>
          </div>
          {markingJob && !terminal && <ol className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {stages.filter((stage) => !['SUBMITTED', 'COMPLETED'].includes(stage)).map((stage) => {
              const done = markingJob.completedStages.includes(stage);
              const current = markingJob.stage === stage;
              return <li key={stage} className={`rounded-lg border px-3 py-2 text-xs ${current ? 'border-orange-400/70 bg-orange-400/10 text-orange-200' : done ? 'border-emerald-800/70 text-emerald-300' : 'border-[#2a2a34] text-zinc-500'}`}>
                {stage.replaceAll('_', ' ')}{current ? ' · in progress' : done ? ' · complete' : ' · not reached'}
              </li>;
            })}
          </ol>}
          {!markingJob && <p className="text-sm text-zinc-400">Finding the saved marking job…</p>}
          {markingError && <p role="status" className="rounded-lg border border-amber-800/60 bg-amber-950/20 p-3 text-sm text-amber-200">{markingError}</p>}
          {markingJob?.stage === 'NEEDS_MANUAL_REVIEW' && <div className="rounded-xl border border-orange-900/60 bg-orange-950/20 p-4 space-y-2">
            <div className="text-sm font-semibold text-orange-100">
              {markingReport?.status === 'PROVISIONAL' ? 'AI draft only · examiner confirmation required' : 'No score has been published'}
            </div>
            <p className="text-sm text-orange-100/75">
              {markingReport?.status === 'PROVISIONAL'
                ? 'A provisional criterion-based draft is shown below. It is not an official or final result and must be checked by a qualified examiner.'
                : 'Your submission remains saved. Study sources or model answers are not substituted for a question-specific approved marking scheme, and uncertain marks are not presented as final.'}
            </p>
          </div>}
          {markingReport?.status === 'PROVISIONAL' && markingReport.result && <section className="rounded-2xl border border-amber-800/60 bg-[#141418] p-5 sm:p-6 space-y-4" aria-label="Provisional AI marking draft">
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
              <div>
                <div className="text-xs uppercase tracking-[0.14em] text-amber-300">Provisional · not an official grade</div>
                <h3 className="mt-1 font-display text-lg font-semibold text-white">AI marking draft</h3>
                <p className="mt-1 text-xs text-zinc-400">Checked against the stored question criteria. Examiner approval is still required.</p>
              </div>
              <div className="text-left sm:text-right">
                <div className="font-display text-2xl font-bold text-amber-200 tabular-nums">{markingReport.result.totalScore} / {markingReport.result.maxScore}</div>
                <div className="text-xs text-zinc-400">{markingReport.result.percentage}% provisional</div>
              </div>
            </div>
            <div className="space-y-3">
              {markingReport.result.breakdown.map((question, index) => (
                <article key={question.questionId} className="rounded-xl border border-[#2b2b34] p-4 space-y-2">
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <h4 className="font-medium text-zinc-100">Question {index + 1}</h4>
                    <span className="font-mono-num text-zinc-200">{question.awardedMarks} / {question.maxMarks}</span>
                  </div>
                  <p className="text-sm leading-5 text-zinc-300">{question.feedback}</p>
                  {question.criterionBreakdown?.length ? <ul className="space-y-2 border-t border-[#2b2b34] pt-2">
                    {question.criterionBreakdown.map((criterion) => <li key={criterion.criterionId} className="text-xs leading-5 text-zinc-400">
                      <span className="text-zinc-200">{criterion.awardedMarks}/{criterion.maxMarks}</span> · {criterion.rationale}
                      {criterion.evidence && <blockquote className="mt-1 border-l-2 border-orange-500/50 pl-2 text-zinc-500">“{criterion.evidence}”</blockquote>}
                    </li>)}
                  </ul> : null}
                  {question.missingConcepts.length > 0 && <p className="text-xs text-amber-200">Review: {question.missingConcepts.join('; ')}</p>}
                </article>
              ))}
            </div>
            {markingReport.provider && <div className="text-[11px] text-zinc-500">Draft provider: {markingReport.provider.id} · {markingReport.provider.model}</div>}
          </section>}
          {markingJob?.stage === 'FAILED' && <div className="flex flex-col sm:flex-row gap-2">
            <button onClick={async () => {
              try {
                const retried = await apiFetch<{ exam: ExamRecord; job: ExamMarkingJob }>(`/api/exams/${activeExam.id}/marking/retry`, { method: 'POST' });
                setActiveExam(retried.exam); setMarkingJob(retried.job); setMarkingError('');
              } catch (error) { pushToast(error instanceof Error ? error.message : 'Retry could not start.', 'error'); }
            }} className="rounded-lg px-4 py-2 text-sm font-semibold text-white" style={{ backgroundColor: 'var(--fc-accent)' }}>Retry processing</button>
            <button onClick={async () => {
              try {
                const review = await apiFetch<{ exam: ExamRecord; job: ExamMarkingJob; report: ExamMarkingReport }>(`/api/exams/${activeExam.id}/marking/manual-review`, { method: 'POST' });
                setActiveExam(review.exam); setMarkingJob(review.job); setMarkingReport(review.report); setMarkingError('');
              } catch (error) { pushToast(error instanceof Error ? error.message : 'Manual review could not be requested.', 'error'); }
            }} className="rounded-lg border border-[#383842] px-4 py-2 text-sm font-semibold text-zinc-200 hover:bg-[#1d1d24]">Request manual review</button>
          </div>}
          <div className="border-t border-[#292932] pt-4 space-y-3">
            <div className="text-sm font-medium text-zinc-200">Attach an examiner marking scheme</div>
            <p className="text-xs leading-5 text-zinc-500">PDF, JPG, PNG, or DOCX · up to 15 MB. This is retained for examiner review; upload alone does not create a rubric mapping or rerun marking.</p>
            {uploadedRubricName && <p className="text-xs text-emerald-300">Saved: {uploadedRubricName}</p>}
            <label className="inline-flex cursor-pointer items-center rounded-lg border border-[#383842] px-4 py-2 text-sm text-zinc-200 hover:bg-[#1d1d24]">
              {uploadingDocument ? 'Extracting document…' : 'Choose marking scheme'}
              <input type="file" accept=".pdf,.jpg,.jpeg,.png,.docx" onChange={(event) => void handleExamDocumentUpload(event, 'rubric')} disabled={uploadingDocument} className="sr-only" />
            </label>
          </div>
        </section>
      </div>
    );
  }

  // --- FINAL RESULTS DASHBOARD ---
  if (screen === 'results' && activeExam?.result) {
    const resultOwnerName = data?.users.find((user) => user.id === activeExam.userId)?.displayName;
    return (
      <ExamResultsDashboard
        exam={activeExam}
        result={activeExam.result}
        markingReport={markingReport}
        history={exams}
        userName={resultOwnerName}
        onBack={() => setScreen('hub')}
        onTakePractice={() => {
          setCourseId(activeExam.courseId);
          setSelectedSourceIds(activeExam.sourceIds);
          setExamTitle(`${activeExam.courseName} — Targeted Practice`);
          setScreen('builder-settings');
        }}
        onBrowseMaterials={() => setRoute('library')}
      />
    );
  }

  return null;
}
