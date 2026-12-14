import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium, type BrowserContext, type Page } from '@playwright/test';
import {
	checkApi500ErrorState,
	checkDisabledButtonsHaveReason,
	checkSampleDataBanner,
	normalizeBaseUrl,
	parseDeployDoc,
	type AcceptanceFailure,
	type DeployPageSpec,
	type VisibleButtonAudit
} from './verify-v7-acceptance.helpers';

const VIEWPORTS = [
	{ name: 'desktop', width: 1440, height: 900 },
	{ name: 'tablet', width: 768, height: 1024 },
	{ name: 'phone', width: 390, height: 844 }
] as const;

interface CliArgs {
	baseUrl: string;
	deployDoc: string;
	storageState?: string;
	cookieEnv?: string;
	localAuthMock: boolean;
	json: boolean;
}

function parseArgs(argv: string[]): CliArgs {
	let baseUrl = '';
	let deployDoc = resolve(process.cwd(), 'output/v7-trial/DEPLOY.md');
	let storageState: string | undefined;
	let cookieEnv: string | undefined;
	let localAuthMock = false;
	let json = false;
	for (let i = 0; i < argv.length; i += 1) {
		const arg = argv[i];
		if (arg === '--deploy-doc' && argv[i + 1]) deployDoc = resolve(process.cwd(), argv[++i]);
		else if (arg === '--storage-state' && argv[i + 1]) storageState = resolve(process.cwd(), argv[++i]);
		else if (arg === '--cookie-env' && argv[i + 1]) cookieEnv = argv[++i];
		else if (arg === '--local-auth-mock') localAuthMock = true;
		else if (arg === '--json') json = true;
		else if (!arg.startsWith('-') && !baseUrl) baseUrl = arg;
	}
	if (!baseUrl) {
		throw new Error(
			'Usage: bun run packages/hub/scripts/verify-v7-acceptance.ts <baseUrl> [--deploy-doc <DEPLOY.md>] [--storage-state <file>] [--cookie-env <ENV_VAR>] [--local-auth-mock] [--json]'
		);
	}
	const normalized = normalizeBaseUrl(baseUrl);
	if (localAuthMock) {
		const host = new URL(normalized).hostname;
		if (host !== '127.0.0.1' && host !== 'localhost') {
			throw new Error('--local-auth-mock is only allowed against 127.0.0.1 or localhost');
		}
	}
	return { baseUrl: normalized, deployDoc, storageState, cookieEnv, localAuthMock, json };
}

async function checkSignedOut401(baseUrl: string): Promise<AcceptanceFailure[]> {
	const failures: AcceptanceFailure[] = [];
	for (const apiPath of ['/api/projects/harness', '/api/tasks']) {
		try {
			const res = await fetch(`${baseUrl}${apiPath}`, { redirect: 'manual' });
			if (res.status !== 401) {
				failures.push({
					check: 'signed-out-401',
					route: apiPath,
					owner: 'hub-neon-builder',
					detail: `Expected HTTP 401 when signed out on ${apiPath}, got ${res.status}`
				});
			}
		} catch (error) {
			failures.push({
				check: 'signed-out-401',
				route: apiPath,
				owner: 'hub-neon-builder',
				detail: `Signed-out request failed: ${error instanceof Error ? error.message : String(error)}`
			});
		}
	}
	return failures;
}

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

