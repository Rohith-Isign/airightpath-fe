import test from 'node:test';
import assert from 'node:assert/strict';
import { levelStats, demonstratedLevels, highestRecordedLevel, withRecordedLevelEvidence, earnedInterviewScore } from '../src/utils/interview-level-evidence.utils.ts';
const row = (level, score = 8, skill = 'Java') => ({ number: 1, level, skill, score, answered: true, skipped: false, correct: score >= 6 });
const evaluation = { overallScore: 8.5, confidence: 0.9, recommendation: 'HIRE', meetsPassMark: true,
  categoryScores: [{ category: 'Technical', score: 8.5, highestLevel: 'EXPERT', questionNumbers: [1] }],
  skillScores: [{ skill: 'Java', score: 8.5, highestLevel: 'EXPERT', questionNumbers: [1], assessed: true }] };

test('Advanced answers do not award Expert percentages or lower-level achievements', () => {
  const rows = [row('ADVANCED')];
  assert.equal(levelStats(rows).ADVANCED.percent, 80);
  assert.equal(levelStats(rows).EXPERT.percent, null);
  assert.deepEqual(demonstratedLevels(rows), ['ADVANCED']);
  assert.equal(highestRecordedLevel(rows), 'ADVANCED');
});
test('legacy model level claims cannot substitute for unrecorded question levels', () => {
  const result = withRecordedLevelEvidence(evaluation, [row(null)], 'L3_ADVANCED_TECHNICAL');
  assert.equal(result.skillScores[0].highestLevel, null);
  assert.equal(result.categoryScores[0].highestLevel, null);
  assert.equal(result.evidenceLevel, 'INSUFFICIENT');
  assert.equal(result.meetsPassMark, null);
  assert.equal(result.confidence, null);
  assert.equal(result.recommendation, null);
  assert.equal(evaluation.skillScores[0].highestLevel, 'EXPERT');
});
test('missing Expert evidence withholds L3 suitability despite a high Advanced average', () => {
  const result = withRecordedLevelEvidence(evaluation, [row('ADVANCED', 9)], 'L3_ADVANCED_TECHNICAL');
  assert.equal(result.evidenceLevel, 'INSUFFICIENT');
  assert.equal(result.meetsPassMark, null);
});
test('recorded job-relevant Advanced and Expert answers retain a validated result', () => {
  const rows = [row('ADVANCED'), { ...row('EXPERT'), number: 2 }];
  const result = withRecordedLevelEvidence(evaluation, rows, 'L3_ADVANCED_TECHNICAL');
  assert.equal(result.meetsPassMark, true);
  assert.equal(result.skillScores[0].highestLevel, 'EXPERT');
});
test('skips count as zero and unanswered questions cannot demonstrate a level', () => {
  const rows = [row('EXPERT', 10), { ...row('EXPERT', null), skipped: true, answered: false }];
  assert.equal(levelStats(rows).EXPERT.percent, 50);
  assert.deepEqual(demonstratedLevels(rows), []);
  assert.equal(highestRecordedLevel([{ ...row('EXPERT', 10), answered: false }]), 'NONE');
});

test('a low scored L3 failure is not suppressed for missing Expert questions', () => {
  const failed = { ...evaluation, overallScore: 3.3, assessedScore: 3.3, evidenceLevel: 'PARTIAL',
    meetsPassMark: false, recommendation: 'NO_HIRE' };
  const result = withRecordedLevelEvidence(failed, [row('ADVANCED', 3.3)], 'L3_ADVANCED_TECHNICAL');
  assert.equal(result.meetsPassMark, false);
  assert.equal(result.evidenceLevel, 'PARTIAL');
  assert.equal(earnedInterviewScore(result), 3.3);
  assert.equal(result.skillScores[0].highestLevel, 'NONE');
});
test('an incomplete scored interview retains its score and one backend warning', () => {
  const partial = { ...evaluation, overallScore: 3.3, assessedScore: 3.3, evidenceLevel: 'INSUFFICIENT',
    meetsPassMark: null, recommendation: null, reviewReasons: ['More evidence is required.'] };
  const result = withRecordedLevelEvidence(partial, [row('ADVANCED', 3.3)], 'L3_ADVANCED_TECHNICAL');
  assert.equal(earnedInterviewScore(result), 3.3);
  assert.deepEqual(result.reviewReasons, partial.reviewReasons);
  assert.equal(result.meetsPassMark, null);
});
test('no evidence remains unscored, but a genuine zero is visible', () => {
  assert.equal(earnedInterviewScore({ ...evaluation, evidenceLevel: 'INSUFFICIENT', assessedScore: null }), null);
  assert.equal(earnedInterviewScore({ ...evaluation, overallScore: 0, assessedScore: 0, evidenceLevel: 'INSUFFICIENT' }), 0);
});
