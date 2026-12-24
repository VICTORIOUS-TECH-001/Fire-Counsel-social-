import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getExamMarkingProviderStatus,
  markQuestionWithRouter,
  validateQuestionMarkingDraft,
  validateVerifiedPageDraft,
} from '../src/server/examMarkingProvider.ts';

const input = {
  questionId: 'q-contract-1',
  prompt: 'Advise the parties on acceptance by post.',
  answer: 'The appellant accepted by posting the letter to the offeror.',
  maxMarks: 5,
  criteria: [
    { id: 'acceptance-rule', description: 'State the postal acceptance rule.', marks: 3, sourceIds: ['src-postal-rule'] },
    { id: 'application', description: 'Apply the rule to the facts.', marks: 2, sourceIds: ['src-postal-rule'] },
  ],
  sources: [],
};

const validDraft = {
  questionId: 'q-contract-1',
  criteria: [
    { criterionId: 'acceptance-rule', awardedMarks: 2, evidence: 'accepted by posting the letter', rationale: 'Identifies postal acceptance.' },
    { criterionId: 'application', awardedMarks: 1, evidence: 'to the offeror', rationale: 'Some factual application is present.' },
  ],
  feedback: 'The rule is identified but its legal effect needs fuller explanation.',
  strengths: ['Identifies acceptance by post.'],
  missingConcepts: ['Explain when postal acceptance becomes effective.'],
  requiresReview: false,
  reviewReason: '',
};

test('accepts criterion marks only when each mark is supported by a verbatim answer excerpt', () => {
  const result = validateQuestionMarkingDraft(input, validDraft);
  assert.equal(result.ok, true);
  assert.equal(result.awardedMarks, 3);
  assert.equal(result.draft.criteria.length, 2);
});

test('rejects marks above the approved criterion maximum', () => {
  const result = validateQuestionMarkingDraft(input, {
    ...validDraft,
    criteria: validDraft.criteria.map((criterion) => criterion.criterionId === 'acceptance-rule'
      ? { ...criterion, awardedMarks: 4 }
      : criterion),
  });
  assert.equal(result.ok, false);
});

test('rejects evidence that does not appear in the original answer', () => {
  const result = validateQuestionMarkingDraft(input, {
    ...validDraft,
    criteria: validDraft.criteria.map((criterion) => criterion.criterionId === 'application'
      ? { ...criterion, evidence: 'the offer was accepted by email' }
      : criterion),
  });
  assert.equal(result.ok, false);
  assert.match(result.reason, /verifiable quotation/);
});

test('rejects omitted, duplicated, or substituted rubric criteria', () => {
  const missing = validateQuestionMarkingDraft(input, { ...validDraft, criteria: validDraft.criteria.slice(0, 1) });
  assert.equal(missing.ok, false);
  const duplicate = validateQuestionMarkingDraft(input, {
    ...validDraft,
    criteria: [validDraft.criteria[0], { ...validDraft.criteria[0] }],
  });
  assert.equal(duplicate.ok, false);
});

test('accepts a visually verified page only when OCR and visible text agree with no uncertainty', () => {
  const result = validateVerifiedPageDraft(1, 'The rule applies to the facts.', {
    page: 1,
    transcription: 'The rule applies to the facts.',
    exactMatch: true,
    discrepancies: [],
    uncertainRegions: [],
    handwritingDetected: false,
  });
  assert.equal(result.ok, true);
});

