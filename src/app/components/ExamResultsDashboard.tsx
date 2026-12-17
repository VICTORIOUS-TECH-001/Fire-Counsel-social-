import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BadgeCheck,
  BookOpen,
  CheckCircle2,
  Clock,
  FileText,
  Home,
  Lightbulb,
  MessageSquare,
  Scale,
  ShieldCheck,
  Sparkles,
  Star,
  Target,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import type { ExamMarkingReport, ExamRecord, ExamResult } from '../../shared/types';

type ResultTab = 'overview' | 'answers' | 'marking' | 'model' | 'improve' | 'ask';

interface ExamResultsDashboardProps {
  exam: ExamRecord;
  result: ExamResult;
  markingReport: ExamMarkingReport | null;
  history: ExamRecord[];
  userName?: string;
  onBack: () => void;
  onTakePractice: () => void;
  onBrowseMaterials: () => void;
}

const resultTabs: { id: ResultTab; label: string; icon: typeof Home }[] = [
  { id: 'overview', label: 'Overview', icon: Home },
  { id: 'answers', label: 'My answers', icon: FileText },
  { id: 'marking', label: 'Marking details', icon: Scale },
  { id: 'model', label: 'Model answer', icon: BookOpen },
  { id: 'improve', label: 'Improvement plan', icon: Lightbulb },
  { id: 'ask', label: 'Ask Fire Counsel AI', icon: MessageSquare },
];

function completionLabel(value: string | undefined): { date: string; time: string } {
  const parsed = value ? new Date(value) : null;
  if (!parsed || Number.isNaN(parsed.getTime())) return { date: 'Date unavailable', time: '' };
  return {
    date: parsed.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }),
    time: parsed.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }),
  };
}

function percentageFor(score: number, max: number): number {
  return max > 0 ? Math.max(0, Math.min(100, Math.round((score / max) * 100))) : 0;
}

function uniqueConcepts(result: ExamResult, field: 'matchedConcepts' | 'missingConcepts'): string[] {
  return [...new Set(result.breakdown.flatMap((item) => item[field]).map((concept) => concept.trim()).filter(Boolean))];
}

function historySeries(exam: ExamRecord, history: ExamRecord[]): ExamRecord[] {
  const completed = history.filter((item) => item.userId === exam.userId && item.result);
  const withoutCurrent = completed.filter((item) => item.id !== exam.id);
  const series = [...withoutCurrent, exam].filter((item) => item.result);
  return series
    .sort((a, b) => Date.parse(a.result?.completedAt || a.createdAt) - Date.parse(b.result?.completedAt || b.createdAt))
    .slice(-4);
}

function ScoreRing({ percentage, provisional }: { percentage: number; provisional: boolean }) {
  const radius = 37;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (Math.min(100, Math.max(0, percentage)) / 100) * circumference;
  return (
    <div className="relative flex h-[76px] w-[76px] shrink-0 items-center justify-center">
      <svg className="h-full w-full -rotate-90" viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r={radius} fill="none" stroke="#263454" strokeWidth="8" />
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          stroke={provisional ? '#F59E0B' : '#36D987'}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-[stroke-dashoffset] duration-700"
        />
      </svg>
      <span className="absolute font-display text-lg font-bold tabular-nums text-white">{percentage}%</span>
    </div>
  );
}

