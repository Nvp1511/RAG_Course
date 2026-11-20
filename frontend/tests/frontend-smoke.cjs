const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

let browser, context, page;
let errors;
before(async () => { browser = await chromium.launch({ channel: 'chrome', headless: true }); });
after(async () => { await browser?.close(); });
beforeEach(async () => {
  context = await browser.newContext({ viewport: { width: 1440, height: 950 } });
  await context.addInitScript(() => {
    const start = document.startViewTransition?.bind(document);
    if (start) document.startViewTransition = callback => (window.courseTransition = start(callback));
  });
  page = await context.newPage();
  page.setDefaultTimeout(4000);
  errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto(process.env.RAG_TEST_URL || 'http://127.0.0.1:5173');
  await page.getByRole('button', { name: /Khám phá với tài khoản demo/ }).click();
});
afterEach(async () => {
  await context?.close();
  assert.deepEqual(errors, [], 'no renderer errors');
});

async function openCourse() {
  await page.locator('.course-card-content').filter({ has: page.getByRole('heading', { name: 'Cơ sở dữ liệu', exact: true }) }).click();
  await page.getByRole('textbox', { name: 'Nhập câu hỏi' }).waitFor();
  await page.evaluate(() => window.courseTransition?.finished);
}

test('workspace puts real course history on the left and sources on the right', async () => {
  await page.waitForFunction(() => localStorage.getItem('rag-course-demo-v1:demo@ragcourse.local') !== null);
  await page.evaluate(() => {
    const key = 'rag-course-demo-v1:demo@ragcourse.local';
    const state = JSON.parse(localStorage.getItem(key));
    state.conversations = [
      ['today', 'Hỏi về khóa chính', 0, 'database'],
      ['yesterday', 'Ôn tập khóa ngoại', 1, 'database'],
      ['week', 'Câu hỏi về SQL', 5, 'database'],
      ['older', 'Bài học trước', 12, 'database'],
      ['other', 'Cuộc chat của môn khác', 0, 'networks'],
    ].map(([id, title, days, courseId]) => {
      const date = new Date();
      date.setDate(date.getDate() - days);
      return { id, title, courseId, updatedAt: date.toISOString(), messages: [{ id: `${id}-message`, role: 'user', content: title, citations: [] }] };
    });
    localStorage.setItem(key, JSON.stringify(state));
  });
  await page.reload();
  await page.getByRole('button', { name: /Khám phá với tài khoản demo/ }).click();
  await openCourse();
  const history = page.locator('.chat-history-panel');
  await history.waitFor();
  const [left, middle, right] = await Promise.all([
    history.boundingBox(), page.locator('.chat-panel').boundingBox(), page.locator('.sources-panel').boundingBox(),
  ]);
  assert.ok(left.x + left.width <= middle.x, 'history is left of chat');
  assert.ok(middle.x + middle.width <= right.x, 'sources are right of chat');
  for (const name of ['Hôm nay', 'Hôm qua', '7 ngày qua', 'Trước đó']) {
    assert.equal(await history.getByRole('heading', { name, exact: true }).count(), 1);
  }
  assert.equal(await history.getByRole('button', { name: 'Cuộc chat của môn khác', exact: true }).count(), 0);
  assert.equal(await history.getByRole('button', { name: 'Cuộc trò chuyện mới', exact: true }).getAttribute('aria-current'), 'page');
  await history.getByRole('button', { name: 'Hỏi về khóa chính', exact: true }).click();
  assert.equal(await page.locator('.message-user .message-content').textContent(), 'Hỏi về khóa chính');
  assert.equal(await history.getByRole('button', { name: 'Hỏi về khóa chính', exact: true }).getAttribute('aria-current'), 'page');
  const input = page.getByRole('textbox', { name: 'Nhập câu hỏi' });
  await input.fill('Bản nháp khi thu gọn lịch sử');
  await history.getByRole('button', { name: 'Thu gọn lịch sử chat', exact: true }).click();
  const reopen = page.getByRole('button', { name: 'Mở lịch sử chat', exact: true });
  await reopen.waitFor();
  assert.equal(await reopen.evaluate(el => document.activeElement === el), true);
  await reopen.click();
  assert.equal(await input.inputValue(), 'Bản nháp khi thu gọn lịch sử');
  await history.getByRole('button', { name: 'Chat mới', exact: true }).click();
  assert.equal(await input.inputValue(), '');
  assert.equal(await page.locator('.message').count(), 0);
  assert.equal(await history.getByRole('button', { name: 'Hỏi về khóa chính', exact: true }).count(), 1);
  await page.getByRole('button', { name: 'Về danh sách môn học', exact: true }).click();
  await openCourse();
  assert.equal(await history.getByRole('button', { name: 'Hỏi về khóa chính', exact: true }).count(), 1);
});