async function checkViewportLayoutAndButtons(
	page: Page,
	route: string,
	vp: (typeof VIEWPORTS)[number]
): Promise<AcceptanceFailure[]> {
	const failures: AcceptanceFailure[] = [];
	await page.setViewportSize({ width: vp.width, height: vp.height });
	await page.waitForTimeout(150);
	const audit = await page.evaluate(() => {
		const vis = (el: Element) => {
			const r = el.getBoundingClientRect();
			return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && r.width > 0 && r.height > 0;
		};
		const txt = (el: Element) => ((el as HTMLElement).innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim();
		const scrollOverflow = document.documentElement.scrollWidth > window.innerWidth + 1;
		const clipped: string[] = [];
		for (const el of Array.from(document.querySelectorAll('span,p,h1,h2,h3,h4,a,button,div,li')).filter(vis)) {
			const cs = getComputedStyle(el);
			const t = txt(el);
			const isClipped = cs.overflowX === 'hidden' || cs.overflowX === 'clip';
			const isSrOnly = cs.position === 'absolute' && el.clientWidth <= 1 && el.clientHeight <= 1 && isClipped;
			if (!isSrOnly && t && isClipped && el.scrollWidth > el.clientWidth + 2) {
				clipped.push(`${t.slice(0, 32)} (${Math.round(el.scrollWidth)}>${Math.round(el.clientWidth)})`);
			}
		}
		const buttons: VisibleButtonAudit[] = Array.from(document.querySelectorAll('button'))
			.filter(vis)
			.map((el) => {
				const describedId = el.getAttribute('aria-describedby') ?? '';
				const describedText = describedId ? txt(document.getElementById(describedId) ?? el) : '';
				const reason = (el.getAttribute('title') ?? el.getAttribute('aria-label') ?? el.getAttribute('data-disabled-reason') ?? describedText).trim();
				return { text: txt(el), id: el.id, disabled: (el as HTMLButtonElement).disabled, reason };
			});
		return {
			scrollOverflow,
			scrollWidth: document.documentElement.scrollWidth,
			innerWidth: window.innerWidth,
			clipped: clipped.slice(0, 4),
			buttons
		};
	});
	const label = `${vp.name}(${vp.width}x${vp.height})`;
	if (audit.scrollOverflow) {
		failures.push({
			check: 'no-horizontal-scroll',
			route,
			viewport: label,
			owner: 'hub-neon-code',
			detail: `Horizontal scroll detected (${audit.scrollWidth}px > ${audit.innerWidth}px)`
		});
	}
	if (audit.clipped.length) {
		failures.push({
			check: 'no-cutoff-content',
			route,
			viewport: label,
			owner: 'hub-neon-code',
			detail: `Cut-off text: ${audit.clipped.join(', ')}`
		});
	}
	failures.push(...checkDisabledButtonsHaveReason(route, label, audit.buttons));
	return failures;
}

async function checkClientNavAndHistory(page: Page, baseUrl: string): Promise<AcceptanceFailure[]> {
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
		const last = visited[visited.length - 1];
		const prev = visited[visited.length - 2];
		await page.goBack();
		await page.waitForTimeout(200);
		const backPath = new URL(page.url()).pathname;
		const backSentinels = await verifySentinels(page, token);
		if (backPath !== prev || !backSentinels.sameDoc || !backSentinels.shellKept) {
			failures.push({
				check: 'history-back',
				route: prev,
				owner: 'hub-neon-builder',
				detail: `Back expected ${prev}, got ${backPath} (sameDoc=${backSentinels.sameDoc}, shell=${backSentinels.shellKept})`
			});
		}
		await page.goForward();
		await page.waitForTimeout(200);
		const fwdPath = new URL(page.url()).pathname;
		const fwdSentinels = await verifySentinels(page, token);
		if (fwdPath !== last || !fwdSentinels.sameDoc || !fwdSentinels.shellKept) {
			failures.push({
				check: 'history-forward',
				route: last,
				owner: 'hub-neon-builder',
				detail: `Forward expected ${last}, got ${fwdPath} (sameDoc=${fwdSentinels.sameDoc}, shell=${fwdSentinels.shellKept})`
			});
		}
	}
	// Phone tabbar + More drawer navigation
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
	const moreBtn = page.locator('#nav-more, nav.tabbar button:has-text("More")').first();
	if (await moreBtn.isVisible()) {
		await moreBtn.click();
		await page.waitForTimeout(150);
		const moreLinks = await page.locator('nav.more-menu a[href], [aria-label="More pages"] a[href]').count();
		if (moreLinks < 5) {
			failures.push({
				check: 'phone-more-menu',
				route: new URL(page.url()).pathname,
				viewport: 'phone(390x844)',
				owner: 'hub-neon-builder',
				detail: `Clicking More opened only ${moreLinks} links (expected 5: Projects, Scheduled, Plans, Settings, Vault)`
			});
		}
	} else {
		failures.push({
			check: 'phone-more-menu',
			route: new URL(page.url()).pathname,
			viewport: 'phone(390x844)',
			owner: 'hub-neon-builder',
			detail: 'Phone More button is not visible'
		});
	}
	return failures;
}

