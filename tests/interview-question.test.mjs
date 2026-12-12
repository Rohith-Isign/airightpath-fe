import test from 'node:test';
import assert from 'node:assert/strict';
import { detectWrittenAnswer } from '../src/utils/interview-question.utils.ts';

test('explicit written answers open the notepad even without a correct tag', () => {
  for (const text of [
    'Write the logic to check a palindrome.',
    'Could you please write pseudocode for this solution?',
    'Please type the expected output.',
    '[THEORY] Write the SQL query for the second highest salary.',
    'Using Java, implement a method to reverse a list.',
    'Enter your answer in the notepad.',
    'Please use the notepad for your answer.',
    'Please correct your code to handle an empty input.',
    '[ CODING ] Write a function.',
  ]) assert.equal(detectWrittenAnswer(text).isCoding, true, text);
});

test('oral explanations and questions about code do not open the notepad', () => {
  for (const text of [
    'Explain the logic behind dependency injection.',
    '[THEORY] Explain how you would write a class that is thread safe.',
    'What is the output of this program?',
    'How would you implement a cache?',
    'Explain how you would write a function in the editor.',
    'You do not need to write any code. Explain your approach.',
  ]) assert.equal(detectWrittenAnswer(text).isCoding, false, text);
});

test('all type tags are removed from displayed and spoken text', () => {
  assert.deepEqual(detectWrittenAnswer('[ THEORY ] [CODING] Write the logic.'),
    { cleanText: 'Write the logic.', isCoding: true });
});