test('course navigation connects the same title and icon for 1.25 seconds and preserves the return position', async () => {
  const card = page.locator('.course-card').filter({ has: page.getByRole('heading', { name: 'Cơ sở dữ liệu', exact: true }) });
  await card.evaluate(element => element.scrollIntoView({ block: 'center' }));
  const scroll = await page.evaluate(() => window.scrollY);
  const titleName = await card.locator('h3').evaluate(element => getComputedStyle(element).viewTransitionName);
  const iconName = await card.locator('.course-icon').evaluate(element => getComputedStyle(element).viewTransitionName);
  assert.notEqual(titleName, 'none');
  assert.notEqual(iconName, 'none');
  await card.locator('.course-card-content').click();
  await page.waitForFunction(() => window.courseTransition);
  await page.evaluate(() => window.courseTransition.ready);
  assert.equal(await page.locator('.workspace-breadcrumb h1').evaluate(element => getComputedStyle(element).viewTransitionName), titleName);
  assert.equal(await page.locator('.breadcrumb-icon').evaluate(element => getComputedStyle(element).viewTransitionName), iconName);
  const durations = await page.evaluate(() => document.getAnimations().map(animation => animation.effect.getComputedTiming().duration));
  assert.ok(durations.includes(1250));
  await page.evaluate(() => window.courseTransition.finished);
  await page.getByRole('textbox', { name: 'Nhập câu hỏi' }).fill('Bản nháp sau chuyển cảnh');
  await page.getByRole('button', { name: 'Về danh sách môn học', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.courses-page'));
  await page.evaluate(() => window.courseTransition.finished);
  assert.ok(Math.abs(await page.evaluate(() => window.scrollY) - scroll) <= 1);
  await openCourse();
  await page.evaluate(() => window.courseTransition.finished);
  assert.equal(await page.getByRole('textbox', { name: 'Nhập câu hỏi' }).inputValue(), 'Bản nháp sau chuyển cảnh');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => { window.courseTransition = null; });
  await page.getByRole('button', { name: 'Về danh sách môn học', exact: true }).click();
  await page.locator('.courses-page').waitFor();
  assert.equal(await page.evaluate(() => window.courseTransition), null);
  await page.evaluate(() => { document.startViewTransition = undefined; });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openCourse();
  await page.getByRole('button', { name: 'Về danh sách môn học', exact: true }).click();
  await page.locator('.courses-page').waitFor();
});

test('selected reference welcome keeps source-aware suggestions inside the introduction', async () => {
  await openCourse();
  const intro = page.locator('.chat-welcome');
  assert.equal(await intro.locator('h3').textContent(), 'Cơ sở dữ liệu');
  assert.equal(await page.locator('.welcome-symbol').count(), 1);
  assert.match(await intro.textContent(), /Từ mô hình quan hệ đến/);
  assert.equal(await intro.locator('.suggestion-list button').count(), 3);
  assert.equal(await page.locator('.chat-footer .suggestion-list').count(), 0);
  assert.equal(await page.locator('.chat-panel').evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(254, 254, 251)');
  assert.equal(await page.getByRole('heading', { name: 'Lịch sử chat', exact: true }).count(), 1);
  await page.getByRole('checkbox', { name: 'Chọn tất cả nguồn sẵn sàng', exact: true }).uncheck();
  assert.equal(await page.locator('.suggestion-list button').count(), 0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(await intro.evaluate(el => getComputedStyle(el).animationName), 'none');
  await page.getByRole('checkbox', { name: 'Chọn tất cả nguồn sẵn sàng', exact: true }).check();
  await intro.locator('.suggestion-list button').first().click();
  await page.getByRole('button', { name: 'Gửi câu hỏi', exact: true }).click();
  await page.locator('.message-assistant').waitFor();
  assert.equal(await page.locator('.suggestion-list').count(), 0);
  await page.getByRole('button', { name: 'Chat mới', exact: true }).click();
  await intro.waitFor();
  assert.equal(await intro.locator('.suggestion-list button').count(), 3);
});

test('empty workspace guides upload without unusable suggestions and keeps the short window clear', async () => {
  await page.setViewportSize({ width: 1366, height: 720 });
  await page.getByRole('button', { name: 'Tạo môn học', exact: true }).click();
  await page.getByRole('textbox', { name: 'Tên môn học', exact: true }).fill('Lập trình nhúng');
  await page.getByRole('dialog').getByRole('button', { name: 'Tạo môn học', exact: true }).click();
  await page.locator('.course-card-content').filter({ has: page.getByRole('heading', { name: 'Lập trình nhúng', exact: true }) }).click();
  await page.getByRole('textbox', { name: 'Nhập câu hỏi' }).waitFor();
  assert.equal(await page.locator('.suggestion-list button').count(), 0, 'no question prompts before sources exist');
  assert.equal(await page.locator('.source-search').count(), 0);
  assert.equal(await page.locator('.source-select-all').count(), 0);
  for (const height of [720, 600]) {
    await page.setViewportSize({ width: 1366, height });
    assert.ok(await page.locator('.chat-scroll').evaluate(el => el.scrollHeight <= el.clientHeight + 1), `empty state fits at ${height}px`);
  }
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.locator('.chat-welcome').getByRole('button', { name: 'Thêm tài liệu', exact: true }).click(),
  ]);
  await chooser.setFiles([{ name: 'bai-hoc.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: Buffer.from('demo') }]);
  const source = page.getByRole('checkbox', { name: 'Chọn bai-hoc.docx', exact: true });
  await page.waitForFunction(() => !document.querySelector('input[aria-label="Chọn bai-hoc.docx"]')?.disabled);
  await source.check();
  await page.locator('.suggestion-list button').first().click();
  const input = page.getByRole('textbox', { name: 'Nhập câu hỏi' });
  assert.ok((await input.inputValue()).length > 0);
  const before = (await input.boundingBox()).height;
  await input.fill('Một\nHai\nBa\nBốn');
  assert.ok((await input.boundingBox()).height > before, 'composer grows with multiline input');
  await source.uncheck();
  assert.equal(await input.inputValue(), 'Một\nHai\nBa\nBốn', 'changing selection keeps the draft');
  assert.equal(await page.getByRole('button', { name: 'Gửi câu hỏi', exact: true }).isDisabled(), true);
  assert.equal(await page.locator('.suggestion-list button').count(), 0);
});

test('course filters and layout survive a visit to the workspace', async () => {
  await page.getByRole('textbox', { name: 'Tìm môn học' }).fill('dữ liệu');
  await page.getByRole('combobox', { name: 'Sắp xếp môn học' }).selectOption('name');
  await page.getByRole('button', { name: 'Xem dạng danh sách', exact: true }).click();
  await openCourse();
  await page.getByRole('button', { name: 'Về danh sách môn học', exact: true }).click();
  const search = page.getByRole('textbox', { name: 'Tìm môn học' });
  await search.waitFor();
  assert.equal(await search.inputValue(), 'dữ liệu');
  assert.equal(await page.getByRole('combobox', { name: 'Sắp xếp môn học' }).inputValue(), 'name');
  assert.equal(await page.getByRole('button', { name: 'Xem dạng danh sách', exact: true }).getAttribute('aria-pressed'), 'true');
});

test('account and course menus dismiss outside or with Escape and return keyboard focus', async () => {
  for (const [trigger, menu] of [
    [page.locator('.user-trigger'), page.locator('.user-dropdown')],
    [page.getByRole('button', { name: 'Tùy chọn Cơ sở dữ liệu', exact: true }), page.locator('.card-dropdown')],
  ]) {
    await trigger.click();
    await menu.waitFor();
    await menu.getByRole('button').first().focus();
    await page.keyboard.press('Escape');
    await menu.waitFor({ state: 'hidden' });
    assert.equal(await trigger.evaluate(el => document.activeElement === el), true);
    await trigger.click();
    await menu.waitFor();
    await page.getByRole('heading', { name: /Mọi kiến thức/ }).click();
    await menu.waitFor({ state: 'hidden' });
  }
});

test('upload reports every rejection, including files beyond the batch limit', async () => {
  await openCourse();
  const files = Array.from({ length: 8 }, (_, i) => ({ name: `lesson-${i}.pdf`, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-test') }));
  files.push(
    { name: `unsupported-${'x'.repeat(160)}.exe`, mimeType: 'application/octet-stream', buffer: Buffer.from('invalid') },
    { name: 'empty.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(0) },
    { name: 'overflow-1.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-test') },
    { name: 'overflow-2.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-test') },
  );
  await page.getByLabel('Chọn tài liệu PDF hoặc DOCX', { exact: true }).setInputFiles(files);
  const status = await page.locator('.toast').textContent();
  assert.match(status, /Đã chọn 8 tệp/);
  assert.match(status, /2 tệp.*10 tệp/);
  assert.match(status, /Chỉ hỗ trợ tài liệu PDF hoặc DOCX/);
  assert.match(status, /Tệp rỗng/);
  assert.equal(await page.locator('.source-row').count(), 10);
  for (const width of [320, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 850 });
    assert.ok(await page.locator('.toast').evaluate(el => el.scrollWidth <= el.clientWidth), `upload notice fits at ${width}px`);
  }
});

test('interrupted chat can retry without duplicate questions or losing a new draft', async () => {
  await page.locator('.demo-badge').click();
  await page.getByRole('radio', { name: /Phản hồi chậm/ }).check();
  await page.getByRole('button', { name: 'Lưu thiết lập', exact: true }).click();
  await openCourse();
  const input = page.getByRole('textbox', { name: 'Nhập câu hỏi' });
  await input.fill('Giải thích các khái niệm chính');
  await page.getByRole('button', { name: 'Gửi câu hỏi', exact: true }).click();
  await page.locator('.chat-pending').waitFor();
  await page.getByRole('button', { name: 'Về danh sách môn học', exact: true }).click();
  await openCourse();
  const retry = page.getByRole('button', { name: 'Thử lại câu trả lời', exact: true });
  await retry.waitFor();
  await page.getByRole('checkbox', { name: 'Chọn tất cả nguồn sẵn sàng', exact: true }).uncheck();
  assert.equal(await retry.isDisabled(), true);
  await page.getByRole('checkbox', { name: 'Chọn tất cả nguồn sẵn sàng', exact: true }).check();
  await input.fill('Bản nháp câu tiếp theo');
  await retry.click();
  await page.locator('.chat-pending').waitFor();
  assert.equal(await page.locator('.message-user').count(), 1);
  assert.equal(await input.inputValue(), 'Bản nháp câu tiếp theo');
  await page.locator('.message-assistant').waitFor({ timeout: 8000 });
  assert.equal(await page.locator('.message-user').count(), 1);
  assert.equal(await page.locator('.message-assistant').count(), 1);
  assert.equal(await retry.count(), 0);
  await page.locator('.message-citations button').first().click();
  await page.waitForFunction(() => document.querySelector('canvas')?.width > 0);
  await page.getByRole('button', { name: 'Đóng phần xem nguồn', exact: true }).click();
  assert.equal(await input.inputValue(), 'Bản nháp câu tiếp theo');
});

test('clipboard failure is visible and a later successful copy recovers', async () => {
  await openCourse();
  await page.getByRole('textbox', { name: 'Nhập câu hỏi' }).fill('Tóm tắt nội dung tài liệu');
  await page.getByRole('button', { name: 'Gửi câu hỏi', exact: true }).click();
  const copy = page.getByRole('button', { name: 'Sao chép câu trả lời', exact: true });
  await copy.waitFor();
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw new Error('Clipboard denied'); } } }));
  await copy.click();
  await page.locator('.toast').filter({ hasText: /Không sao chép được/ }).waitFor();
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => {} } }));
  await copy.click();
  await copy.filter({ hasText: 'Đã sao chép' }).waitFor();
});

