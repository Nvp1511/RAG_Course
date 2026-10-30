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
  await page.goto('http://127.0.0.1:5173');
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
  assert.equal(await page.getByRole('heading', { name: 'Khám phá nguồn', exact: true }).count(), 1);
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
    ['Độ rộng cột nguồn', '.sources-panel', 60],
    ['Độ rộng cột bên phải', '.insights-panel', -70],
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
    await page.keyboard.press('ArrowLeft');
    assert.ok(Number(await handle.getAttribute('aria-valuenow')) < Number(await handle.getAttribute('aria-valuemax')));
  }
  const savedWidth = (await page.locator('.insights-panel').boundingBox()).width;
  await page.setViewportSize({ width: 1181, height: 900 });
  await page.waitForFunction(() => document.querySelector('.chat-panel').getBoundingClientRect().width >= 320);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.setViewportSize({ width: 1440, height: 950 });
  await page.waitForFunction(width => document.querySelector('.insights-panel').getBoundingClientRect().width === width, savedWidth);
  await page.getByRole('button', { name: 'Thu gọn khám phá nguồn', exact: true }).click();
  await page.getByRole('button', { name: 'Mở cột bên phải', exact: true }).click();
  assert.equal((await page.locator('.insights-panel').boundingBox()).width, savedWidth);
  assert.equal(await input.inputValue(), 'Bản nháp khi chỉnh cột');
  assert.ok((await page.locator('.chat-panel').boundingBox()).width >= 320);
  await page.getByRole('button', { name: 'Về danh sách môn học', exact: true }).click();
  await openCourse();
  assert.equal((await page.locator('.insights-panel').boundingBox()).width, savedWidth);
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

test('source discovery keeps contextual prompts and does not claim uploaded content was analysed', async () => {
  await openCourse();
  const discovery = page.locator('.insights-body');
  await discovery.waitFor();
  assert.equal(await discovery.locator('.insight-illustration').count(), 1);
  assert.match(await discovery.textContent(), /Hiểu rõ hơn/);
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
  assert.match(await discovery.textContent(), /chưa.*phân tích/i);
  const introduction = page.locator('.notebook-summary');
  assert.doesNotMatch(await introduction.textContent(), /Cơ sở dữ liệu quan hệ tổ chức/);
  assert.match(await introduction.textContent(), /chưa.*phân tích/i);
});

test('workspace typography and responsive panels fit supported widths', async () => {
  await openCourse();
  for (const width of [320, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    if (width > 850 && await page.getByRole('button', { name: 'Mở danh sách nguồn', exact: true }).isVisible()) {
      await page.getByRole('button', { name: 'Mở danh sách nguồn', exact: true }).click();
    }
    if (width > 1180 && await page.getByRole('button', { name: 'Mở cột bên phải', exact: true }).isVisible()) {
      await page.getByRole('button', { name: 'Mở cột bên phải', exact: true }).click();
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `no page overflow at ${width}`);
    assert.ok(await page.getByRole('textbox', { name: 'Nhập câu hỏi' }).evaluate(el => el.getBoundingClientRect().bottom <= innerHeight));
    const title = await page.locator('.chat-welcome h3').evaluate(el => getComputedStyle(el).fontFamily);
    assert.match(title, /Cambria|Times New Roman/);
    assert.equal(await page.getByRole('button', { name: 'Lịch sử', exact: true }).isVisible(), true);
    assert.equal(await page.getByRole('button', { name: 'Chat mới', exact: true }).isVisible(), true);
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
