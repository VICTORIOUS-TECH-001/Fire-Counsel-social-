import crypto from 'crypto';
import type { ExamRecord, ExamResult } from '../shared/types.ts';

export function computeExamRubricFingerprint(exam: ExamRecord) {
  return crypto.createHash('sha256').update(JSON.stringify(exam.questions.map((question) => ({
    id: question.id,
    marks: question.marks,
    sourceIds: question.sourceIds,
    criteria: question.rubricCriteria,
  })))).digest('hex');
}

export function normalizeAnswerText(value: string) {
  return value.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function finalBandForPercentage(percentage: number): ExamResult['band'] {
  if (percentage >= 75) return 'Distinction';
  if (percentage >= 60) return 'Credit';
  if (percentage >= 45) return 'Pass';
  return 'Needs Review';
}

function finalSummaryForBand(band: ExamResult['band']) {
  if (band === 'Distinction') return 'Excellent command of authorities, issue identification, and structured application.';
  if (band === 'Credit') return 'Good analysis. Strengthen your application of statutory and case authorities.';
  if (band === 'Pass') return 'Foundational grasp demonstrated; add deeper counter-arguments and case citations.';
  return 'Review the selected study sources and practise structured issue-rule-application responses.';
}

export function buildFinalExamResult(
  exam: ExamRecord,
  raw: unknown,
): { ok: true; result: ExamResult } | { ok: false; reason: string } {
  if (!isPlainRecord(raw) || !Array.isArray(raw.breakdown) || raw.breakdown.length !== exam.questions.length) {
    return { ok: false, reason: 'A result must include one question-level mark for every stored exam question.' };
  }
  const breakdown: NonNullable<ExamResult['breakdown']> = [];
  let totalScore = 0;
  let maxScore = 0;
  for (const [index, question] of exam.questions.entries()) {
    const item = raw.breakdown[index];
    const criteria = question.rubricCriteria ?? [];
    if (!isPlainRecord(item) || item.questionId !== question.id || item.maxMarks !== question.marks ||
      typeof item.awardedMarks !== 'number' || !Number.isFinite(item.awardedMarks) ||
      item.awardedMarks < 0 || item.awardedMarks > question.marks ||
      typeof item.feedback !== 'string' || !item.feedback.trim() || item.feedback.length > 4000 ||
      !Array.isArray(item.matchedConcepts) || item.matchedConcepts.length > 100 ||
      !item.matchedConcepts.every((concept) => typeof concept === 'string' && concept.length <= 300) ||
      !Array.isArray(item.missingConcepts) || item.missingConcepts.length > 100 ||
      !item.missingConcepts.every((concept) => typeof concept === 'string' && concept.length <= 300)) {
      return { ok: false, reason: `The examiner result for question ${question.id} has invalid or mismatched fields.` };
    }
    if (!criteria.length || !Array.isArray(item.criterionBreakdown) || item.criterionBreakdown.length !== criteria.length) {
      return { ok: false, reason: `Question ${question.id} must include a mark for every approved rubric criterion.` };
    }
    const criteriaById = new Map(criteria.map((criterion) => [criterion.id, criterion]));
    const seenCriteria = new Set<string>();
    const criterionBreakdown: NonNullable<(typeof breakdown)[number]['criterionBreakdown']> = [];
    let questionScore = 0;
    for (const rawCriterion of item.criterionBreakdown) {
      if (!isPlainRecord(rawCriterion) || typeof rawCriterion.criterionId !== 'string' || seenCriteria.has(rawCriterion.criterionId)) {
        return { ok: false, reason: `Question ${question.id} contains a duplicate or unknown criterion mark.` };
      }
      const criterion = criteriaById.get(rawCriterion.criterionId);
      if (!criterion || rawCriterion.maxMarks !== criterion.marks ||
        typeof rawCriterion.awardedMarks !== 'number' || !Number.isFinite(rawCriterion.awardedMarks) ||
        rawCriterion.awardedMarks < 0 || rawCriterion.awardedMarks > criterion.marks ||
        typeof rawCriterion.evidence !== 'string' || rawCriterion.evidence.length > 2000 ||
        typeof rawCriterion.rationale !== 'string' || !rawCriterion.rationale.trim() || rawCriterion.rationale.length > 2000) {
        return { ok: false, reason: `A criterion mark or rationale is invalid for question ${question.id}.` };
      }
      if (rawCriterion.awardedMarks > 0) {
        const evidence = normalizeAnswerText(rawCriterion.evidence);
        const answer = normalizeAnswerText(exam.answers[question.id] ?? '');
        if (!evidence || !answer.includes(evidence)) {
          return { ok: false, reason: `A non-zero mark for question ${question.id} lacks a verifiable quotation from its verified answer.` };
        }
      }
      seenCriteria.add(rawCriterion.criterionId);
      questionScore += rawCriterion.awardedMarks;
      criterionBreakdown.push({
        criterionId: rawCriterion.criterionId,
        awardedMarks: rawCriterion.awardedMarks,
        maxMarks: criterion.marks,
        evidence: rawCriterion.evidence,
        rationale: rawCriterion.rationale,
      });
    }
    if (seenCriteria.size !== criteria.length || Math.abs(questionScore - item.awardedMarks) > 0.001 || questionScore > question.marks) {
      return { ok: false, reason: `Criterion marks do not reconcile with the maximum for question ${question.id}.` };
    }
    breakdown.push({
      questionId: question.id,
      awardedMarks: questionScore,
      maxMarks: question.marks,
      feedback: item.feedback,
      matchedConcepts: item.matchedConcepts as string[],
      missingConcepts: item.missingConcepts as string[],
      criterionBreakdown,
    });
    totalScore += questionScore;
    maxScore += question.marks;
  }
  if (!maxScore || !Number.isFinite(totalScore) || totalScore < 0 || totalScore > maxScore) {
    return { ok: false, reason: 'The total mark is outside the verified examination maximum.' };
  }
  const percentage = Math.round((totalScore / maxScore) * 1000) / 10;
  const band = finalBandForPercentage(percentage);
  return {
    ok: true,
    result: {
      totalScore,
      maxScore,
      percentage,
      band,
      summaryFeedback: finalSummaryForBand(band),
      breakdown,
      completedAt: new Date().toISOString(),
      provisional: false,
    },
  };
}