test('reference navigation and two accessible resizers preserve drafts and panel sizes', async () => {
  await openCourse();
  assert.equal(await page.locator('.app-header').count(), 1, 'reference app navigation is present');
  assert.equal(await page.locator('.workspace-toolbar').count(), 1);
  assert.equal(await page.locator('.user-trigger').count(), 1, 'account controls appear once');
  const input = page.getByRole('textbox', { name: 'Nhập câu hỏi' });
  await input.fill('Bản nháp khi chỉnh cột');
  for (const [name, panel, delta] of [
    ['Độ rộng cột lịch sử', '.chat-history-panel', 60],
    ['Độ rộng cột nguồn', '.sources-panel', -70],
  ]) {
    const handle = page.getByRole('separator', { name, exact: true });
    const before = await page.locator(panel).boundingBox();
    const box = await handle.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + 100);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + delta, box.y + 100, { steps: 8 });
    await page.mouse.up();
    const after = await page.locator(panel).boundingBox();
    assert.ok(after.width >= before.width + 50, `${name} drags independently`);
    await handle.focus();
    await page.keyboard.press('Home');
    assert.equal(await handle.getAttribute('aria-valuenow'), await handle.getAttribute('aria-valuemin'));
    await page.keyboard.press('End');
    assert.equal(await handle.getAttribute('aria-valuenow'), await handle.getAttribute('aria-valuemax'));
    await page.keyboard.press(name === 'Độ rộng cột nguồn' ? 'ArrowRight' : 'ArrowLeft');
    assert.ok(Number(await handle.getAttribute('aria-valuenow')) < Number(await handle.getAttribute('aria-valuemax')));
  }
  const savedWidth = (await page.locator('.sources-panel').boundingBox()).width;
  await page.setViewportSize({ width: 1181, height: 900 });
  await page.waitForFunction(() => document.querySelector('.chat-panel').getBoundingClientRect().width >= 320);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.setViewportSize({ width: 1440, height: 950 });
  await page.waitForFunction(width => document.querySelector('.sources-panel').getBoundingClientRect().width === width, savedWidth);
  await page.getByRole('button', { name: 'Thu gọn danh sách nguồn', exact: true }).click();
  await page.getByRole('button', { name: 'Mở cột bên phải', exact: true }).click();
  assert.equal((await page.locator('.sources-panel').boundingBox()).width, savedWidth);
  assert.equal(await input.inputValue(), 'Bản nháp khi chỉnh cột');
  assert.ok((await page.locator('.chat-panel').boundingBox()).width >= 320);
  await page.getByRole('button', { name: 'Về danh sách môn học', exact: true }).click();
  await openCourse();
  assert.equal((await page.locator('.sources-panel').boundingBox()).width, savedWidth);
  assert.equal(await input.inputValue(), 'Bản nháp khi chỉnh cột');
});

test('compact sources can be searched without changing selection and still open PDFs', async () => {
  await openCourse();
  assert.ok((await page.locator('.source-row').first().boundingBox()).height <= 112);
  assert.ok((await page.locator('.source-dropzone').boundingBox()).height <= 128);
  const search = page.getByRole('textbox', { name: 'Tìm tài liệu', exact: true });
  await search.fill('MÔ HÌNH');
  assert.equal(await page.locator('.source-row').count(), 1);
  assert.match(await page.locator('.sources-footer').textContent(), /2 nguồn/);
  await search.fill('không-tồn-tại');
  await page.getByText('Không tìm thấy tài liệu', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Xóa tìm tài liệu', exact: true }).click();
  assert.equal(await page.locator('.source-row').count(), 2);
  assert.equal(await page.locator('.source-checkbox input:checked').count(), 2);
  await page.locator('.source-name').first().click();
  await page.waitForFunction(() => document.querySelector('canvas')?.width > 0);
});

test('moving sources keeps contextual prompts and does not claim uploaded content was analysed', async () => {
  await openCourse();
  assert.equal(await page.locator('.chat-history-panel').count(), 1);
  assert.equal(await page.locator('.insights-panel').count(), 0);
  const suggestion = page.locator('.suggestion-list button').first();
  assert.match(await suggestion.getAttribute('title'), /mô hình dữ liệu quan hệ/i);
  assert.match(await suggestion.textContent(), /Giải thích các khái niệm chính/);
  await suggestion.click();
  assert.match(await page.getByRole('textbox', { name: 'Nhập câu hỏi' }).inputValue(), /mô hình dữ liệu quan hệ/i);
  await page.getByRole('checkbox', { name: 'Chọn tất cả nguồn sẵn sàng', exact: true }).uncheck();
  await page.getByLabel('Chọn tài liệu PDF hoặc DOCX', { exact: true }).setInputFiles([{ name: 'local-only.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-test') }]);
  const local = page.getByRole('checkbox', { name: 'Chọn local-only.pdf', exact: true });
  await page.waitForFunction(() => !document.querySelector('input[aria-label="Chọn local-only.pdf"]')?.disabled);
  await local.check();
  assert.match(await page.locator('.source-row').filter({ hasText: 'local-only.pdf' }).textContent(), /chưa.*phân tích/i);
  const introduction = page.locator('.notebook-summary');
  assert.doesNotMatch(await introduction.textContent(), /Cơ sở dữ liệu quan hệ tổ chức/);
  assert.match(await introduction.textContent(), /chưa.*phân tích/i);
});

