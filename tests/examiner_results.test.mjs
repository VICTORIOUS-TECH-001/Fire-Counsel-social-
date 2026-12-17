import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildFinalExamResult,
  computeExamRubricFingerprint,
} from '../src/server/examinerResults.ts';

const exam = {
  id: 'exam-1',
  userId: 'student-1',
  title: 'Contract Law',
  courseId: 'course-1',
  courseName: 'Contract Law',
  sourceIds: ['source-1'],
  format: 'Essay',
  durationMinutes: 60,
  questionCount: 1,
  difficulty: 'Moderate',
  markingOption: 'Fire Counsel marking guide',
  status: 'completed',
  scheduledDate: '2026-01-01T00:00:00.000Z',
  questions: [{
    id: 'question-1',
    prompt: 'Explain the postal acceptance rule.',
    marks: 5,
    sourceIds: ['source-1'],
    expectedConcepts: ['postal acceptance'],
    modelAnswer: 'Model answer is not used for examiner totals.',
    rubricCriteria: [
      { id: 'rule', description: 'State the rule.', marks: 3, sourceIds: ['source-1'] },
      { id: 'application', description: 'Apply the rule.', marks: 2, sourceIds: ['source-1'] },
    ],
  }],
  answers: { 'question-1': 'The postal rule applies when an acceptance is posted to the offeror.' },
  createdAt: '2026-01-01T00:00:00.000Z',
};

const validResult = {
  totalScore: 999,
  maxScore: 999,
  percentage: 100,
  band: 'Distinction',
  provisional: true,
  breakdown: [{
    questionId: 'question-1',
    awardedMarks: 3,
    maxMarks: 5,
    feedback: 'The rule is correctly identified and applied in part.',
    matchedConcepts: ['postal rule'],
    missingConcepts: ['explain when acceptance becomes effective'],
    criterionBreakdown: [
      { criterionId: 'rule', awardedMarks: 2, maxMarks: 3, evidence: 'postal rule applies', rationale: 'Correctly identifies the rule.' },
      { criterionId: 'application', awardedMarks: 1, maxMarks: 2, evidence: 'acceptance is posted', rationale: 'Applies the rule to the stated act.' },
    ],
  }],
};

test('builds a final question-level result from approved criteria and derives all totals server-side', () => {
  const validated = buildFinalExamResult(exam, validResult);
  assert.equal(validated.ok, true);
  assert.equal(validated.result.totalScore, 3);
  assert.equal(validated.result.maxScore, 5);
  assert.equal(validated.result.percentage, 60);
  assert.equal(validated.result.band, 'Credit');
  assert.equal(validated.result.provisional, false);
  assert.equal(validated.result.breakdown[0].awardedMarks, 3);
  assert.equal(validated.result.summaryFeedback.includes('AI-generated'), false);
});

test('refuses marks above criterion maxima, unsupported evidence, missing criteria, and substituted questions', () => {
  const tooManyMarks = structuredClone(validResult);
  tooManyMarks.breakdown[0].criterionBreakdown[0].awardedMarks = 4;
  tooManyMarks.breakdown[0].awardedMarks = 5;
  assert.equal(buildFinalExamResult(exam, tooManyMarks).ok, false);

  const inventedEvidence = structuredClone(validResult);
  inventedEvidence.breakdown[0].criterionBreakdown[0].evidence = 'accepted by email';
  assert.match(buildFinalExamResult(exam, inventedEvidence).reason, /verifiable quotation/);

  const missingCriterion = structuredClone(validResult);
  missingCriterion.breakdown[0].criterionBreakdown.pop();
  assert.match(buildFinalExamResult(exam, missingCriterion).reason, /every approved rubric criterion/);

  const substitutedQuestion = structuredClone(validResult);
  substitutedQuestion.breakdown[0].questionId = 'question-from-another-exam';
  assert.match(buildFinalExamResult(exam, substitutedQuestion).reason, /invalid or mismatched fields/);
});

test('does not publish a final result without a complete stored rubric', () => {
  const noRubric = structuredClone(exam);
  noRubric.questions[0].rubricCriteria = [];
  assert.equal(buildFinalExamResult(noRubric, validResult).ok, false);

  const changedSource = structuredClone(exam);
  changedSource.questions[0].sourceIds = ['different-source'];
  assert.notEqual(computeExamRubricFingerprint(changedSource), computeExamRubricFingerprint(exam));
});
