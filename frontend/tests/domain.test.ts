import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateCourse, validateFile, readySourceIds, createDemoAnswer, seedCourses, createSeedState, readDemoState } from '../src/lib/demo-domain.ts';

test('course names must be meaningful; unsupported and oversized files are rejected', () => {
  assert.ok(validateCourse('  '));
  assert.equal(validateCourse('Cơ sở dữ liệu'), '');
  assert.ok(validateFile({ name: 'virus.exe', size: 1 }));
  assert.ok(validateFile({ name: 'lesson.pdf', size: 21 * 1024 * 1024 }));
  assert.equal(validateFile({ name: 'lesson.PDF', size: 2048 }), '');
});

test('only ready documents from the current course can be selected', () => {
  const state = createSeedState();
  const first = seedCourses[0].id;
  const ids = readySourceIds(state.documents, first);
  assert.ok(ids.length > 0);
  assert.ok(ids.every(id => state.documents.some(doc => doc.id === id && doc.courseId === first && doc.status === 'ready')));
  state.documents.push({ ...state.documents[0], id: 'processing-demo', status: 'processing' });
  assert.ok(!readySourceIds(state.documents, first).includes('processing-demo'));
});

test('invalid persisted shapes recover to fixtures instead of breaking the next login', () => {
  const state = createSeedState();
  state.courses[0].name = 'Persisted custom title';
  let persisted = JSON.stringify(state);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => persisted } });
  assert.equal(readDemoState('test').courses[0].name, 'Persisted custom title');
  state.courses[0].icon = '__proto__';
  persisted = JSON.stringify(state);
  assert.equal(readDemoState('test').courses[0].name, seedCourses[0].name);
  state.courses[0].icon = 'database';
  state.courses[0].updatedAt = undefined as unknown as string;
  persisted = JSON.stringify(state);
  assert.equal(readDemoState('test').courses[0].name, seedCourses[0].name);
  persisted = '{bad JSON';
  assert.equal(readDemoState('test').courses.length, seedCourses.length);
});

test('mock answers cite only selected fixture sources; uploaded files are not claimed as analysed', () => {
  const state = createSeedState();
  const doc = state.documents.find(doc => doc.fixture)!;
  const answer = createDemoAnswer('Giải thích khái niệm chính', [doc]);
  assert.equal(answer.citations[0].documentId, doc.id);
  const unknown = createDemoAnswer('Phân tích tài liệu', [{ ...doc, fixture: undefined }]);
  assert.equal(unknown.citations.length, 0);
  assert.match(unknown.content, /chưa|demo/i);
  assert.equal(createDemoAnswer('Nội dung ngoài tài liệu: thời tiết', [doc]).citations.length, 0);
});