test('workspace typography and responsive panels fit supported widths', async () => {
  await openCourse();
  for (const width of [320, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    if (width > 850 && await page.getByRole('button', { name: 'Mở lịch sử chat', exact: true }).isVisible()) {
      await page.getByRole('button', { name: 'Mở lịch sử chat', exact: true }).click();
    }
    if (width > 1180 && await page.getByRole('button', { name: 'Mở cột bên phải', exact: true }).isVisible()) {
      await page.getByRole('button', { name: 'Mở cột bên phải', exact: true }).click();
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `no page overflow at ${width}`);
    assert.ok(await page.getByRole('textbox', { name: 'Nhập câu hỏi' }).evaluate(el => el.getBoundingClientRect().bottom <= innerHeight));
    const title = await page.locator('.chat-welcome h3').evaluate(el => getComputedStyle(el).fontFamily);
    assert.match(title, /Cambria|Times New Roman/);
    if (width <= 850) {
      await page.getByRole('button', { name: 'Mở lịch sử chat', exact: true }).click();
      assert.equal(await page.getByRole('button', { name: 'Chat mới', exact: true }).isVisible(), true);
      assert.ok((await page.locator('.chat-history-panel').boundingBox()).width >= 220);
      await page.getByRole('button', { name: 'Thu gọn lịch sử chat', exact: true }).click();
      await page.getByRole('button', { name: 'Mở cột bên phải', exact: true }).click();
      assert.equal(await page.locator('.sources-panel').isVisible(), true);
      assert.ok((await page.locator('.sources-panel').boundingBox()).width >= 260);
      assert.equal(await page.locator('.chat-history-panel').count(), 0);
      await page.getByRole('button', { name: 'Thu gọn danh sách nguồn', exact: true }).click();
    } else {
      assert.equal(await page.getByRole('heading', { name: 'Lịch sử chat', exact: true }).isVisible(), true);
      assert.equal(await page.getByRole('button', { name: 'Chat mới', exact: true }).isVisible(), true);
    }
    assert.equal(await page.getByRole('button', { name: /^Tài khoản / }).isVisible(), true);
    assert.equal(await page.getByRole('separator').count(), width <= 850 ? 0 : width <= 1180 ? 1 : 2);
  }
});

test('native typography and file and answer feedback preserve the draft', async () => {
  const courseFont = await page.locator('.app-header').evaluate(el => getComputedStyle(el).fontFamily);
  await openCourse();
  assert.match(await page.locator('.workspace-page').evaluate(el => getComputedStyle(el).fontFamily), /Segoe UI/);
  assert.equal(await page.locator('.workspace-page').evaluate(el => getComputedStyle(el).fontFamily), courseFont, 'native body typography matches the app');
  assert.match(await page.locator('.chat-welcome h3').evaluate(el => getComputedStyle(el).fontFamily), /Cambria/);
  await page.getByRole('separator', { name: 'Độ rộng cột nguồn', exact: true }).focus();
  await page.keyboard.press('Home');
  assert.ok(await page.locator('.source-list').evaluate(list => [...list.querySelectorAll('.source-menu')].every(menu => menu.getBoundingClientRect().right <= list.getBoundingClientRect().right)), 'source menus fit even at minimum column width');
  const input = page.getByRole('textbox', { name: 'Nhập câu hỏi' });
  await input.fill('Bản nháp tiếng Việt');
  const dropzone = page.locator('.source-dropzone');
  const transfer = await page.evaluateHandle(() => {
    const data = new DataTransfer();
    data.items.add(new File(['%PDF-test'], 'keo-tha.pdf', { type: 'application/pdf' }));
    return data;
  });
  await dropzone.dispatchEvent('dragover', { dataTransfer: transfer });
  await page.locator('.source-dropzone.is-dragging').waitFor();
  assert.match(await dropzone.getAttribute('class'), /is-dragging/);
  await dropzone.dispatchEvent('dragleave', { dataTransfer: transfer });
  await page.locator('.source-dropzone:not(.is-dragging)').waitFor();
  assert.doesNotMatch(await dropzone.getAttribute('class'), /is-dragging/);
  await dropzone.dispatchEvent('dragover', { dataTransfer: transfer });
  await page.locator('.source-dropzone.is-dragging').waitFor();
  await dropzone.dispatchEvent('drop', { dataTransfer: transfer });
  await page.locator('.source-dropzone:not(.is-dragging)').waitFor();
  assert.doesNotMatch(await dropzone.getAttribute('class'), /is-dragging/);
  const row = page.locator('.source-row').filter({ hasText: 'keo-tha.pdf' });
  await row.locator('[disabled]').first().waitFor();
  assert.equal(await row.getAttribute('aria-busy'), 'true');
  assert.equal(await row.getAttribute('data-status'), 'processing');
  assert.equal(await input.inputValue(), 'Bản nháp tiếng Việt');
  await page.waitForFunction(() => document.querySelector('input[aria-label="Chọn keo-tha.pdf"]')?.disabled === false);
  assert.equal(await row.getAttribute('aria-busy'), 'false');
  assert.equal(await row.getAttribute('data-status'), 'ready');
  assert.match(await row.textContent(), /Chưa phân tích/);
  await row.getByRole('checkbox').check();
  assert.match(await row.getAttribute('class'), /source-selected/);
  await page.getByRole('button', { name: 'Đóng thông báo', exact: true }).click();
  await page.getByRole('button', { name: 'Gửi câu hỏi', exact: true }).click();
  await page.locator('.chat-pending .pending-dots').waitFor();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(await page.locator('.pending-dots i').first().evaluate(el => getComputedStyle(el).animationName), 'none');
  await page.locator('.message-assistant').waitFor();
  assert.equal(await page.locator('.message-assistant').evaluate(el => getComputedStyle(el).animationName), 'none');
  await transfer.dispose();
});

test('deleting a course releases its session files and drafts while keeping other courses', async () => {
  await page.evaluate(() => {
    const set = Map.prototype.set;
    window.sessionMaps = { files: [], drafts: [] };
    Map.prototype.set = function (key, value) {
      const maps = value instanceof File ? window.sessionMaps.files
        : value && typeof value.draft === 'string' && Array.isArray(value.selected) && 'conversationId' in value ? window.sessionMaps.drafts : null;
      if (maps && !maps.includes(this)) maps.push(this);
      return set.call(this, key, value);
    };
  });
  for (const [course, filename] of [['Cơ sở dữ liệu', 'deleted.pdf'], ['Mạng máy tính', 'kept.pdf']]) {
    await page.locator('.course-card-content').filter({ has: page.getByRole('heading', { name: course, exact: true }) }).click();
    await page.getByRole('textbox', { name: 'Nhập câu hỏi' }).fill(`Bản nháp ${course}`);
    await page.getByLabel('Chọn tài liệu PDF hoặc DOCX', { exact: true }).setInputFiles({ name: filename, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-test') });
    await page.getByRole('button', { name: 'Về danh sách môn học', exact: true }).click();
  }
  await page.getByRole('button', { name: 'Tùy chọn Cơ sở dữ liệu', exact: true }).click();
  await page.getByRole('button', { name: 'Xóa môn học', exact: true }).click();
  await page.getByRole('button', { name: 'Xóa môn học', exact: true }).click();
  await page.waitForFunction(() => window.sessionMaps.files.every(map => [...map.values()].every(file => file.name !== 'deleted.pdf')));
  const retained = await page.evaluate(() => ({
    files: window.sessionMaps.files.flatMap(map => [...map.values()].map(file => file.name)),
    drafts: window.sessionMaps.drafts.flatMap(map => [...map.keys()]),
  }));
  assert.deepEqual(retained.files, ['kept.pdf']);
  assert.deepEqual(retained.drafts, ['networks']);
  await page.locator('.course-card-content').filter({ has: page.getByRole('heading', { name: 'Mạng máy tính', exact: true }) }).click();
  assert.equal(await page.getByRole('textbox', { name: 'Nhập câu hỏi' }).inputValue(), 'Bản nháp Mạng máy tính');
  assert.equal(await page.locator('.source-name').filter({ hasText: 'kept.pdf' }).count(), 1);
});

test('switching equal-length conversations shows the latest message without disrupting the current chat', async () => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => {
    const key = 'rag-course-demo-v1:demo@ragcourse.local';
    const state = JSON.parse(localStorage.getItem(key));
    state.conversations = ['A', 'B'].map(letter => ({
      id: letter, courseId: 'database', title: `Lịch sử ${letter}`, updatedAt: new Date().toISOString(),
      messages: Array.from({ length: 12 }, (_, i) => ({ id: `${letter}-${i}`, role: i % 2 ? 'assistant' : 'user', content: `Tin nhắn ${letter} ${i}\n` + 'Nội dung kiểm tra vị trí cuộn. '.repeat(letter === 'A' ? 20 : 35), citations: [] })),
    }));
    localStorage.setItem(key, JSON.stringify(state));
  });
  await page.reload();
  await page.getByRole('button', { name: /Khám phá với tài khoản demo/ }).click();
  await openCourse();
  await page.getByRole('button', { name: 'Lịch sử A', exact: true }).click();
  await page.locator('.chat-scroll').evaluate(el => { el.scrollTop = 650; el.dispatchEvent(new Event('scroll')); });
  await page.getByRole('button', { name: 'Lịch sử B', exact: true }).click();
  assert.equal(await page.locator('.message-content').last().textContent().then(text => text.startsWith('Tin nhắn B 11')), true);
  assert.ok(await page.locator('.chat-scroll').evaluate(el => el.scrollHeight - el.scrollTop - el.clientHeight <= 1), 'the newly selected conversation opens at its end');
  await page.locator('.chat-scroll').evaluate(el => { el.scrollTop = 650; el.dispatchEvent(new Event('scroll')); });
  const input = page.getByRole('textbox', { name: 'Nhập câu hỏi' });
  await input.fill('Giải thích khái niệm chính');
  await input.press('Enter');
  await page.locator('.chat-pending').waitFor();
  assert.equal(await input.evaluate(el => document.activeElement === el), true);
  await page.locator('.chat-pending').waitFor({ state: 'hidden' });
  assert.equal(await page.locator('.chat-scroll').evaluate(el => el.scrollTop), 650, 'new messages preserve the reading position in the same conversation');
  await page.getByRole('button', { name: 'Chat mới', exact: true }).click();
  assert.equal(await page.locator('.chat-scroll').evaluate(el => el.scrollTop), 0);
  await input.fill('Tóm tắt nội dung tài liệu');
  await input.press('Enter');
  await page.locator('.chat-pending').waitFor();
  assert.equal(await input.evaluate(el => document.activeElement === el), true, 'the first message keeps the composer focused');
});

test('welcome starts at the top in a short window and after starting a new chat', async () => {
  await page.setViewportSize({ width: 1440, height: 600 });
  await openCourse();
  assert.equal(await page.locator('.chat-scroll').evaluate(el => el.scrollTop), 0);
  await page.getByRole('textbox', { name: 'Nhập câu hỏi' }).fill('Tóm tắt nội dung tài liệu');
  await page.getByRole('button', { name: 'Gửi câu hỏi', exact: true }).click();
  await page.locator('.message-assistant').waitFor();
  await page.getByRole('button', { name: 'Chat mới', exact: true }).click();
  assert.equal(await page.locator('.chat-scroll').evaluate(el => el.scrollTop), 0);
  await page.getByRole('textbox', { name: 'Nhập câu hỏi' }).fill('Giải thích khái niệm chính');
  await page.getByRole('button', { name: 'Gửi câu hỏi', exact: true }).click();
  await page.locator('.message-assistant').waitFor();
  assert.ok(await page.locator('.chat-scroll').evaluate(el => el.scrollHeight - el.scrollTop - el.clientHeight <= 1));
});

async function journeyLogout() {
  await page.locator('.user-trigger').click();
  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  const confirmation = page.getByRole('dialog', { name: /Đăng xuất/ });
  if (await confirmation.count()) await confirmation.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  await page.getByRole('button', { name: /Khám phá với tài khoản demo/ }).waitFor();
}

test('journey: account names follow only completed matching registration', async () => {
  for (const [complete, email, expected] of [
    [false, 'tai-khoan-b@example.test', 'tai-khoan-b'],
    [true, 'registered@example.test', 'Người đăng ký A'],
    [true, 'tai-khoan-c@example.test', 'tai-khoan-c'],
  ]) {
    await journeyLogout();
    await page.getByRole('button', { name: 'Đăng ký', exact: true }).click();
    await page.getByRole('textbox', { name: 'Họ và tên', exact: true }).fill('Người đăng ký A');
    if (complete) {
      await page.getByRole('textbox', { name: 'Email', exact: true }).fill('registered@example.test');
      await page.getByLabel('Mật khẩu', { exact: true }).fill('demo123');
      await page.getByLabel('Xác nhận mật khẩu', { exact: true }).fill('demo123');
      await page.getByRole('button', { name: 'Tạo tài khoản demo', exact: true }).click();
      await page.locator('.form-success').waitFor();
    } else await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await page.getByRole('textbox', { name: 'Email', exact: true }).fill(email);
    await page.getByLabel('Mật khẩu', { exact: true }).fill('demo123');
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await page.locator('.user-trigger').waitFor();
    assert.equal(await page.locator('.user-name').textContent(), expected);
    await page.locator('.user-trigger').click();
    assert.equal(await page.locator('.user-dropdown-info small').textContent(), email);
    await page.keyboard.press('Escape');
  }
});

test('journey: creating a course reveals it through an active filter', async () => {
  await page.getByRole('textbox', { name: 'Tìm môn học', exact: true }).fill('Cơ sở');
  await page.getByRole('button', { name: 'Tạo môn học', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'Tên môn học', exact: true }).fill('Hóa học mới');
  await dialog.getByRole('button', { name: 'Tạo môn học', exact: true }).click();
  const created = page.locator('.course-card-content').filter({ has: page.getByRole('heading', { name: 'Hóa học mới', exact: true }) });
  assert.equal(await created.isVisible(), true, 'the successful create exposes the new course');
  await created.click();
  await page.getByRole('heading', { name: 'Hóa học mới', exact: true }).first().waitFor();
  await page.getByRole('textbox', { name: 'Nhập câu hỏi' }).waitFor();
});

test('journey: source menus dismiss and remain exclusive', async () => {
  await openCourse();
  const triggers = page.getByLabel(/^Tùy chọn tài liệu /);
  const menus = page.locator('.source-menu .dropdown:visible');
  await triggers.first().click();
  await page.getByRole('heading', { name: 'Trò chuyện', exact: true }).click();
  assert.equal(await menus.count(), 0, 'outside click dismisses source options');
  await triggers.first().click();
  await menus.getByRole('button', { name: 'Xem tài liệu', exact: true }).focus();
  await page.keyboard.press('Escape');
  assert.equal(await menus.count(), 0);
  assert.equal(await triggers.first().evaluate(el => document.activeElement === el), true);
  await triggers.first().click();
  assert.equal(await triggers.nth(1).evaluate(el => {
    const rect = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
  }), true, 'the first source menu does not cover the next source trigger');
  await triggers.nth(1).click();
  assert.equal(await menus.count(), 1, 'opening a second source closes the first menu');
  await menus.getByRole('button', { name: 'Xem tài liệu', exact: true }).click();
  assert.equal(await menus.count(), 0, 'viewing dismisses source options');
  await page.getByRole('button', { name: 'Đóng phần xem nguồn', exact: true }).click();
  await triggers.first().click();
  await menus.getByRole('button', { name: 'Xóa nguồn', exact: true }).click();
  assert.equal(await menus.count(), 0, 'opening deletion confirmation dismisses source options');
  await page.getByRole('dialog').getByRole('button', { name: 'Hủy', exact: true }).click();
  assert.equal(await triggers.first().evaluate(el => document.activeElement === el), true, 'canceling source deletion restores its trigger');
});

test('journey: failed answers retry the original turn without losing other work', async () => {
  await openCourse();
  const input = page.getByRole('textbox', { name: 'Nhập câu hỏi' });
  await input.fill('Giải thích khái niệm chính');
  await page.getByRole('button', { name: 'Gửi câu hỏi', exact: true }).click();
  await page.locator('.message-assistant').waitFor();
  const previousTurn = await page.locator('.message-content').allTextContents();
  await page.locator('.demo-badge').click();
  await page.getByRole('radio', { name: /Mô phỏng lỗi/ }).check();
  await page.getByRole('button', { name: 'Lưu thiết lập', exact: true }).click();
  await input.fill('Tóm tắt nội dung tài liệu');
  await page.getByRole('button', { name: 'Gửi câu hỏi', exact: true }).click();
  await page.locator('.message-failed').waitFor();
  await input.fill('Bản nháp tiếp theo phải còn nguyên');
  await page.locator('.demo-badge').click();
  await page.getByRole('radio', { name: /Bình thường/ }).check();
  await page.getByRole('button', { name: 'Lưu thiết lập', exact: true }).click();
  const retry = page.getByRole('button', { name: 'Thử lại câu trả lời', exact: true });
  assert.equal(await retry.isVisible(), true, 'a failed assistant answer can be retried');
  await retry.click();
  await page.locator('.chat-pending').waitFor();
  assert.equal(await page.locator('.message-user').count(), 2);
  assert.equal(await page.locator('.message-user .message-content').last().textContent(), 'Tóm tắt nội dung tài liệu');
  assert.equal(await input.inputValue(), 'Bản nháp tiếp theo phải còn nguyên');
  await page.locator('.chat-pending').waitFor({ state: 'hidden', timeout: 8000 });
  assert.equal(await page.locator('.message-user').count(), 2);
  assert.equal(await page.locator('.message-assistant').count(), 2);
  assert.equal(await page.locator('.message-failed').count(), 0);
  assert.deepEqual((await page.locator('.message-content').allTextContents()).slice(0, 2), previousTurn);
  assert.equal(await input.inputValue(), 'Bản nháp tiếp theo phải còn nguyên');
});

test('journey: demo settings commit only on Save', async () => {
  const badge = page.locator('.demo-badge');
  await badge.click();
  await page.getByRole('radio', { name: /Mô phỏng lỗi/ }).check();
  await page.keyboard.press('Escape');
  assert.match(await badge.textContent(), /Chế độ demo/);
  await badge.click();
  assert.equal(await page.getByRole('radio', { name: /Bình thường/ }).isChecked(), true);
  await page.getByRole('radio', { name: /Phản hồi chậm/ }).check();
  await page.getByRole('button', { name: 'Đóng hộp thoại', exact: true }).click();
  assert.match(await badge.textContent(), /Chế độ demo/);
  await badge.click();
  assert.equal(await page.getByRole('radio', { name: /Bình thường/ }).isChecked(), true);
  await page.getByRole('radio', { name: /Mô phỏng lỗi/ }).check();
  await page.getByRole('button', { name: 'Lưu thiết lập', exact: true }).click();
  assert.match(await badge.textContent(), /Demo trạng thái lỗi/);
});

test('journey: Help remains reachable at 800px', async () => {
  await page.setViewportSize({ width: 800, height: 850 });
  await page.locator('.user-trigger').click();
  const help = page.getByRole('button', { name: 'Hướng dẫn', exact: true });
  assert.equal(await help.isVisible(), true);
  await help.click();
  await page.getByRole('dialog', { name: 'Một không gian, ba bước khám phá', exact: true }).waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await page.getByRole('dialog').count(), 0);
  assert.equal(await page.locator('.user-trigger').evaluate(el => document.activeElement === el), true, 'closing compact Help restores the account trigger');
});

