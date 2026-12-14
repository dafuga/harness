import type { Page } from '@playwright/test';
import type { AcceptanceFailure } from './verify-v7-acceptance.helpers';

async function stampNavigationSentinels(page: Page): Promise<string> {
	const token = `v7-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
	await page.evaluate((tok) => {
		(window as unknown as Record<string, unknown>).__v7NavToken = tok;
		const shell = document.querySelector('[data-part="HubPagesShell"], .shell');
		shell?.setAttribute('data-v7-shell-token', tok);
	}, token);
	return token;
}

async function verifySentinels(page: Page, token: string): Promise<{ sameDoc: boolean; shellKept: boolean }> {
	return page.evaluate((tok) => {
		const sameDoc = (window as unknown as Record<string, unknown>).__v7NavToken === tok;
		const shellKept = Boolean(document.querySelector(`[data-v7-shell-token="${tok}"]`));
		return { sameDoc, shellKept };
	}, token);
}

async function checkHistoryStep(
	page: Page,
	token: string,
	expected: string,
	check: 'history-back' | 'history-forward',
	dir: 'back' | 'forward'
): Promise<AcceptanceFailure | null> {
	if (dir === 'back') await page.goBack();
	else await page.goForward();
	await page.waitForTimeout(200);
	const gotPath = new URL(page.url()).pathname;
	const sentinels = await verifySentinels(page, token);
	if (gotPath === expected && sentinels.sameDoc && sentinels.shellKept) return null;
	const label = dir === 'back' ? 'Back' : 'Forward';
	return {
		check,
		route: expected,
		owner: 'hub-neon-builder',
		detail: `${label} expected ${expected}, got ${gotPath} (sameDoc=${sentinels.sameDoc}, shell=${sentinels.shellKept})`
	};
}

async function checkSidebarNav(page: Page, baseUrl: string): Promise<AcceptanceFailure[]> {
	const failures: AcceptanceFailure[] = [];
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto(`${baseUrl}/preview/tasks`, { waitUntil: 'domcontentloaded', timeout: 15000 });
	await page.waitForTimeout(400);
	const token = await stampNavigationSentinels(page);
	const sidebarLinks = await page.locator('nav.sidebar a[href]').evaluateAll((els) =>
		els.map((el) => ({ href: el.getAttribute('href') ?? '', text: (el.textContent ?? '').trim() }))
	);
	const visited: string[] = [];
	for (const link of sidebarLinks) {
		if (!link.href) continue;
		await page.locator(`nav.sidebar a[href="${link.href}"]`).first().click();
		await page.waitForTimeout(200);
		const state = await verifySentinels(page, token);
		const currentPath = new URL(page.url()).pathname;
		visited.push(currentPath);
		if (!currentPath.endsWith(link.href.replace(/^\/preview/, '')) && currentPath !== link.href) {
			failures.push({
				check: 'sidebar-nav',
				route: link.href,
				owner: 'hub-neon-builder',
				detail: `Sidebar link "${link.text}" (${link.href}) navigated to ${currentPath}`
			});
		}
		if (!state.sameDoc || !state.shellKept) {
			failures.push({
				check: 'no-full-reload-shell-mounted',
				route: link.href,
				owner: 'hub-neon-builder',
				detail: `Sidebar link "${link.text}" caused ${!state.sameDoc ? 'full reload' : 'shell unmount'}`
			});
		}
	}
	if (visited.length >= 2) {
		const backIssue = await checkHistoryStep(page, token, visited[visited.length - 2]!, 'history-back', 'back');
		if (backIssue) failures.push(backIssue);
		const fwdIssue = await checkHistoryStep(page, token, visited[visited.length - 1]!, 'history-forward', 'forward');
		if (fwdIssue) failures.push(fwdIssue);
	}
	return failures;
}

async function checkPhoneMoreMenu(page: Page): Promise<AcceptanceFailure[]> {
	const failures: AcceptanceFailure[] = [];
	const route = new URL(page.url()).pathname;
	const moreBtn = page.locator('#nav-more, nav.tabbar button:has-text("More")').first();
	if (!(await moreBtn.isVisible())) {
		return [
			{
				check: 'phone-more-menu',
				route,
				viewport: 'phone(390x844)',
				owner: 'hub-neon-builder',
				detail: 'Phone More button is not visible'
			}
		];
	}
	await moreBtn.click();
	await page.waitForTimeout(150);
	const visibleMenus = await page
		.locator('nav.more-menu, [aria-label="More pages"], [data-v7-more-menu], [data-v7-account-menu]')
		.evaluateAll((els) =>
			els.filter((el) => {
				const r = el.getBoundingClientRect();
				return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && r.width > 0 && r.height > 0;
			}).length
		);
	if (visibleMenus > 1) {
		failures.push({
			check: 'only-one-menu-open',
			route,
			viewport: 'phone(390x844)',
			owner: 'hub-neon-builder',
			detail: `Clicking More opened ${visibleMenus} menus simultaneously (expected at most 1)`
		});
	}
	const moreLinks = await page.locator('nav.more-menu a[href], [aria-label="More pages"] a[href]').count();
	if (moreLinks < 5) {
		failures.push({
			check: 'phone-more-menu',
			route,
			viewport: 'phone(390x844)',
			owner: 'hub-neon-builder',
			detail: `Clicking More opened only ${moreLinks} links (expected 5: Projects, Scheduled, Plans, Settings, Vault)`
		});
	}
	return failures;
}

async function checkPhoneTabbarNav(page: Page): Promise<AcceptanceFailure[]> {
	const failures: AcceptanceFailure[] = [];
	await page.setViewportSize({ width: 390, height: 844 });
	await page.waitForTimeout(150);
	const phoneToken = await stampNavigationSentinels(page);
	const tabLinks = await page.locator('nav.tabbar a[href]').evaluateAll((els) =>
		els.map((el) => ({ href: el.getAttribute('href') ?? '', text: (el.textContent ?? '').trim() }))
	);
	if (tabLinks.length < 4) {
		failures.push({
			check: 'phone-tabbar',
			route: new URL(page.url()).pathname,
			viewport: 'phone(390x844)',
			owner: 'hub-neon-builder',
			detail: `Expected >= 4 phone tab links (Home, Tasks, Reminders, Agents), found ${tabLinks.length}`
		});
	}
	for (const link of tabLinks) {
		await page.locator(`nav.tabbar a[href="${link.href}"]`).first().click();
		await page.waitForTimeout(150);
		const state = await verifySentinels(page, phoneToken);
		if (!state.sameDoc || !state.shellKept) {
			failures.push({
				check: 'phone-tabbar-nav',
				route: link.href,
				viewport: 'phone(390x844)',
				owner: 'hub-neon-builder',
				detail: `Phone tab "${link.text}" caused reload or shell unmount`
			});
		}
	}
	failures.push(...(await checkPhoneMoreMenu(page)));
	return failures;
}

export async function checkClientNavAndHistory(page: Page, baseUrl: string): Promise<AcceptanceFailure[]> {
	const sidebarFailures = await checkSidebarNav(page, baseUrl);
	const phoneFailures = await checkPhoneTabbarNav(page);
	return [...sidebarFailures, ...phoneFailures];
}