test('router status stays opt-in and does not claim image capability', () => {
  const previousKey = process.env.AI_API_KEY;
  const previousVictoriousKey = process.env.VICTORIOUS_API_KEY;
  const previousBaseUrl = process.env.AI_BASE_URL;
  const previousEnabled = process.env.EXAM_MARKING_ENABLED;
  try {
    delete process.env.AI_API_KEY;
    delete process.env.VICTORIOUS_API_KEY;
    delete process.env.EXAM_MARKING_ENABLED;
    assert.equal(getExamMarkingProviderStatus().ready, false);
    process.env.AI_API_KEY = 'test-key-not-used-for-network';
    process.env.AI_BASE_URL = 'https://router.example/v1';
    process.env.EXAM_MARKING_ENABLED = 'false';
    const disabled = getExamMarkingProviderStatus();
    assert.equal(disabled.configured, true);
    assert.equal(disabled.ready, false);
    assert.equal(disabled.vision, 'unsupported');
    process.env.EXAM_MARKING_ENABLED = 'true';
    const optedIn = getExamMarkingProviderStatus();
    assert.equal(optedIn.ready, true);
    assert.equal(optedIn.vision, 'unsupported');
  } finally {
    if (previousKey === undefined) delete process.env.AI_API_KEY;
    else process.env.AI_API_KEY = previousKey;
    if (previousVictoriousKey === undefined) delete process.env.VICTORIOUS_API_KEY;
    else process.env.VICTORIOUS_API_KEY = previousVictoriousKey;
    if (previousBaseUrl === undefined) delete process.env.AI_BASE_URL;
    else process.env.AI_BASE_URL = previousBaseUrl;
    if (previousEnabled === undefined) delete process.env.EXAM_MARKING_ENABLED;
    else process.env.EXAM_MARKING_ENABLED = previousEnabled;
  }
});

test('marking uses the OpenAI-compatible Fire Counsel router with text-only string content', async () => {
  const previousKey = process.env.AI_API_KEY;
  const previousBaseUrl = process.env.AI_BASE_URL;
  const previousEnabled = process.env.EXAM_MARKING_ENABLED;
  const previousModel = process.env.AI_DEFAULT_MODEL;
  const originalFetch = globalThis.fetch;
  let capturedRequest;
  try {
    process.env.AI_API_KEY = 'router-test-key';
    process.env.AI_BASE_URL = 'https://router.example/v1';
    process.env.AI_DEFAULT_MODEL = 'auto';
    process.env.EXAM_MARKING_ENABLED = 'true';
    globalThis.fetch = async (url, init) => {
      capturedRequest = { url: String(url), init };
      return new Response(JSON.stringify({
        model: 'router/selected-model',
        choices: [{ message: { content: JSON.stringify(validDraft) } }],
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    };
    const result = await markQuestionWithRouter(input);
    assert.equal(result.awardedMarks, 3);
    assert.equal(result.model, 'router/selected-model');
    assert.equal(capturedRequest.url, 'https://router.example/v1/chat/completions');
    assert.equal(capturedRequest.init.headers.authorization, 'Bearer router-test-key');
    const payload = JSON.parse(capturedRequest.init.body);
    assert.equal(payload.model, 'auto');
    assert.equal(typeof payload.messages[1].content, 'string');
    assert.match(payload.messages[1].content, /studentAnswer/);
    assert.equal(payload.messages[1].content.includes('image_url'), false);
  } finally {
    globalThis.fetch = originalFetch;
    if (previousKey === undefined) delete process.env.AI_API_KEY;
    else process.env.AI_API_KEY = previousKey;
    if (previousBaseUrl === undefined) delete process.env.AI_BASE_URL;
    else process.env.AI_BASE_URL = previousBaseUrl;
    if (previousEnabled === undefined) delete process.env.EXAM_MARKING_ENABLED;
    else process.env.EXAM_MARKING_ENABLED = previousEnabled;
    if (previousModel === undefined) delete process.env.AI_DEFAULT_MODEL;
    else process.env.AI_DEFAULT_MODEL = previousModel;
  }
});

test('routes handwriting and OCR disagreements to manual review', () => {
  const handwritten = validateVerifiedPageDraft(1, 'The rule applies.', {
    page: 1,
    transcription: 'The rule applies.',
    exactMatch: true,
    discrepancies: [],
    uncertainRegions: [],
    handwritingDetected: true,
  });
  assert.equal(handwritten.ok, false);
  const mismatch = validateVerifiedPageDraft(1, 'The rule applies.', {
    page: 1,
    transcription: 'The rules apply.',
    exactMatch: true,
    discrepancies: [],
    uncertainRegions: [],
    handwritingDetected: false,
  });
  assert.equal(mismatch.ok, false);
});