test('journey: narrow source overlay closes with Escape and keeps covered controls out of focus', async () => {
  await page.setViewportSize({ width: 800, height: 600 });
  await openCourse();
  const input = page.getByRole('textbox', { name: 'Nhập câu hỏi' });
  await input.fill('Bản nháp khi dùng bàn phím');
  await page.getByRole('button', { name: 'Mở cột bên phải', exact: true }).click();
  const sources = page.locator('.sources-panel');
  await sources.getByRole('button', { name: 'Thu gọn danh sách nguồn', exact: true }).focus();
  for (let i = 0; i < 35; i++) {
    await page.keyboard.press('Tab');
    const coveredFocus = await page.locator('.send-button').evaluate(button => {
      if (document.activeElement !== button) return false;
      const r = button.getBoundingClientRect();
      return [[r.left + 2, r.top + 2], [r.right - 2, r.top + 2], [r.left + 2, r.bottom - 2], [r.right - 2, r.bottom - 2], [r.left + r.width / 2, r.top + r.height / 2]]
        .every(([x, y]) => !button.contains(document.elementFromPoint(x, y)));
    });
    assert.equal(coveredFocus, false, 'Tab never focuses a fully covered Send button');
  }
  if (!await sources.isVisible()) await page.getByRole('button', { name: 'Mở cột bên phải', exact: true }).click();
  await sources.getByRole('button', { name: 'Thu gọn danh sách nguồn', exact: true }).focus();
  await page.keyboard.press('Escape');
  await sources.waitFor({ state: 'hidden' });
  assert.equal(await input.inputValue(), 'Bản nháp khi dùng bàn phím');
  await page.setViewportSize({ width: 540, height: 720 });
  await page.getByRole('button', { name: 'Mở cột bên phải', exact: true }).click();
  await sources.getByRole('button', { name: 'Thu gọn danh sách nguồn', exact: true }).focus();
  for (let i = 0; i < 35; i++) {
    await page.keyboard.press('Tab');
    const coveredFocus = await page.locator('.history-expand').evaluate(button => {
      if (document.activeElement !== button) return false;
      const r = button.getBoundingClientRect();
      return !button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    });
    assert.equal(coveredFocus, false, 'Tab never focuses the history trigger behind a full-width source overlay');
  }
});

