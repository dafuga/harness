// Verify ?data=live mode against a local stub (no real DB):
// 1. Only planned GET read operations, 0 writes without a click
// 2. Empty stub -> readable state, never sample data or Sample data pill
// 3. Error (500) stub -> readable state, 0 uncaught pageerrors, never sample data
// 4. Slow (600ms) stub -> renders cleanly without uncaught errors
import { chromium, type Page, type Route } from '@playwright/test';

export type LiveModePageCheck = {
	route: string;
	allowedReads: readonly string[];
};

export const LIVE_MODE_PAGES: readonly LiveModePageCheck[] = [
	{ route: '/preview/home', allowedReads: ['/api/auth/status', '/api/status/overview', '/api/status/quota', '/api/remote/hosts', '/api/tasks', '/api/needs-you', '/api/agents'] },
	{ route: '/preview/tasks', allowedReads: ['/api/auth/status', '/api/tasks'] },
	{ route: '/preview/needs-you', allowedReads: ['/api/auth/status', '/api/needs-you'] },
	{ route: '/preview/agents', allowedReads: ['/api/auth/status', '/api/agents'] },
	{ route: '/preview/scheduled', allowedReads: ['/api/auth/status', '/api/scheduled'] },
	{ route: '/preview/plans', allowedReads: ['/api/auth/status', '/api/plans'] },
	{ route: '/preview/projects', allowedReads: ['/api/auth/status', '/api/projects'] },
	{ route: '/preview/reminders', allowedReads: ['/api/auth/status', '/api/reminders'] },
	{ route: '/preview/settings', allowedReads: ['/api/auth/status', '/api/status/quota', '/api/remote/hosts', '/api/projects'] },
	{ route: '/preview/vault', allowedReads: ['/api/auth/status', '/api/vault/requests'] }
];

const SAMPLE_LEAK_STRINGS = [
	'Review launch checklist',
	'Approve the release plan',
	'Approve vault access for release build'
];

const STUB_SESSION = { configured: true, signedIn: true, actor: { id: 'live-test', name: 'Live Tester', email: 'live@example.com' } };
const EMPTY_PAYLOAD = {
	ok: true,
	items: [],
	tasks: [],
	asks: [],
	agents: [],
	runs: [],
	plans: [],
	projects: [],
	reminders: [],
	requests: [],
	computers: [],
	devices: [],
	usage: [],
	providers: []
};

export type LiveModeScenario = 'empty' | 'error' | 'slow';

export type LiveModeGateResult = {
	ok: boolean;
	checkedRoutes: number;
	scenarios: readonly LiveModeScenario[];
	failures: string[];
};

async function stubApiRoute(route: Route, scenario: LiveModeScenario, seenReads: string[], seenWrites: string[]): Promise<void> {
	const req = route.request();
	const url = new URL(req.url());
	const path = url.pathname;
	if (!['GET', 'HEAD'].includes(req.method())) {
		seenWrites.push(`${req.method()} ${path}`);
		return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: 'Writes blocked in read gate' }) });
	}
	seenReads.push(path);
	if (path === '/api/auth/status') {
		return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(STUB_SESSION) });
	}
	if (scenario === 'slow') await new Promise((r) => setTimeout(r, 600));
	if (scenario === 'error') {
		return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Stub upstream error' }) });
	}
	return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(EMPTY_PAYLOAD) });
}

async function runScenarioOnPage(page: Page, baseUrl: string, spec: LiveModePageCheck, scenario: LiveModeScenario): Promise<string[]> {
	const failures: string[] = [];
	const seenReads: string[] = [];
	const seenWrites: string[] = [];
	const pageErrors: string[] = [];
	const onErr = (err: Error) => pageErrors.push(err.message || String(err));
	page.on('pageerror', onErr);
	await page.route('**/api/**', (r) => stubApiRoute(r, scenario, seenReads, seenWrites));
	try {
		await page.goto(`${baseUrl}${spec.route}?data=live`, { waitUntil: 'domcontentloaded', timeout: 15000 });
		await page.waitForTimeout(scenario === 'slow' ? 900 : 350);
		if (seenWrites.length > 0) {
			failures.push(`[${scenario}] ${spec.route}: unexpected write(s) without click: ${seenWrites.join(', ')}`);
		}
		const unexpectedReads = [...new Set(seenReads)].filter(
			(p) => !spec.allowedReads.some((a) => p === a || p.startsWith(`${a}/`))
		);
		if (unexpectedReads.length > 0) {
			failures.push(`[${scenario}] ${spec.route}: unplanned read(s): ${unexpectedReads.join(', ')}`);
		}
		if (pageErrors.length > 0) {
			failures.push(`[${scenario}] ${spec.route}: uncaught pageerror: ${pageErrors[0]}`);
		}
		const bodyText = await page.locator('body').innerText();
		if (bodyText.trim().length < 8) {
			failures.push(`[${scenario}] ${spec.route}: blank page body`);
		}
		if (await page.locator('[data-sample-banner="true"]').count()) {
			failures.push(`[${scenario}] ${spec.route}: Sample data pill shown in live mode`);
		}
		for (const leak of SAMPLE_LEAK_STRINGS) {
			if (bodyText.includes(leak)) {
				failures.push(`[${scenario}] ${spec.route}: leaked sample string "${leak}" in live mode`);
			}
		}
	} finally {
		page.off('pageerror', onErr);
		await page.unroute('**/api/**');
	}
	return failures;
}

export async function verifyLiveModeGate(
	baseUrl: string,
	pages: readonly LiveModePageCheck[] = LIVE_MODE_PAGES
): Promise<LiveModeGateResult> {
	const scenarios: readonly LiveModeScenario[] = ['empty', 'error', 'slow'];
	const failures: string[] = [];
	const browser = await chromium.launch({ headless: true });
	try {
		const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
		const page = await ctx.newPage();
		for (const spec of pages) {
			for (const scenario of scenarios) {
				failures.push(...(await runScenarioOnPage(page, baseUrl, spec, scenario)));
			}
		}
		await ctx.close();
	} finally {
		await browser.close();
	}
	return { ok: failures.length === 0, checkedRoutes: pages.length, scenarios, failures };
}

if (import.meta.main) {
	const baseUrl = process.argv[2];
	if (!baseUrl) {
		console.error('Usage: bun packages/hub/scripts/verify-live-mode-gate.ts <baseUrl>');
		process.exit(2);
	}
	const result = await verifyLiveModeGate(baseUrl);
	console.log(JSON.stringify(result, null, 2));
	if (!result.ok) process.exit(1);
}
