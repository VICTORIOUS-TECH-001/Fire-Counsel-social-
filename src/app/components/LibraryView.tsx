import { useMemo, useState } from 'react';
import { BookOpen, FileText, Scale, ScrollText, Search } from 'lucide-react';
import { useApp } from '../AppContext';
import type { StudySource, StudySourceType } from '../../shared/types';

export function LibraryView() {
  const { data, setRoute } = useApp();
  const [selectedCourseId, setSelectedCourseId] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<StudySourceType | 'all'>('all');
  const [query, setQuery] = useState('');
  const [activeSource, setActiveSource] = useState<StudySource | null>(null);

  const courses = data?.courses ?? [];
  const sources = data?.sources ?? [];

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sources.filter((s) => {
      if (selectedCourseId !== 'all' && s.courseId !== selectedCourseId) return false;
      if (typeFilter !== 'all' && s.type !== typeFilter) return false;
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        s.citation.toLowerCase().includes(q) ||
        s.summary.toLowerCase().includes(q)
      );
    });
  }, [sources, selectedCourseId, typeFilter, query]);

  const active = activeSource ?? filtered[0] ?? null;

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
            Course Materials & Study Library
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Structured topics, leading cases, legislation, and study notes synced with Exam Centre
          </p>
        </div>
        <button
          onClick={() => setRoute('exams')}
          className="px-4 py-2 rounded-xl text-xs font-semibold text-white whitespace-nowrap self-start sm:self-auto cursor-pointer"
          style={{ backgroundColor: 'var(--fc-accent)' }}
        >
          Practice Exam from Sources
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter cases, topics, statutes..."
            className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#141418] border border-[#272730] text-sm text-white"
          />
        </div>

        <select
          value={selectedCourseId}
          onChange={(e) => setSelectedCourseId(e.target.value)}
          className="px-3.5 py-2.5 rounded-xl bg-[#141418] border border-[#272730] text-sm text-white"
        >
          <option value="all">All Courses</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.code} — {c.title}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#141418] border border-[#272730]">
          {(['all', 'topic', 'case', 'document'] as const).map((tp) => (
            <button
              key={tp}
              onClick={() => setTypeFilter(tp)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize cursor-pointer ${
                typeFilter === tp ? 'bg-[#252530] text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {tp}
            </button>
          ))}
        </div>
      </div>

      {/* Split Master-Detail Reader */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 space-y-2">
          {filtered.length === 0 ? (
            <div className="p-6 rounded-2xl bg-[#141418] border border-[#272730] text-sm text-zinc-400">
              No study materials match your search.
            </div>
          ) : (
            filtered.map((src) => {
              const isSelected = active?.id === src.id;
              return (
                <button
                  key={src.id}
                  onClick={() => setActiveSource(src)}
                  className={`w-full p-4 rounded-2xl border text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#191920] border-[var(--fc-accent)]'
                      : 'bg-[#141418] border-[#272730] hover:border-zinc-600'
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs text-zinc-400">
                    {src.type === 'case' ? (
                      <Scale className="w-3.5 h-3.5" style={{ color: 'var(--fc-accent)' }} />
                    ) : src.type === 'legislation' ? (
                      <ScrollText className="w-3.5 h-3.5" style={{ color: 'var(--fc-accent)' }} />
                    ) : src.type === 'document' ? (
                      <FileText className="w-3.5 h-3.5" style={{ color: 'var(--fc-accent)' }} />
                    ) : (
                      <BookOpen className="w-3.5 h-3.5" style={{ color: 'var(--fc-accent)' }} />
                    )}
                    <span className="capitalize">{src.type}</span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{src.citation}</span>
                  </div>
                  <div className="font-display text-sm font-semibold text-white mt-1.5">
                    {src.title}
                  </div>
                  <p className="text-xs text-zinc-400 mt-1 line-clamp-2">{src.summary}</p>
                </button>
              );
            })
          )}
        </div>

        <div className="lg:col-span-7">
          {active ? (
            <article className="p-6 rounded-2xl bg-[#141418] border border-[#272730] space-y-4">
              <div className="text-xs text-zinc-400">
                <span className="capitalize font-medium" style={{ color: 'var(--fc-accent)' }}>
                  {active.type}
                </span>
                <span aria-hidden="true"> · </span>
                <span>{active.citation}</span>
              </div>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
                {active.title}
              </h2>
              <p className="text-sm text-zinc-300 font-medium leading-relaxed border-b border-[#272730] pb-4">
                {active.summary}
              </p>
              <div className="text-sm sm:text-base text-zinc-200 leading-7 whitespace-pre-wrap">
                {active.content}
              </div>
              <div className="pt-4 border-t border-[#272730] text-xs text-zinc-400">
                Key concepts: {active.keywords.join(' · ')}
              </div>
            </article>
          ) : (
            <div className="p-8 rounded-2xl bg-[#141418] border border-[#272730] text-sm text-zinc-400">
              Select a study source to inspect its full text and citations.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