test('journey: logout explains session loss and supports cancel', async () => {
  await openCourse();
  const input = page.getByRole('textbox', { name: 'Nhập câu hỏi' });
  await input.fill('Bản nháp cần giữ khi hủy đăng xuất');
  await page.getByLabel('Chọn tài liệu PDF hoặc DOCX', { exact: true }).setInputFiles({ name: 'session-only.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-test') });
  await page.locator('.user-trigger').click();
  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  const confirmation = page.getByRole('dialog', { name: /Đăng xuất/ });
  assert.equal(await confirmation.isVisible(), true, 'logout explains session-only work before discarding it');
  const explanation = await confirmation.textContent();
  assert.match(explanation, /tệp|tài liệu/i);
  assert.match(explanation, /bản nháp/i);
  assert.match(explanation, /phiên|mất|không.*lưu|không.*giữ/i);
  await confirmation.getByRole('button', { name: 'Hủy', exact: true }).click();
  assert.equal(await page.locator('.user-trigger').evaluate(el => document.activeElement === el), true, 'canceling logout restores the account trigger');
  assert.equal(await input.inputValue(), 'Bản nháp cần giữ khi hủy đăng xuất');
  assert.equal(await page.locator('.source-name').filter({ hasText: 'session-only.pdf' }).count(), 1);
  await page.locator('.user-trigger').click();
  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  await confirmation.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  await page.getByRole('button', { name: /Khám phá với tài khoản demo/ }).waitFor();
});

test('frontend review: pending login locks alternate entry and mode changes', async () => {
  await journeyLogout();
  await page.clock.install();
  await page.getByRole('textbox', { name: 'Email', exact: true }).fill('pending-login@example.test');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('demo123');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  assert.equal(await page.getByRole('button', { name: /Khám phá với tài khoản demo/ }).isDisabled(), true);
  assert.equal(await page.getByRole('button', { name: 'Đăng ký', exact: true }).isDisabled(), true);
  await page.clock.fastForward(350);
  await page.locator('.user-trigger').waitFor();
  assert.equal(await page.locator('.user-name').textContent(), 'pending-login');
  await journeyLogout();
  await page.getByRole('textbox', { name: 'Email', exact: true }).fill('error@example.com');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('demo123');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await page.clock.fastForward(350);
  await page.locator('.form-error').waitFor();
  assert.equal(await page.getByRole('button', { name: /Khám phá với tài khoản demo/ }).isEnabled(), true);
  assert.equal(await page.getByRole('button', { name: 'Đăng ký', exact: true }).isEnabled(), true);
});