function ScoreStat({
  label,
  value,
  detail,
  icon: Icon,
  tone,
}: {
  label: string;
  value: string;
  detail: string;
  icon: typeof Trophy;
  tone: 'gold' | 'blue' | 'green' | 'violet';
}) {
  const toneClass = {
    gold: 'bg-amber-400/10 text-amber-300',
    blue: 'bg-blue-400/10 text-blue-300',
    green: 'bg-emerald-400/10 text-emerald-300',
    violet: 'bg-violet-400/10 text-violet-300',
  }[tone];
  return (
    <article className="flex min-h-[112px] items-center gap-3 rounded-2xl border border-[#1e2b49] bg-[#0c1730]/90 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,.025)] sm:p-5">
      <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${toneClass}`}>
        <Icon className="h-6 w-6" aria-hidden="true" />
      </div>
      <div className="min-w-0">
        <div className="text-xs font-medium text-slate-400">{label}</div>
        <div className="mt-1 truncate font-display text-xl font-bold text-white sm:text-2xl">{value}</div>
        <div className="mt-0.5 truncate text-[11px] text-slate-500">{detail}</div>
      </div>
    </article>
  );
}

function HistoryChart({ exams, currentExamId }: { exams: ExamRecord[]; currentExamId: string }) {
  const points = exams.map((item, index) => {
    const percentage = item.result?.percentage ?? 0;
    const x = exams.length === 1 ? 180 : 24 + (index * 312) / (exams.length - 1);
    const y = 112 - (Math.max(0, Math.min(100, percentage)) / 100) * 84;
    return { x, y, percentage, item, isCurrent: item.id === currentExamId };
  });
  const line = points.map((point) => `${point.x},${point.y}`).join(' ');
  const area = points.length > 1 ? `24,116 ${line} 336,116` : '';

  return (
    <section className="rounded-2xl border border-[#1e2b49] bg-[#0c1730]/90 p-4 sm:p-5" aria-labelledby="exam-history-title">
      <div className="flex items-center gap-2">
        <TrendingUp className="h-4 w-4 text-violet-300" aria-hidden="true" />
        <h3 id="exam-history-title" className="font-display text-sm font-semibold text-white">Exam history</h3>
      </div>
      <p className="mt-1 text-xs text-slate-500">Your last {exams.length} completed result{exams.length === 1 ? '' : 's'}</p>
      <div className="mt-4 overflow-hidden rounded-xl bg-[#081226] px-2 pt-2">
        <svg viewBox="0 0 360 132" className="h-[120px] w-full" role="img" aria-label="Exam result percentages over time">
          <defs>
            <linearGradient id="exam-history-fill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="#9333EA" stopOpacity=".30" />
              <stop offset="100%" stopColor="#9333EA" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="exam-history-line" x1="0" x2="1" y1="0" y2="0">
              <stop offset="0%" stopColor="#4F46E5" />
              <stop offset="100%" stopColor="#C026D3" />
            </linearGradient>
          </defs>
          {[28, 70, 112].map((y) => <line key={y} x1="18" x2="342" y1={y} y2={y} stroke="#1c2b48" strokeDasharray="3 5" />)}
          {points.length > 1 && <polygon points={area} fill="url(#exam-history-fill)" />}
          {points.length > 1 && <polyline points={line} fill="none" stroke="url(#exam-history-line)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />}
          {points.map((point) => (
            <g key={point.item.id}>
              <circle cx={point.x} cy={point.y} r={point.isCurrent ? 7 : 5} fill={point.isCurrent ? '#C084FC' : '#7C3AED'} stroke="#0b1530" strokeWidth="3" />
              <text x={point.x} y={Math.max(16, point.y - 13)} textAnchor="middle" fill="#E9D5FF" fontSize="11" fontWeight="700">{point.percentage}%</text>
            </g>
          ))}
        </svg>
        <div className="grid grid-cols-4 gap-1 pb-3 text-center">
          {points.map((point, index) => (
            <span key={point.item.id} className={`truncate text-[10px] ${point.isCurrent ? 'font-semibold text-violet-200' : 'text-slate-500'}`}>
              {point.isCurrent ? 'This exam' : index === points.length - 2 ? 'Previous' : `Exam ${index + 1}`}
            </span>
          ))}
        </div>
      </div>
      {exams.length === 1 && <p className="mt-3 text-[11px] text-slate-500">This is your first completed result in the exam history.</p>}
    </section>
  );
}

export function ExamResultsDashboard({
  exam,
  result,
  markingReport,
  history,
  userName,
  onBack,
  onTakePractice,
  onBrowseMaterials,
}: ExamResultsDashboardProps) {
  const [activeTab, setActiveTab] = useState<ResultTab>('overview');
  const [selectedQuestionIndex, setSelectedQuestionIndex] = useState(0);
  const isProvisional = Boolean(result.provisional || markingReport?.status === 'PROVISIONAL');
  const isPendingReview = isProvisional || markingReport?.status === 'NEEDS_MANUAL_REVIEW';
  const completion = completionLabel(result.completedAt || exam.submittedAt || exam.createdAt);
  const completedHistory = useMemo(() => historySeries(exam, history), [exam, history]);
  const strengths = useMemo(() => uniqueConcepts(result, 'matchedConcepts'), [result]);
  const improvementConcepts = useMemo(() => uniqueConcepts(result, 'missingConcepts'), [result]);
  const selectedQuestion = exam.questions[selectedQuestionIndex] ?? exam.questions[0];
  const selectedBreakdown = result.breakdown.find((item) => item.questionId === selectedQuestion?.id)
    ?? result.breakdown[selectedQuestionIndex];
  const selectedPercentage = selectedBreakdown ? percentageFor(selectedBreakdown.awardedMarks, selectedBreakdown.maxMarks) : 0;
  const firstName = userName?.trim().split(/\s+/)[0] || 'Counsel learner';
  const needsAttention = isPendingReview;
  const bandNeedsReview = result.band === 'Needs Review';
  const bandTone = bandNeedsReview || needsAttention ? 'text-amber-200' : 'text-emerald-300';
  const overallTone = bandNeedsReview || needsAttention ? 'border-amber-500/30 bg-amber-500/10' : 'border-emerald-500/25 bg-emerald-500/10';
  const showTab = (tab: ResultTab) => setActiveTab(tab);

  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-5 pb-4">
      <section className="relative isolate overflow-hidden rounded-2xl border border-blue-400/20 bg-[#07152f] px-5 py-5 shadow-[0_18px_50px_rgba(17,50,112,.20)] sm:px-7 sm:py-6" aria-labelledby="exam-results-title">
        <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_75%_10%,rgba(37,99,235,.36),transparent_35%),radial-gradient(ellipse_at_10%_120%,rgba(124,58,237,.18),transparent_40%),linear-gradient(105deg,#071225_0%,#0b1b3e_60%,#07142c_100%)]" />
        <Scale className="pointer-events-none absolute right-[13%] top-[-28px] -z-10 h-48 w-48 rotate-[-8deg] text-blue-200 opacity-[.08] sm:right-[17%] sm:h-56 sm:w-56" aria-hidden="true" />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to Examination Centre"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[.04] text-slate-300 transition hover:border-violet-300/40 hover:bg-white/[.08] hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-full shadow-[0_0_34px_rgba(34,197,94,.18)] sm:h-16 sm:w-16 ${needsAttention ? 'bg-amber-500/15 text-amber-300' : 'bg-emerald-500/15 text-emerald-300'}`}>
              {needsAttention ? <Clock className="h-8 w-8" /> : <CheckCircle2 className="h-9 w-9" />}
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-[.22em] text-blue-200/70">Fire Counsel · Examination Centre</div>
              <h1 id="exam-results-title" className="mt-1 font-display text-xl font-bold tracking-tight text-white sm:text-2xl lg:text-[28px]">Examination Marking Centre</h1>
              <p className="mt-1 truncate text-xs text-blue-100/75 sm:text-sm">
                {isProvisional ? 'A provisional marking draft is available for examiner review.' : needsAttention ? 'Your submission is awaiting examiner review.' : 'Your final examiner-reviewed result is ready.'}
                <span className="hidden sm:inline"> · {exam.courseName}</span>
              </p>
            </div>
          </div>
          <div className={`flex shrink-0 items-center gap-3 rounded-xl border px-4 py-3 ${needsAttention ? 'border-amber-400/30 bg-amber-400/[.08]' : 'border-emerald-400/30 bg-emerald-400/[.08]'}`}>
            <div className={`flex h-9 w-9 items-center justify-center rounded-full ${needsAttention ? 'bg-amber-400/15 text-amber-300' : 'bg-emerald-400/15 text-emerald-300'}`}>
              {needsAttention ? <Clock className="h-5 w-5" /> : <BadgeCheck className="h-5 w-5" />}
            </div>
            <div>
              <div className={`text-xs font-bold sm:text-sm ${needsAttention ? 'text-amber-200' : 'text-emerald-200'}`}>
                {isProvisional ? 'Provisional result' : needsAttention ? 'Awaiting examiner review' : 'Marked successfully'}
              </div>
              <div className="mt-0.5 text-[10px] text-slate-400 sm:text-[11px]">{completion.date}{completion.time ? ` · ${completion.time}` : ''}</div>
            </div>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Result summary">
        <ScoreStat label={needsAttention ? 'Score draft' : 'Final score'} value={`${result.totalScore} / ${result.maxScore}`} detail={exam.title} icon={Trophy} tone="gold" />
        <article className="flex min-h-[112px] items-center gap-3 rounded-2xl border border-[#1e2b49] bg-[#0c1730]/90 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,.025)] sm:p-5">
          <ScoreRing percentage={result.percentage} provisional={needsAttention} />
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-400">Percentage</div>
            <div className="mt-1 font-display text-2xl font-bold text-white tabular-nums">{result.percentage}%</div>
            <div className="text-[11px] text-slate-500">of the available marks</div>
          </div>
        </article>
        <article className={`flex min-h-[112px] items-center gap-3 rounded-2xl border p-4 shadow-[inset_0_1px_0_rgba(255,255,255,.025)] sm:p-5 ${overallTone}`}>
          <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${needsAttention ? 'bg-amber-400/10 text-amber-300' : 'bg-emerald-400/10 text-emerald-300'}`}>
            <Award className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-400">Result band</div>
            <div className={`mt-1 truncate font-display text-xl font-bold sm:text-2xl ${bandTone}`}>{result.band}</div>
            <div className="text-[11px] text-slate-500">{needsAttention ? 'Subject to examiner review' : 'final examiner-reviewed result'}</div>
          </div>
        </article>
        <ScoreStat
          label="Marking status"
          value={isProvisional ? 'Provisional' : needsAttention ? 'Needs review' : 'Finalized'}
          detail={isProvisional ? 'Not an official grade' : needsAttention ? 'Examiner review required' : `${result.breakdown.length} question${result.breakdown.length === 1 ? '' : 's'} reviewed`}
          icon={ShieldCheck}
          tone={needsAttention ? 'violet' : 'green'}
        />
      </section>

      <nav className="flex gap-1 overflow-x-auto rounded-xl border border-[#1e2b49] bg-[#081226] p-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Exam result sections">
        {resultTabs.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => showTab(id)}
              aria-current={active ? 'page' : undefined}
              className={`flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg px-3.5 text-xs font-semibold transition sm:px-4 ${active ? 'bg-gradient-to-r from-violet-700 to-indigo-700 text-white shadow-[0_5px_22px_rgba(109,40,217,.25)]' : 'text-slate-400 hover:bg-white/[.04] hover:text-slate-100'}`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {activeTab === 'overview' && (
        <>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(290px,.78fr)_minmax(0,1.42fr)]">
            <div className="space-y-4">
              <section className="rounded-2xl border border-[#243454] bg-[#0c1730] p-4 sm:p-5" aria-labelledby="overall-assessment-title">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-400/10 text-amber-300"><Star className="h-5 w-5 fill-current" /></span>
                  <div>
                    <h2 id="overall-assessment-title" className="font-display text-sm font-bold text-white">{needsAttention ? 'Overall assessment' : 'Examiner’s overall assessment'}</h2>
                    <p className="text-[11px] text-slate-500">{needsAttention ? 'Feedback · awaiting examiner review' : 'Feedback on your submitted work'}</p>
                  </div>
                </div>
                <p className="mt-4 text-sm leading-6 text-slate-300">{result.summaryFeedback || 'No overall feedback was provided with this result.'}</p>
                {isProvisional && <div className="mt-4 rounded-xl border border-amber-500/25 bg-amber-500/[.08] p-3 text-xs leading-5 text-amber-100/80">This score is provisional and must not be treated as an official grade until an authorized examiner finalizes it.</div>}
              </section>

              <section className="rounded-2xl border border-[#243454] bg-[#0c1730] p-4 sm:p-5" aria-labelledby="question-performance-title">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-400/10 text-blue-300"><TrendingUp className="h-4 w-4" /></span>
                    <h2 id="question-performance-title" className="font-display text-sm font-bold text-white">Performance summary</h2>
                  </div>
                  <span className="text-[10px] text-slate-500">By question</span>
                </div>
                <div className="space-y-3.5">
                  {result.breakdown.map((item, index) => {
                    const percentage = percentageFor(item.awardedMarks, item.maxMarks);
                    const tone = percentage >= 70 ? 'bg-emerald-400' : percentage >= 50 ? 'bg-blue-400' : 'bg-amber-400';
                    return (
                      <div key={item.questionId}>
                        <div className="mb-1.5 flex items-center justify-between gap-3 text-xs">
                          <span className="truncate text-slate-300">Question {index + 1}</span>
                          <span className="shrink-0 font-mono-num font-semibold text-white">{item.awardedMarks} / {item.maxMarks} <span className="ml-1 text-slate-500">{percentage}%</span></span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-[#1a2945]" role="progressbar" aria-label={`Question ${index + 1} score`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percentage}>
                          <div className={`h-full rounded-full ${tone} transition-[width] duration-700`} style={{ width: `${percentage}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>

            {selectedQuestion ? (
              <section className="rounded-2xl border border-[#243454] bg-[#0b1730] p-4 sm:p-5" aria-labelledby="question-review-title">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-500/15 text-violet-300"><Scale className="h-5 w-5" /></span>
                    <div className="min-w-0">
                      <h2 id="question-review-title" className="truncate font-display text-sm font-bold text-white">Question {selectedQuestionIndex + 1} · Answer review</h2>
                      <p className="truncate text-[11px] text-slate-500">{exam.courseName} · {selectedQuestion.marks} marks available</p>
                    </div>
                  </div>
                  <span className="rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1.5 text-xs font-bold text-emerald-200 tabular-nums">
                    {selectedBreakdown ? `${selectedBreakdown.awardedMarks} / ${selectedBreakdown.maxMarks} · ${selectedPercentage}%` : 'Score unavailable'}
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-2">
                  <article className="min-w-0 rounded-xl border border-[#243454] bg-[#081226] p-3.5">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold text-slate-200">Your submitted answer</h3>
                      {exam.answers[selectedQuestion.id]?.trim() && <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-300"><CheckCircle2 className="h-3.5 w-3.5" /> Saved</span>}
                    </div>
                    <p className="max-h-44 overflow-y-auto whitespace-pre-wrap text-xs leading-5 text-slate-300">{exam.answers[selectedQuestion.id]?.trim() || 'No response submitted.'}</p>
                  </article>
                  <article className="min-w-0 rounded-xl border border-emerald-500/20 bg-emerald-500/[.045] p-3.5">
                    <div className="mb-2 flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-emerald-300" />
                      <h3 className="text-xs font-semibold text-slate-100">{isProvisional ? 'Provisional marking feedback' : needsAttention ? 'Marking feedback' : 'Examiner feedback'}</h3>
                    </div>
                    <p className="max-h-44 overflow-y-auto whitespace-pre-wrap text-xs leading-5 text-slate-300">{selectedBreakdown?.feedback || 'No question-level feedback was included.'}</p>
                  </article>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_220px]">
                  <div className="min-w-0 rounded-xl border border-[#243454] bg-[#081226] p-3.5">
                    <div className="mb-2 flex items-center justify-between gap-3">
                      <h3 className="text-xs font-bold text-violet-200">Marking breakdown</h3>
                      <span className="text-[10px] text-slate-500">Question-level detail</span>
                    </div>
                    {selectedBreakdown?.criterionBreakdown?.length ? (
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[440px] text-left text-[11px]">
                          <thead className="text-slate-500"><tr><th className="px-2 py-2 font-medium">Criterion</th><th className="px-2 py-2 text-right font-medium">Awarded</th><th className="px-2 py-2">Examiner note</th></tr></thead>
                          <tbody>
                            {selectedBreakdown.criterionBreakdown.map((criterion) => {
                              const label = selectedQuestion.rubricCriteria?.find((item) => item.id === criterion.criterionId)?.description || criterion.criterionId;
                              return <tr key={criterion.criterionId} className="border-t border-[#1c2b48] align-top">
                                <td className="max-w-[180px] px-2 py-2.5 text-slate-200">{label}</td>
                                <td className="px-2 py-2.5 text-right font-mono-num font-semibold text-white">{criterion.awardedMarks} / {criterion.maxMarks}</td>
                                <td className="px-2 py-2.5 leading-5 text-slate-400">{criterion.rationale}{criterion.evidence && <blockquote className="mt-1 border-l-2 border-violet-400/50 pl-2 text-slate-500">“{criterion.evidence}”</blockquote>}</td>
                              </tr>;
                            })}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        <ConceptGroup label="Recognized concepts" items={selectedBreakdown?.matchedConcepts ?? []} tone="green" />
                        <ConceptGroup label="To strengthen" items={selectedBreakdown?.missingConcepts ?? []} tone="amber" />
                        <div className="col-span-2 rounded-lg border border-[#1b2944] bg-[#0c1830] p-2.5 sm:col-span-1">
                          <div className="text-[10px] font-semibold text-slate-400">Score</div>
                          <div className="mt-1 font-mono-num text-sm font-bold text-white">{selectedBreakdown ? `${selectedBreakdown.awardedMarks} / ${selectedBreakdown.maxMarks}` : '—'}</div>
                        </div>
                      </div>
                    )}
                  </div>
                  <aside className="rounded-xl border border-violet-400/20 bg-violet-500/[.08] p-3.5">
                    <div className="flex items-center gap-2 text-violet-200"><Target className="h-4 w-4" /><h3 className="text-xs font-bold">Focus area</h3></div>
                    {selectedBreakdown?.missingConcepts?.length ? (
                      <>
                        <p className="mt-2 text-[11px] leading-5 text-slate-300">Concepts not demonstrated in this answer:</p>
                        <ul className="mt-2 space-y-1.5">
                          {selectedBreakdown.missingConcepts.slice(0, 4).map((concept) => <li key={concept} className="flex gap-2 text-[11px] leading-4 text-violet-100/85"><span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-violet-300" />{concept}</li>)}
                        </ul>
                      </>
                    ) : <p className="mt-2 text-[11px] leading-5 text-slate-300">No missing concepts were recorded for this question.</p>}
                  </aside>
                </div>

                {exam.questions.length > 1 && (
                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#1e2b49] pt-3" aria-label="Select question to review">
                    {exam.questions.map((question, index) => {
                      const selected = selectedQuestionIndex === index;
                      return <button key={question.id} type="button" onClick={() => setSelectedQuestionIndex(index)} aria-pressed={selected} className={`rounded-lg border px-3 py-1.5 text-[11px] font-semibold transition ${selected ? 'border-violet-400/50 bg-violet-500/15 text-violet-100' : 'border-[#263553] text-slate-400 hover:border-violet-400/30 hover:text-white'}`}>Question {index + 1}</button>;
                    })}
                  </div>
                )}
              </section>
            ) : (
              <section className="flex min-h-64 items-center justify-center rounded-2xl border border-[#243454] bg-[#0b1730] p-6 text-center text-sm text-slate-400">No question-level review was included in this result.</section>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_1.1fr_1fr]">
            <ConceptSummary title="Strengths" icon={CheckCircle2} items={strengths.slice(0, 4)} emptyText="No specific strengths were listed in the marking record." tone="green" />
            <section className="rounded-2xl border border-[#33245b] bg-gradient-to-br from-[#19153a] to-[#11182e] p-4 sm:p-5" aria-labelledby="improvement-plan-card-title">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-400/10 text-amber-300"><Lightbulb className="h-4 w-4" /></span>
                <div><h3 id="improvement-plan-card-title" className="font-display text-sm font-bold text-white">Your improvement plan</h3><p className="text-[10px] text-slate-500">Drawn from your marking feedback</p></div>
              </div>
              {improvementConcepts.length ? (
                <ul className="mt-3 space-y-2">
                  {improvementConcepts.slice(0, 4).map((concept) => <li key={concept} className="flex items-start gap-2 text-xs leading-5 text-slate-300"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-blue-300" />Review <span className="font-semibold text-slate-100">{concept}</span> and practise applying it to a problem question.</li>)}
                </ul>
              ) : <p className="mt-3 text-xs leading-5 text-slate-400">No missing concepts were recorded. Keep practising clear application and precise authority selection.</p>}
              <button type="button" onClick={onTakePractice} className="mt-4 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-violet-700 to-indigo-600 px-3 py-2 text-xs font-bold text-white shadow-[0_6px_24px_rgba(109,40,217,.25)] transition hover:brightness-110 focus-visible:outline-violet-300">
                <Sparkles className="h-4 w-4" />Create targeted practice exam
              </button>
            </section>
            <HistoryChart exams={completedHistory} currentExamId={exam.id} />
          </div>

          <section className="flex flex-col gap-4 rounded-2xl border border-violet-400/30 bg-gradient-to-r from-[#17133c] via-[#121b3d] to-[#10172f] p-4 shadow-[0_10px_38px_rgba(70,37,153,.16)] sm:flex-row sm:items-center sm:justify-between sm:px-5" aria-label="Next step">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-400/10 text-amber-300"><Trophy className="h-5 w-5" /></span>
              <div>
                <h2 className="font-display text-sm font-bold text-white">Keep going, {firstName}.</h2>
                <p className="mt-0.5 text-xs text-slate-400">Use the examiner feedback to guide what you revise next.</p>
              </div>
            </div>
            <button type="button" onClick={onTakePractice} className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-full border border-violet-400/60 px-4 py-2 text-xs font-bold text-violet-100 transition hover:bg-violet-500/15">
              Take another practice exam <ArrowRight className="h-4 w-4" />
            </button>
          </section>
        </>
      )}

      {activeTab === 'answers' && <AnswersPanel exam={exam} onSelectQuestion={(index) => { setSelectedQuestionIndex(index); setActiveTab('overview'); }} />}
      {activeTab === 'marking' && <MarkingPanel exam={exam} result={result} onSelectQuestion={(index) => { setSelectedQuestionIndex(index); setActiveTab('overview'); }} />}
      {activeTab === 'model' && <ModelAnswerPanel exam={exam} selectedIndex={selectedQuestionIndex} onSelectQuestion={setSelectedQuestionIndex} />}
      {activeTab === 'improve' && <ImprovementPanel exam={exam} result={result} onTakePractice={onTakePractice} />}
      {activeTab === 'ask' && <AskTutorPanel onBrowseMaterials={onBrowseMaterials} />}
    </div>
  );
}

function ConceptGroup({ label, items, tone }: { label: string; items: string[]; tone: 'green' | 'amber' }) {
  const color = tone === 'green' ? 'text-emerald-200' : 'text-amber-200';
  return (
    <div className="rounded-lg border border-[#1b2944] bg-[#0c1830] p-2.5">
      <div className="text-[10px] font-semibold text-slate-400">{label}</div>
      <div className={`mt-1 text-[11px] leading-4 ${color}`}>{items.length ? items.slice(0, 3).join(' · ') : '—'}</div>
    </div>
  );
}

function ConceptSummary({
  title,
  icon: Icon,
  items,
  emptyText,
  tone,
}: {
  title: string;
  icon: typeof CheckCircle2;
  items: string[];
  emptyText: string;
  tone: 'green' | 'amber';
}) {
  const styles = tone === 'green'
    ? { border: 'border-emerald-500/20', bg: 'bg-[#0d241f]', icon: 'bg-emerald-400/10 text-emerald-300', text: 'text-emerald-200' }
    : { border: 'border-amber-500/20', bg: 'bg-[#241b13]', icon: 'bg-amber-400/10 text-amber-300', text: 'text-amber-100' };
  return (
    <section className={`rounded-2xl border ${styles.border} ${styles.bg} p-4 sm:p-5`}>
      <div className="flex items-center gap-2.5">
        <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${styles.icon}`}><Icon className="h-4 w-4" /></span>
        <h3 className="font-display text-sm font-bold text-white">{title}</h3>
      </div>
      {items.length ? <ul className="mt-3 space-y-2">{items.map((item) => <li key={item} className={`flex items-start gap-2 text-xs leading-5 ${styles.text}`}><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />{item}</li>)}</ul> : <p className="mt-3 text-xs leading-5 text-slate-400">{emptyText}</p>}
    </section>
  );
}

function AnswersPanel({ exam, onSelectQuestion }: { exam: ExamRecord; onSelectQuestion: (index: number) => void }) {
  return (
    <section className="space-y-4" aria-labelledby="my-answers-heading">
      <PanelHeading icon={FileText} title="My answers" subtitle="Your submitted responses, preserved as marked." />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {exam.questions.map((question, index) => (
          <article key={question.id} className="rounded-2xl border border-[#243454] bg-[#0c1730] p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div><h3 className="font-display text-sm font-bold text-white">Question {index + 1}</h3><p className="mt-1 text-xs leading-5 text-slate-400">{question.prompt}</p></div>
              <span className="shrink-0 rounded-lg bg-[#172543] px-2.5 py-1 text-[10px] text-slate-300">{question.marks} marks</span>
            </div>
            <div className="mt-4 rounded-xl border border-[#243454] bg-[#081226] p-3.5">
              <div className="mb-2 text-[10px] font-bold uppercase tracking-[.14em] text-slate-500">Your submitted answer</div>
              <p className="whitespace-pre-wrap text-xs leading-5 text-slate-300">{exam.answers[question.id]?.trim() || 'No response submitted.'}</p>
            </div>
            <button type="button" onClick={() => onSelectQuestion(index)} className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-violet-300 hover:text-violet-200">View examiner notes <ArrowRight className="h-3.5 w-3.5" /></button>
          </article>
        ))}
      </div>
    </section>
  );
}

function MarkingPanel({ exam, result, onSelectQuestion }: { exam: ExamRecord; result: ExamResult; onSelectQuestion: (index: number) => void }) {
  return (
    <section className="space-y-4" aria-labelledby="marking-details-heading">
      <PanelHeading icon={Scale} title="Marking details" subtitle="Question scores and feedback from the saved marking record." />
      <div className="space-y-3">
        {exam.questions.map((question, index) => {
          const detail = result.breakdown.find((item) => item.questionId === question.id) ?? result.breakdown[index];
          const percentage = detail ? percentageFor(detail.awardedMarks, detail.maxMarks) : 0;
          return (
            <article key={question.id} className="rounded-2xl border border-[#243454] bg-[#0c1730] p-4 sm:p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0"><h3 className="font-display text-sm font-bold text-white">Question {index + 1}</h3><p className="mt-1 line-clamp-2 text-xs leading-5 text-slate-400">{question.prompt}</p></div>
                <div className="flex shrink-0 items-center gap-3"><div className="text-right"><div className="font-mono-num text-sm font-bold text-white">{detail ? `${detail.awardedMarks} / ${detail.maxMarks}` : '—'}</div><div className="text-[10px] text-slate-500">{detail ? `${percentage}%` : 'No score'}</div></div><button type="button" onClick={() => onSelectQuestion(index)} className="rounded-lg border border-violet-400/30 px-3 py-2 text-[11px] font-semibold text-violet-200 hover:bg-violet-400/10">Open review</button></div>
              </div>
              {detail?.feedback && <p className="mt-3 border-t border-[#1e2b49] pt-3 text-xs leading-5 text-slate-300">{detail.feedback}</p>}
              {detail?.criterionBreakdown?.length ? <div className="mt-3 flex flex-wrap gap-2">{detail.criterionBreakdown.map((criterion) => <span key={criterion.criterionId} className="rounded-lg border border-[#263553] bg-[#081226] px-2.5 py-1.5 text-[10px] text-slate-300">{question.rubricCriteria?.find((item) => item.id === criterion.criterionId)?.description || criterion.criterionId}: <b className="text-white">{criterion.awardedMarks}/{criterion.maxMarks}</b></span>)}</div> : null}
            </article>
          );
        })}
      </div>
    </section>
  );
}

function ModelAnswerPanel({ exam, selectedIndex, onSelectQuestion }: { exam: ExamRecord; selectedIndex: number; onSelectQuestion: (index: number) => void }) {
  const question = exam.questions[selectedIndex] ?? exam.questions[0];
  return (
    <section className="space-y-4" aria-labelledby="model-answer-heading">
      <PanelHeading icon={BookOpen} title="Model answer" subtitle="Study guidance stored with this practice paper; not a substitute for legal advice." />
      {exam.questions.length > 1 && <div className="flex flex-wrap gap-2">{exam.questions.map((item, index) => <button key={item.id} type="button" onClick={() => onSelectQuestion(index)} aria-pressed={selectedIndex === index} className={`rounded-lg border px-3 py-2 text-xs font-semibold ${selectedIndex === index ? 'border-violet-400/50 bg-violet-500/15 text-violet-100' : 'border-[#263553] text-slate-400 hover:text-white'}`}>Question {index + 1}</button>)}</div>}
      {question && <article className="rounded-2xl border border-[#243454] bg-[#0c1730] p-4 sm:p-6">
        <div className="text-[10px] font-bold uppercase tracking-[.16em] text-violet-300">Question {selectedIndex + 1}</div>
        <h3 className="mt-2 font-display text-base font-semibold leading-6 text-white">{question.prompt}</h3>
        <div className="mt-4 rounded-xl border border-[#243454] bg-[#081226] p-4 sm:p-5">
          <div className="mb-2 flex items-center gap-2 text-xs font-bold text-slate-200"><BookOpen className="h-4 w-4 text-blue-300" />Model answer</div>
          <p className="whitespace-pre-wrap text-sm leading-7 text-slate-300">{question.modelAnswer?.trim() || 'No model answer was included with this examination.'}</p>
        </div>
      </article>}
    </section>
  );
}

function ImprovementPanel({ exam, result, onTakePractice }: { exam: ExamRecord; result: ExamResult; onTakePractice: () => void }) {
  const nextSteps = result.breakdown.flatMap((item, index) => item.missingConcepts.map((concept) => ({ key: `${item.questionId}-${concept}`, question: index + 1, concept })));
  return (
    <section className="space-y-4" aria-labelledby="improvement-plan-heading">
      <PanelHeading icon={Lightbulb} title="Improvement plan" subtitle="A practical revision list built from concepts recorded as missing in your marking report." />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(260px,.7fr)]">
        <article className="rounded-2xl border border-[#33245b] bg-gradient-to-br from-[#19153a] to-[#10182f] p-4 sm:p-6">
          <div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-400/10 text-amber-300"><Target className="h-5 w-5" /></span><div><h3 className="font-display text-base font-bold text-white">Focus for your next study session</h3><p className="text-xs text-slate-500">{exam.courseName}</p></div></div>
          {nextSteps.length ? <ol className="mt-5 space-y-3">{nextSteps.map((step, index) => <li key={step.key} className="flex gap-3 rounded-xl border border-white/[.05] bg-black/10 p-3"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-500/15 text-[11px] font-bold text-blue-200">{index + 1}</span><p className="text-xs leading-5 text-slate-300">Review <b className="text-white">{step.concept}</b> and practise applying it to Question {step.question}’s topic.</p></li>)}</ol> : <p className="mt-5 rounded-xl border border-emerald-400/20 bg-emerald-400/[.06] p-4 text-sm leading-6 text-emerald-100/85">No missing concepts were recorded in this result. Revisit your model answers and continue practising timed application.</p>}
        </article>
        <aside className="rounded-2xl border border-[#243454] bg-[#0c1730] p-4 sm:p-6">
          <div className="flex items-center gap-2 text-violet-200"><Sparkles className="h-5 w-5" /><h3 className="font-display text-sm font-bold text-white">Practice with purpose</h3></div>
          <p className="mt-3 text-xs leading-5 text-slate-400">Create a fresh practice paper using the course and study sources from this examination. The new attempt will be separate from this saved result.</p>
          <button type="button" onClick={onTakePractice} className="mt-5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-violet-700 to-indigo-600 px-4 py-2.5 text-xs font-bold text-white transition hover:brightness-110"><FileText className="h-4 w-4" />Create targeted practice exam</button>
        </aside>
      </div>
    </section>
  );
}

function AskTutorPanel({ onBrowseMaterials }: { onBrowseMaterials: () => void }) {
  return (
    <section className="mx-auto max-w-3xl rounded-2xl border border-[#243454] bg-[#0c1730] p-5 sm:p-8" aria-labelledby="ask-tutor-heading">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-500/15 text-violet-200"><MessageSquare className="h-7 w-7" /></div>
      <div className="mt-4 text-center">
        <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/20 bg-amber-400/[.08] px-2.5 py-1 text-[10px] font-semibold text-amber-200"><Clock className="h-3.5 w-3.5" />Tutor chat is not connected here</div>
        <h2 id="ask-tutor-heading" className="mt-3 font-display text-xl font-bold text-white">Ask Fire Counsel AI</h2>
        <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-slate-400">This results view does not send your answers to an AI tutor. Review the examiner feedback and stored model answer, or open the course materials linked to your exam.</p>
        <button type="button" onClick={onBrowseMaterials} className="mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-violet-400/40 bg-violet-500/10 px-4 py-2.5 text-xs font-bold text-violet-100 transition hover:bg-violet-500/20"><BookOpen className="h-4 w-4" />Browse study materials <ArrowRight className="h-4 w-4" /></button>
      </div>
    </section>
  );
}

function PanelHeading({ icon: Icon, title, subtitle }: { icon: typeof FileText; title: string; subtitle: string }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-[#243454] bg-[#0c1730] p-4 sm:p-5">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-500/15 text-violet-200"><Icon className="h-5 w-5" /></span>
      <div className="min-w-0"><h2 id={title.toLowerCase().replaceAll(' ', '-') + '-heading'} className="font-display text-base font-bold text-white">{title}</h2><p className="mt-0.5 text-xs text-slate-500">{subtitle}</p></div>
    </div>
  );
}