async function checkLiveApi500(context: BrowserContext, baseUrl: string, liveSpecs: DeployPageSpec[]): Promise<AcceptanceFailure[]> {
	const failures: AcceptanceFailure[] = [];
	const page = await context.newPage();
	try {
		await page.route('**/api/**', (route) => {
			const url = route.request().url();
			if (url.includes('/api/auth/status')) return route.fallback();
			return route.fulfill({
				status: 500,
				contentType: 'application/json',
				body: JSON.stringify({ error: 'Simulated 500' })
			});
		});
		for (const spec of liveSpecs) {
			if (spec.route.includes(':')) continue;
			await page.goto(`${baseUrl}${spec.route}`, { waitUntil: 'domcontentloaded', timeout: 15000 });
			await page.waitForTimeout(400);
			const text = await page.locator('main, [data-page-slot], body').first().innerText();
			const buttons = await page.locator('button').evaluateAll((els) =>
				els
					.filter((el) => el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }))
					.map((el) => (el.textContent ?? '').trim())
			);
			const issue = checkApi500ErrorState(spec.route, text, buttons);
			if (issue) failures.push(issue);
		}
	} finally {
		await page.close();
	}
	return failures;
}

async function runAcceptance(args: CliArgs) {
	const deploySpecs = existsSync(args.deployDoc) ? parseDeployDoc(readFileSync(args.deployDoc, 'utf8')) : [];
	const failures: AcceptanceFailure[] = [];
	failures.push(...(await checkSignedOut401(args.baseUrl)));

	const browser = await chromium.launch({ headless: true });
	try {
		const extraHTTPHeaders: Record<string, string> = {};
		if (args.cookieEnv && process.env[args.cookieEnv]) {
			extraHTTPHeaders.cookie = process.env[args.cookieEnv]!;
		}
		const context = await browser.newContext({
			...(args.storageState ? { storageState: args.storageState } : {}),
			...(Object.keys(extraHTTPHeaders).length ? { extraHTTPHeaders } : {})
		});
		if (args.localAuthMock) {
			await context.route('**/api/auth/status', (route) =>
				route.fulfill({
					status: 200,
					contentType: 'application/json',
					body: JSON.stringify({
						state: 'authenticated',
						actor: { id: 'actor-trial', name: 'Sam Example', email: 'sam@example.com' },
						googleClientId: 'trial-client-id'
					})
				})
			);
			await context.route('**/api/sync/hub-tables', (route) =>
				route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ syncedAt: Date.now(), tables: {} }) })
			);
		}
		const page = await context.newPage();
		await page.goto(`${args.baseUrl}/preview/plans`, { waitUntil: 'domcontentloaded', timeout: 15000 });
		await page.waitForTimeout(400);
		const signedIn = (await page.locator('[data-part="HubPagesShell"], nav.sidebar, nav.tabbar').count()) > 0;
		if (signedIn) {
			failures.push(...(await checkClientNavAndHistory(page, args.baseUrl)));
			for (const spec of deploySpecs) {
				if (spec.route.includes(':')) continue;
				await page.goto(`${args.baseUrl}${spec.route}`, { waitUntil: 'domcontentloaded', timeout: 15000 });
				await page.waitForTimeout(400);
				const bodyText = await page.locator('body').innerText();
				const bannerIssue = checkSampleDataBanner(spec, bodyText);
				if (bannerIssue) failures.push(bannerIssue);
				for (const vp of VIEWPORTS) {
					failures.push(...(await checkViewportLayoutAndButtons(page, spec.route, vp)));
				}
			}
			const liveSpecs = deploySpecs.filter((s) => s.dataMode === 'live');
			if (liveSpecs.length) failures.push(...(await checkLiveApi500(context, args.baseUrl, liveSpecs)));
		}
		await context.close();
		const report = {
			baseUrl: args.baseUrl,
			deployDoc: existsSync(args.deployDoc) ? args.deployDoc : null,
			signedInChecked: signedIn,
			passed: failures.length === 0,
			failureCount: failures.length,
			failures
		};
		if (args.json) console.log(JSON.stringify(report, null, 2));
		else {
			console.log(`Hub v7 acceptance (${args.baseUrl}): ${report.passed ? 'PASSED' : `FAILED (${failures.length})`} [signedIn=${signedIn}]`);
			for (const f of failures) {
				console.log(`- [${f.owner}] ${f.check} ${f.route}${f.viewport ? ` @ ${f.viewport}` : ''}: ${f.detail}`);
			}
		}
		if (!report.passed) process.exitCode = 1;
	} finally {
		await browser.close();
	}
}

if (import.meta.main) {
	runAcceptance(parseArgs(process.argv.slice(2))).catch((err) => {
		console.error(err instanceof Error ? err.message : String(err));
		process.exit(1);
	});
}