test('frontend review: modal padding preserves input while backdrop still dismisses', async () => {
  await page.getByRole('button', { name: 'Tạo môn học', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const name = page.getByRole('textbox', { name: 'Tên môn học', exact: true });
  await name.fill('Bản nháp giữ lại');
  const box = await dialog.boundingBox();
  await page.mouse.click(box.x + 8, box.y + 8);
  assert.equal(await dialog.count(), 1);
  assert.equal(await name.inputValue(), 'Bản nháp giữ lại');
  await page.mouse.click(box.x + box.width - 8, box.y + box.height - 8);
  assert.equal(await dialog.count(), 1);
  await page.mouse.click(box.x - 8, box.y + box.height / 2);
  assert.equal(await dialog.count(), 0);
  await page.getByRole('button', { name: 'Tạo môn học', exact: true }).click();
  await page.keyboard.press('Escape');
  assert.equal(await dialog.count(), 0);
});

test('frontend review: resetting an open workspace removes session drafts and selections', async () => {
  await openCourse();
  await page.getByRole('textbox', { name: 'Nhập câu hỏi' }).fill('Bản nháp trước khi đặt lại');
  await page.getByRole('checkbox', { name: 'Chọn tất cả nguồn sẵn sàng', exact: true }).uncheck();
  await page.getByLabel('Chọn tài liệu PDF hoặc DOCX', { exact: true }).setInputFiles({ name: 'before-reset.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-test') });
  await page.locator('.user-trigger').click();
  await page.getByRole('button', { name: 'Đặt lại dữ liệu demo', exact: true }).click();
  await page.getByRole('button', { name: 'Đặt lại demo', exact: true }).click();
  await openCourse();
  assert.equal(await page.getByRole('textbox', { name: 'Nhập câu hỏi' }).inputValue(), '');
  assert.equal(await page.getByRole('checkbox', { name: 'Chọn tất cả nguồn sẵn sàng', exact: true }).isChecked(), true);
  assert.equal(await page.locator('.source-name').count(), 2);
  assert.equal(await page.locator('.history-conversation').filter({ hasText: 'Bản nháp trước khi đặt lại' }).count(), 0);
});

test('frontend review: failed persistence warns accurately before logout', async () => {
  await page.evaluate(() => {
    Storage.prototype.setItem = function () { throw new DOMException('Test quota failure', 'QuotaExceededError'); };
  });
  await page.getByRole('button', { name: 'Tạo môn học', exact: true }).click();
  await page.getByRole('textbox', { name: 'Tên môn học', exact: true }).fill('Môn chưa lưu');
  await page.getByRole('dialog').getByRole('button', { name: 'Tạo môn học', exact: true }).click();
  await page.locator('.storage-warning').waitFor();
  assert.doesNotMatch(await page.locator('.app-footer').textContent(), /Dữ liệu demo được lưu trên thiết bị này/);
  await page.locator('.user-trigger').click();
  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const explanation = await dialog.textContent();
  assert.match(explanation, /chưa lưu|không lưu/i);
  assert.match(explanation, /mất/i);
  assert.doesNotMatch(explanation, /Môn học và lịch sử demo vẫn được lưu/);
  await dialog.getByRole('button', { name: 'Hủy', exact: true }).click();
  assert.equal(await page.getByRole('heading', { name: 'Môn chưa lưu', exact: true }).count(), 1);
  await journeyLogout();
  await page.getByRole('button', { name: /Khám phá với tài khoản demo/ }).click();
  assert.equal(await page.getByRole('heading', { name: 'Môn chưa lưu', exact: true }).count(), 0);
});

test('frontend review: long course descriptions wrap inside grid and list cards', async () => {
  await page.getByRole('button', { name: 'Tạo môn học', exact: true }).click();
  await page.getByRole('textbox', { name: 'Tên môn học', exact: true }).fill('Môn có đường dẫn');
  await page.getByRole('textbox', { name: 'Mô tả ngắn', exact: true }).fill('https://example.test/tai-lieu/' + 'a'.repeat(180));
  await page.getByRole('dialog').getByRole('button', { name: 'Tạo môn học', exact: true }).click();
  for (const list of [false, true]) {
    await page.getByRole('button', { name: list ? 'Xem dạng danh sách' : 'Xem dạng lưới', exact: true }).click();
    for (const width of [1440, 1024, 540, 320]) {
      await page.setViewportSize({ width, height: 900 });
      const overflow = await page.evaluate(() => ({ viewport: innerWidth, width: document.documentElement.scrollWidth }));
      assert.ok(overflow.width <= overflow.viewport + 1, JSON.stringify({ list, ...overflow }));
    }
  }
});

test('frontend review: long account names keep header and menu within the viewport', async () => {
  await journeyLogout();
  const longName = 'W'.repeat(60);
  await page.getByRole('button', { name: 'Đăng ký', exact: true }).click();
  await page.getByRole('textbox', { name: 'Họ và tên', exact: true }).fill(longName);
  await page.getByRole('textbox', { name: 'Email', exact: true }).fill('long-name@example.test');
  await page.getByLabel('Mật khẩu', { exact: true }).fill('demo123');
  await page.getByLabel('Xác nhận mật khẩu', { exact: true }).fill('demo123');
  await page.getByRole('button', { name: 'Tạo tài khoản demo', exact: true }).click();
  await page.locator('.form-success').waitFor();
  await page.getByLabel('Mật khẩu', { exact: true }).fill('demo123');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await page.locator('.user-trigger').waitFor();
  for (const width of [1440, 1024, 850, 801, 540, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await page.locator('.user-trigger').click();
    assert.equal(await page.locator('.user-dropdown-info strong').textContent(), longName);
    const layout = await page.evaluate(() => {
      const account = document.querySelector('.user-trigger').getBoundingClientRect();
      const menu = document.querySelector('.user-dropdown').getBoundingClientRect();
      return { width: innerWidth, content: document.documentElement.scrollWidth, accountRight: account.right, menuLeft: menu.left, menuRight: menu.right };
    });
    assert.ok(layout.content <= layout.width + 1 && layout.accountRight <= layout.width && layout.menuLeft >= 0 && layout.menuRight <= layout.width, JSON.stringify(layout));
    await page.keyboard.press('Escape');
  }
});

test('frontend review: closing account and course dialogs restores their menu triggers', async () => {
  for (const name of ['Thiết lập demo', 'Đặt lại dữ liệu demo', 'Chỉnh sửa môn học', 'Xóa môn học']) {
    const account = name === 'Thiết lập demo' || name === 'Đặt lại dữ liệu demo';
    const trigger = account ? page.locator('.user-trigger') : page.getByRole('button', { name: 'Tùy chọn Cơ sở dữ liệu', exact: true });
    await trigger.click();
    await page.getByRole('button', { name, exact: true }).focus();
    await page.keyboard.press('Enter');
    await page.getByRole('dialog').waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await trigger.evaluate(el => document.activeElement === el), true, name);
  }
});

test('remaining review: narrow sources open into keyboard controls from toolbar and welcome', async () => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openCourse();
  for (const width of [1180, 850, 800, 540]) {
    await page.setViewportSize({ width, height: 720 });
    if (await page.locator('.sources-panel').isVisible()) await page.getByRole('button', { name: 'Thu gọn cột bên phải', exact: true }).click();
    await page.getByRole('button', { name: 'Mở cột bên phải', exact: true }).focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => !!document.activeElement.closest('.sources-panel'));
    await page.keyboard.press('Tab');
    assert.equal(await page.locator('.sources-panel').isVisible(), true);
    assert.equal(await page.evaluate(() => !!document.activeElement.closest('.sources-panel')), true);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.sources-panel').isVisible(), false);
  }
  await page.getByRole('button', { name: 'Mở cột bên phải', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Chọn tất cả nguồn sẵn sàng', exact: true }).uncheck();
  await page.getByRole('button', { name: 'Thu gọn danh sách nguồn', exact: true }).click();
  await page.getByRole('button', { name: 'Chọn nguồn tài liệu', exact: true }).focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => !!document.activeElement.closest('.sources-panel'));
  await page.keyboard.press('Tab');
  assert.equal(await page.locator('.sources-panel').isVisible(), true);
});

