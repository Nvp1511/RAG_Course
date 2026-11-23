import test from 'node:test';
import * as domain from '../src/lib/domain.ts';
import assert from 'node:assert/strict';
import { courseColors, courseIcons, defaultCourseColor, friendlyAuthError, MAX_FILE_MB, normalizeAccountId, resolveAppearance, validateCourse, validateFile, validateUsername } from '../src/lib/domain.ts';

test('course names must be meaningful and not too long', () => {
  assert.ok(validateCourse(' '));
  assert.ok(validateCourse('a'));
  assert.ok(validateCourse('x'.repeat(101)));
  assert.equal(validateCourse('  Cơ sở dữ liệu  '), '');
});

test('accepts PDF, DOCX, TXT and MD up to the backend size limit', () => {
  for (const name of ['lesson.pdf', 'lesson.PDF', 'notes.docx', 'notes.txt', 'readme.MD']) {
    assert.equal(validateFile({ name, size: 2048 }), '', name);
  }
  assert.equal(validateFile({ name: 'big.pdf', size: MAX_FILE_MB * 1024 * 1024 }), '');
});

test('rejects unsupported, empty and oversized files', () => {
  assert.ok(validateFile({ name: 'virus.exe', size: 1 }));
  assert.ok(validateFile({ name: 'old.doc', size: 10 }));
  assert.ok(validateFile({ name: 'empty.pdf', size: 0 }));
  assert.ok(validateFile({ name: 'big.pdf', size: (MAX_FILE_MB + 1) * 1024 * 1024 }));
});

test('default course color is stable per course id', () => {
  assert.equal(defaultCourseColor(7), defaultCourseColor(7));
  assert.ok(courseColors.includes(defaultCourseColor(123)));
  assert.notEqual(defaultCourseColor(1), defaultCourseColor(2));
});

test('saved course appearance is used only when valid', () => {
  assert.deepEqual(resolveAppearance(3, { color: 'rose', icon: 'brain' }), { color: 'rose', icon: 'brain' });
  assert.deepEqual(resolveAppearance(3, undefined), { color: defaultCourseColor(3), icon: 'book' });
  assert.deepEqual(resolveAppearance(3, { color: 'neon', icon: 'rocket' }), { color: defaultCourseColor(3), icon: 'book' });
  assert.ok(courseIcons.includes('book'));
});

test('usernames: 2-60 chars, no spaces, no @', () => {
  assert.equal(validateUsername('minhanh'), '');
  assert.equal(validateUsername('  minh_anh.2024  '), '');
  assert.ok(validateUsername(''));
  assert.ok(validateUsername('m'));
  assert.ok(validateUsername('minh anh'));
  assert.ok(validateUsername('minh@gmail.com'));
  assert.ok(validateUsername('x'.repeat(61)));
});

test('account ids are compared in lowercase so case variants are the same account', () => {
  assert.equal(normalizeAccountId('  Minh@Gmail.COM '), 'minh@gmail.com');
  assert.equal(normalizeAccountId('Alice'), normalizeAccountId('alice'));
});

test('backend auth errors are shown in plain Vietnamese', () => {
  assert.match(friendlyAuthError('Username or email already registered'), /đã được dùng/);
  assert.equal(friendlyAuthError('Invalid username/email or password'), 'Sai tên đăng nhập/email hoặc mật khẩu.');
  assert.equal(friendlyAuthError('Mã OTP không hợp lệ'), 'Mã OTP không hợp lệ');
});

test('index messages from the backend are shown in plain words', () => {
  const { friendlyIndexMessage } = domain;
  assert.equal(friendlyIndexMessage('Index tài liệu khóa học thành công.'), 'Đã chuẩn bị xong tài liệu, bạn có thể đặt câu hỏi.');
  assert.match(friendlyIndexMessage("Lỗi khi index tài liệu: 429 RESOURCE_EXHAUSTED {'error': ...}"), /hết hạn mức/);
  assert.match(friendlyIndexMessage('Lỗi khi index tài liệu: Stream has ended unexpectedly'), /Máy chủ gặp lỗi/);
  assert.equal(friendlyIndexMessage('Khóa học chưa có tài liệu nào hoặc chưa có file hợp lệ.'), 'Khóa học chưa có tài liệu nào hoặc chưa có file hợp lệ.');
});

test('chat titles must not be empty or too long', () => {
  assert.equal(domain.validateChatTitle('Ôn thi cuối kỳ'), '');
  assert.ok(domain.validateChatTitle('   '));
  assert.ok(domain.validateChatTitle('x'.repeat(domain.MAX_CHAT_TITLE + 1)));
});

test('gemini key format and masking', () => {
  const key = 'AIza' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r';
  assert.equal(domain.validateGeminiKey(key), '');
  assert.ok(domain.validateGeminiKey(''));
  assert.ok(domain.validateGeminiKey('sk-1234567890abcdefghijklmnopqrstuv'));
  assert.ok(domain.validateGeminiKey('AIza short'));
  assert.equal(domain.maskApiKey(key), 'AIza…Q7r'.replace('…Q7r', '…' + key.slice(-4)));
});

test('only Gemini models that can answer questions are offered', () => {
  const raw = {
    models: [
      { name: 'models/gemini-3.5-flash', displayName: 'Gemini 3.5 Flash', supportedGenerationMethods: ['generateContent', 'countTokens'] },
      { name: 'models/gemini-embedding-001', displayName: 'Gemini Embedding', supportedGenerationMethods: ['embedContent'] },
      { name: 'models/gemini-3.5-flash-tts', displayName: 'Gemini TTS', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/imagen-4', displayName: 'Imagen 4', supportedGenerationMethods: ['predict'] },
      { name: 'models/gemini-3.5-pro', displayName: 'Gemini 3.5 Pro', supportedGenerationMethods: ['generateContent'] },
    ],
  };
  assert.deepEqual(domain.pickAnswerModels(raw), [
    { id: 'gemini-3.5-flash', label: 'Gemini 3.5 Flash' },
    { id: 'gemini-3.5-pro', label: 'Gemini 3.5 Pro' },
  ]);
  assert.deepEqual(domain.pickAnswerModels(null), []);
});
