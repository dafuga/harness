import type { Page } from '@playwright/test';
import type { AcceptanceFailure } from './verify-v7-acceptance.helpers';

export async function checkNoNoopButtons(page: Page, baseUrl: string, route: string): Promise<AcceptanceFailure[]> {
	const failures: AcceptanceFailure[] = [];
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto(`${baseUrl}${route}`, { waitUntil: 'domcontentloaded', timeout: 15000 });
	await page.waitForTimeout(350);
	const targets = await page.locator('[data-v7-page] button').evaluateAll((els) =>
		els
			.map((el, idx) => {
				const btn = el as HTMLButtonElement;
				const r = btn.getBoundingClientRect();
				const visible = btn.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && r.width > 0 && r.height > 0;
				const disabled = btn.disabled || btn.getAttribute('aria-disabled') === 'true';
				const pressedFilter =
					btn.getAttribute('aria-pressed') === 'true' &&
					Boolean(btn.parentElement?.querySelector('button[aria-pressed="false"]'));
				return { idx, visible, disabled, pressedFilter, label: (btn.textContent ?? '').trim() };
			})
			.filter((b) => b.visible && !b.disabled && !b.pressedFilter)
	);
	const countVisibleDialogs = () =>
		page.locator('[role="dialog"], [data-part="ChiefOfStaffWidget"]').evaluateAll((els) =>
			els.filter((el) => {
				const r = el.getBoundingClientRect();
				return r.width > 10 && r.height > 10;
			}).length
		);
	for (const target of targets) {
		const btn = page.locator('[data-v7-page] button').nth(target.idx);
		if (!(await btn.isVisible().catch(() => false))) continue;
		const beforeUrl = page.url();
		const beforeMain = await page.locator('main').first().innerText().catch(() => '');
		const beforeHtml = await page.locator('[data-v7-page]').first().innerHTML().catch(() => '');
		const beforeDialogs = await countVisibleDialogs();
		const beforeToast = await page.locator('[data-v7-shell-toast="true"]').innerText().catch(() => '');
		let reqCount = 0;
		const onReq = () => {
			reqCount += 1;
		};
		page.on('request', onReq);
		try {
			await btn.click({ timeout: 3000 });
			await page.waitForTimeout(250);
		} finally {
			page.off('request', onReq);
		}
		const afterUrl = page.url();
		const afterMain = await page.locator('main').first().innerText().catch(() => '');
		const afterHtml = await page.locator('[data-v7-page]').first().innerHTML().catch(() => '');
		const afterDialogs = await countVisibleDialogs();
		const afterToast = await page.locator('[data-v7-shell-toast="true"]').innerText().catch(() => '');
		if (
			afterUrl === beforeUrl &&
			reqCount === 0 &&
			afterMain === beforeMain &&
			afterHtml === beforeHtml &&
			afterDialogs === beforeDialogs &&
			afterToast === beforeToast
		) {
			failures.push({
				check: 'no-noop-button',
				route,
				viewport: 'desktop(1440x900)',
				owner: 'hub-neon-builder',
				detail: `Enabled button "${target.label || `#${target.idx}`}" had no effect on click (no navigation, request, or visible change)`
			});
		}
		if (afterDialogs > beforeDialogs) {
			const closeBtn = page.locator('[data-part="ChiefOfStaffWidget"] button[aria-label*="Close"], [data-part="ChiefOfStaffWidget"] button.cos-close-btn, [role="dialog"] button[aria-label*="Close"], [role="dialog"] button.cos-close-btn').first();
			if ((await closeBtn.count()) > 0 && (await closeBtn.isVisible().catch(() => false))) {
				await closeBtn.click({ timeout: 1500 }).catch(() => {});
			} else {
				await page.keyboard.press('Escape').catch(() => {});
			}
			await page.waitForTimeout(150);
		}
		if (afterUrl !== beforeUrl) {
			await page.goto(`${baseUrl}${route}`, { waitUntil: 'domcontentloaded', timeout: 15000 });
			await page.waitForTimeout(300);
		}
	}
	return failures;
}

export async function checkScheduledFilters(page: Page, baseUrl: string): Promise<AcceptanceFailure[]> {
	const failures: AcceptanceFailure[] = [];
	await page.goto(`${baseUrl}/preview/scheduled`, { waitUntil: 'domcontentloaded', timeout: 15000 });
	await page.waitForTimeout(300);
	const totalInitial = await page.locator('[data-v7-page] [data-part="ScheduledCard"]').count();
	if (totalInitial !== 4) return failures;
	const filterBtns = [
		{ id: '#pg-tracker', name: 'Tracker', expected: 2 },
		{ id: '#pg-claude', name: 'Claude', expected: 2 },
		{ id: '#pg-all', name: 'All', expected: 4 }
	];
	for (const f of filterBtns) {
		const btn = page.locator(f.id).first();
		if (await btn.isDisabled().catch(() => true)) {
			failures.push({
				check: 'scheduled-filter-enabled',
				route: '/preview/scheduled',
				owner: 'hub-neon-builder',
				detail: `Scheduled filter button "${f.name}" (${f.id}) is disabled but should filter locally`
			});
			continue;
		}
		await btn.click();
		await page.waitForTimeout(150);
		const count = await page.locator('[data-v7-page] [data-part="ScheduledCard"]').count();
		const pressed = await btn.getAttribute('aria-pressed');
		if (count !== f.expected || pressed !== 'true') {
			failures.push({
				check: 'scheduled-filter-behavior',
				route: '/preview/scheduled',
				owner: 'hub-neon-builder',
				detail: `Scheduled filter "${f.name}" expected ${f.expected} cards + aria-pressed=true, got count=${count} aria-pressed=${pressed}`
			});
		}
	}
	return failures;
}