test('remaining review: narrow citation opens into visible PDF keyboard controls', async () => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 540, height: 720 });
  await openCourse();
  await page.getByRole('textbox', { name: 'Nhập câu hỏi' }).fill('Giải thích khái niệm chính');
  await page.getByRole('button', { name: 'Gửi câu hỏi', exact: true }).click();
  await page.locator('.message-citations button').first().focus();
  await page.keyboard.press('Enter');
  await page.locator('.pdf-toolbar').waitFor();
  await page.waitForFunction(() => !!document.activeElement.closest('.viewer-panel'));
  assert.equal(await page.getByRole('button', { name: 'Đóng phần xem nguồn', exact: true }).evaluate(button => {
    const box = button.getBoundingClientRect();
    return button === document.activeElement && button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
  }), true);
  const next = page.getByRole('button', { name: 'Trang sau', exact: true });
  if (await next.isEnabled()) {
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => !!document.activeElement.closest('.viewer-panel')), true);
  }
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.viewer-panel').isVisible(), false);
});

test('remaining review: workspace description wraps long URLs without horizontal overflow', async () => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('button', { name: 'Tạo môn học', exact: true }).click();
  await page.getByRole('textbox', { name: 'Tên môn học', exact: true }).fill('Môn có URL dài');
  await page.getByRole('textbox', { name: 'Mô tả ngắn', exact: true }).fill('https://example.test/tai-lieu/' + 'a'.repeat(180));
  await page.getByRole('dialog').getByRole('button', { name: 'Tạo môn học', exact: true }).click();
  await page.locator('.course-card-content').filter({ hasText: 'Môn có URL dài' }).click();
  for (const width of [1440, 1024, 800, 768, 540, 320]) {
    await page.setViewportSize({ width, height: 900 });
    const dimensions = await page.locator('.chat-scroll').evaluate(element => ({ width: element.clientWidth, content: element.scrollWidth }));
    assert.ok(dimensions.content <= dimensions.width + 1, `${width}: ${JSON.stringify(dimensions)}`);
  }
});

test('remaining review: both separators follow arrow direction like mouse dragging', async () => {
  await openCourse();
  for (const name of ['Độ rộng cột lịch sử', 'Độ rộng cột nguồn']) {
    const handle = page.getByRole('separator', { name, exact: true });
    await handle.focus();
    let before = await handle.boundingBox();
    for (const [key, distance] of [['ArrowRight', 10], ['ArrowLeft', -10], ['Shift+ArrowRight', 40]]) {
      await page.keyboard.press(key);
      await page.waitForFunction(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))));
      const after = await handle.boundingBox();
      assert.equal(Math.round(after.x - before.x), distance, `${name}: ${key}`);
      before = after;
    }
  }
});

test('remaining review: simultaneous tabs keep both courses and sync deletion without losing local files', async () => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const other = await context.newPage();
  other.on('pageerror', error => errors.push(error.message));
  await other.emulateMedia({ reducedMotion: 'reduce' });
  await other.goto(process.env.RAG_TEST_URL || 'http://127.0.0.1:5173');
  await other.getByRole('button', { name: /Khám phá với tài khoản demo/ }).click();
  for (const [tab, name] of [[page, 'Môn tạo ở tab A'], [other, 'Môn tạo ở tab B']]) {
    await tab.getByRole('button', { name: 'Tạo môn học', exact: true }).click();
    await tab.getByRole('textbox', { name: 'Tên môn học', exact: true }).fill(name);
  }
  await Promise.all([page, other].map(tab => tab.getByRole('dialog').getByRole('button', { name: 'Tạo môn học', exact: true }).click()));
  for (const tab of [page, other]) for (const name of ['Môn tạo ở tab A', 'Môn tạo ở tab B']) await tab.getByRole('heading', { name, exact: true }).waitFor();
  await openCourse();
  await page.getByLabel('Chọn tài liệu PDF hoặc DOCX', { exact: true }).setInputFiles({ name: 'tab-a-local.pdf', mimeType: 'application/pdf', buffer: require('node:fs').readFileSync(`${__dirname}/../public/fixtures/database.pdf`) });
  await page.locator('.source-name').filter({ hasText: 'tab-a-local.pdf' }).waitFor();
  await other.getByRole('button', { name: 'Tùy chọn Môn tạo ở tab B', exact: true }).click();
  await other.getByRole('button', { name: 'Xóa môn học', exact: true }).click();
  await other.getByRole('dialog').getByRole('button', { name: 'Xóa môn học', exact: true }).click();
  await page.getByRole('button', { name: 'Về danh sách môn học', exact: true }).click();
  await page.getByRole('heading', { name: 'Môn tạo ở tab B', exact: true }).waitFor({ state: 'hidden' });
  await openCourse();
  assert.equal(await page.locator('.source-name').filter({ hasText: 'tab-a-local.pdf' }).count(), 1);
  await page.locator('.source-name').filter({ hasText: 'tab-a-local.pdf' }).click();
  await page.locator('.pdf-toolbar').waitFor();
  assert.equal(await page.locator('.viewer-error').count(), 0, 'local PDF bytes survive updates from another tab');
  for (const tab of [page, other]) {
    await tab.reload();
    await tab.getByRole('button', { name: /Khám phá với tài khoản demo/ }).click();
    await tab.getByRole('heading', { name: 'Môn tạo ở tab A', exact: true }).waitFor();
    assert.equal(await tab.getByRole('heading', { name: 'Môn tạo ở tab B', exact: true }).count(), 0);
  }
});

test('remaining review: queued answer keeps pending state until its shared write finishes', async () => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 600 });
  await openCourse();
  await page.getByRole('textbox', { name: 'Nhập câu hỏi' }).fill('Tóm tắt nội dung tài liệu');
  await page.getByRole('button', { name: 'Gửi câu hỏi', exact: true }).click();
  await page.locator('.message-user').waitFor();
  await page.evaluate(() => new Promise(resolve => {
    navigator.locks.request('rag-course-demo-v1:demo@ragcourse.local', () => new Promise(release => { window.releaseDemoWrite = release; resolve(); }));
  }));
  try {
    await new Promise(resolve => setTimeout(resolve, 1200));
    assert.equal(await page.locator('.chat-pending').isVisible(), true);
    assert.equal(await page.locator('.chat-interrupted').count(), 0);
  } finally { await page.evaluate(() => window.releaseDemoWrite()); }
  await page.locator('.message-assistant').waitFor();
  await page.waitForFunction(() => {
    const scroll = document.querySelector('.chat-scroll');
    return scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight <= 1 && !document.querySelector('.chat-pending');
  });
});
