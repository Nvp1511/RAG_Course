import test from 'node:test';
import * as domain from '../src/lib/domain.ts';
import assert from 'node:assert/strict';
import { courseColors, courseIcons, defaultCourseColor, friendlyAuthError, MAX_FILE_MB, normalizeAccountId, resolveAppearance, validateCourse, validateFile, validateUsername } from '../src/lib/domain.ts';
import { mapApiDocs } from '../src/lib/mappers.ts';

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
  assert.match(friendlyIndexMessage('Máy chủ xử lý quá thời gian chờ của cổng kết nối (524).'), /tiếp tục chuẩn bị ở nền/);
  assert.equal(friendlyIndexMessage('Khóa học chưa có tài liệu nào hoặc chưa có file hợp lệ.'), 'Khóa học chưa có tài liệu nào hoặc chưa có file hợp lệ.');
});

test('mapApiDocs maps uploaded and indexing to processing, indexed to ready, and failed with appropriate reason', () => {
  const mapped = mapApiDocs(
    [
      { document_id: 1, course_id: 9, filename: 'a.pdf', filepath: 'a.pdf', status: 'uploaded', upload_at: '2026-01-01T00:00:00Z' },
      { document_id: 2, course_id: 9, filename: 'b.pdf', filepath: 'b.pdf', status: 'indexing', upload_at: '2026-01-01T00:00:00Z' },
      { document_id: 3, course_id: 9, filename: 'c.pdf', filepath: 'c.pdf', status: 'indexed', upload_at: '2026-01-01T00:00:00Z' },
      { document_id: 4, course_id: 9, filename: 'd.pdf', filepath: 'd.pdf', status: 'failed', upload_at: '2026-01-01T00:00:00Z' },
      { document_id: 5, course_id: 9, filename: 'e.pdf', filepath: 'e.pdf', status: 'failed', upload_at: '2026-01-01T00:00:00Z', error: 'Lỗi khi index tài liệu: 429 RESOURCE_EXHAUSTED' },
    ],
    '9',
  );

  assert.equal(mapped[0].status, 'processing');
  assert.equal(mapped[0].statusText, 'Đang chuẩn bị…');
  assert.equal(mapped[1].status, 'processing');
  assert.equal(mapped[1].statusText, 'Đang chuẩn bị…');
  assert.equal(mapped[2].status, 'ready');
  assert.equal(mapped[2].statusText, 'Sẵn sàng để hỏi');
  assert.equal(mapped[3].status, 'failed');
  assert.equal(mapped[3].statusText, 'Không đọc được nội dung tệp');
  assert.equal(mapped[4].status, 'failed');
  assert.match(mapped[4].statusText, /hết hạn mức/);
});
