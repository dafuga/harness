import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page } from '@playwright/test';
import {
	checkSampleDataBanner,
	normalizeBaseUrl,
	parseDeployDoc,
	type AcceptanceFailure,
	type DeployPageSpec
} from './verify-v7-acceptance.helpers';
import {
	captureExtraDetailRoutes,
	captureFeedbackWidgetStates,
	capturePhoneMoreOpen,
	crawlDiscoveredLinks,
	renderContactSheets
} from './verify-v7-acceptance.captures';
import {
	checkLiveApi500,
	checkNoNoopButtons,
	checkOverlayClearance,
	checkScheduledFilters,
	checkSignedOut401
} from './verify-v7-acceptance.checks';
import {
	checkChromeClickableOverlap,
	checkGalleryImagesFitShotBox,
	checkViewportLayoutAndButtons,
	waitForPageImages
} from './verify-v7-acceptance.layout';
import { checkClientNavAndHistory } from './verify-v7-acceptance.nav';
import {
	CHROME_OVERLAP_VIEWPORTS,
	VIEWPORTS,
	type CliArgs,
	type ShotRecord
} from './verify-v7-acceptance.types';

function parseArgs(argv: string[]): CliArgs {
	let baseUrl = '';
	let deployDoc = resolve(process.cwd(), 'output/v7-trial/DEPLOY.md');
	let picturesDir: string | undefined;
	let storageState: string | undefined;
	let cookieEnv: string | undefined;
	let localAuthMock = false;
	let json = false;
	for (let i = 0; i < argv.length; i += 1) {
		const arg = argv[i];
		if (arg === '--deploy-doc' && argv[i + 1]) deployDoc = resolve(process.cwd(), argv[++i]);
		else if (arg === '--pictures-dir' && argv[i + 1]) picturesDir = resolve(process.cwd(), argv[++i]);
		else if (arg === '--storage-state' && argv[i + 1]) storageState = resolve(process.cwd(), argv[++i]);
		else if (arg === '--cookie-env' && argv[i + 1]) cookieEnv = argv[++i];
		else if (arg === '--local-auth-mock') localAuthMock = true;
		else if (arg === '--json') json = true;
		else if (!arg.startsWith('-') && !baseUrl) baseUrl = arg;
	}
	if (!baseUrl) {
		throw new Error(
			'Usage: bun run packages/hub/scripts/verify-v7-acceptance.ts <baseUrl> [--deploy-doc <DEPLOY.md>] [--pictures-dir <dir>] [--storage-state <file>] [--cookie-env <ENV_VAR>] [--local-auth-mock] [--json]'
		);
	}
	const normalized = normalizeBaseUrl(baseUrl);
	if (localAuthMock) {
		const host = new URL(normalized).hostname;
		if (host !== '127.0.0.1' && host !== 'localhost') {
			throw new Error('--local-auth-mock is only allowed against 127.0.0.1 or localhost');
		}
	}
	return { baseUrl: normalized, deployDoc, picturesDir, storageState, cookieEnv, localAuthMock, json };
}

async function createAcceptanceContext(browser: Browser, args: CliArgs): Promise<BrowserContext> {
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
	return context;
}

function resolveConcreteRoute(spec: DeployPageSpec): string | null {
	if (spec.route.includes(':partId')) return null;
	if ((spec.route.includes(':id') || spec.route.includes(':itemId')) && spec.dataMode === 'coming-soon') return null;
	if (spec.route.includes(':itemId')) return spec.route.replace(':itemId', 'ask-1');
	return spec.route.replace(':id', 'reports-portal');
}

async function auditDeploySpec(
	page: Page,
	baseUrl: string,
	spec: DeployPageSpec,
	crawledLinks: Set<string>,
	picturesDir: string | undefined,
	shotsByWidth: Map<number, ShotRecord[]>
): Promise<AcceptanceFailure[]> {
	const concreteRoute = resolveConcreteRoute(spec);
	if (!concreteRoute) return [];
	const failures: AcceptanceFailure[] = [];
	await page.goto(`${baseUrl}${concreteRoute}`, { waitUntil: 'domcontentloaded', timeout: 15000 });
	await page.waitForTimeout(400);
	const bannerIssue = checkSampleDataBanner(spec, await page.locator('body').innerText());
	if (bannerIssue) failures.push(bannerIssue);
	for (const vp of VIEWPORTS) {
		failures.push(...(await checkViewportLayoutAndButtons(page, concreteRoute, vp)));
		failures.push(...(await checkOverlayClearance(page, concreteRoute, vp)));
		await waitForPageImages(page);
		failures.push(...(await checkGalleryImagesFitShotBox(page, concreteRoute, vp)));
		if (picturesDir) {
			const file = join(picturesDir, `${spec.page}-${vp.width}.png`);
			await page.screenshot({ path: file, animations: 'disabled' });
			shotsByWidth.get(vp.width)!.push({ label: `${spec.page} (${spec.dataMode}) ${vp.width}px`, file });
		}
	}
	for (const cvp of CHROME_OVERLAP_VIEWPORTS) {
		failures.push(...(await checkChromeClickableOverlap(page, concreteRoute, cvp)));
	}
	if (spec.dataMode !== 'coming-soon') {
		failures.push(...(await checkNoNoopButtons(page, baseUrl, concreteRoute)));
		if (concreteRoute === '/preview/scheduled') failures.push(...(await checkScheduledFilters(page, baseUrl)));
		const hrefs = await page.locator('main a[href]').evaluateAll((els) =>
			els.map((el) => el.getAttribute('href') ?? '').filter((h) => h.startsWith('/'))
		);
		for (const h of hrefs) crawledLinks.add(h.startsWith('/preview') ? h : `/preview${h}`);
	}
	return failures;
}

async function runAcceptance(args: CliArgs) {
	const deployRaw = existsSync(args.deployDoc) ? readFileSync(args.deployDoc, 'utf8') : '';
	const deploySpecs = deployRaw ? parseDeployDoc(deployRaw) : [];
	const releaseTitle = /^#\s+(Hub\s+v\d+)/m.exec(deployRaw)?.[1] ?? 'Hub v8';
	const failures: AcceptanceFailure[] = [...(await checkSignedOut401(args.baseUrl))];
	const browser = await chromium.launch({ headless: true });
	try {
		const context = await createAcceptanceContext(browser, args);
		const page = await context.newPage();
		await page.goto(`${args.baseUrl}/preview/plans`, { waitUntil: 'domcontentloaded', timeout: 15000 });
		await page.waitForTimeout(400);
		const signedIn = (await page.locator('[data-part="HubPagesShell"], nav.sidebar, nav.tabbar').count()) > 0;
		const picturesDir = args.picturesDir;
		const shotsByWidth = new Map<number, ShotRecord[]>(VIEWPORTS.map((v) => [v.width, []]));
		let contactSheets: string[] = [];
		if (picturesDir) mkdirSync(picturesDir, { recursive: true });
		if (signedIn) {
			failures.push(...(await checkClientNavAndHistory(page, args.baseUrl)));
			if (picturesDir) await capturePhoneMoreOpen(page, picturesDir, shotsByWidth);
			const crawledLinks = new Set<string>();
			for (const spec of deploySpecs) {
				failures.push(...(await auditDeploySpec(page, args.baseUrl, spec, crawledLinks, picturesDir, shotsByWidth)));
			}
			failures.push(...(await crawlDiscoveredLinks(page, args.baseUrl, crawledLinks)));
			if (picturesDir) {
				failures.push(...(await captureExtraDetailRoutes(page, args.baseUrl, deploySpecs, picturesDir, shotsByWidth)));
				await captureFeedbackWidgetStates(page, args.baseUrl, picturesDir, shotsByWidth);
			}
			const liveSpecs = deploySpecs.filter((s) => s.dataMode === 'live');
			if (liveSpecs.length) failures.push(...(await checkLiveApi500(context, args.baseUrl, liveSpecs, picturesDir, shotsByWidth)));
			if (picturesDir) contactSheets = await renderContactSheets(context, picturesDir, shotsByWidth, releaseTitle);
		}
		await context.close();
		const report = {
			baseUrl: args.baseUrl,
			deployDoc: existsSync(args.deployDoc) ? args.deployDoc : null,
			picturesDir: picturesDir ?? null,
			contactSheets,
			signedInChecked: signedIn,
			passed: failures.length === 0,
			failureCount: failures.length,
			failures
		};
		if (args.json) console.log(JSON.stringify(report, null, 2));
		else {
			console.log(`Hub v7 acceptance (${args.baseUrl}): ${report.passed ? 'PASSED' : `FAILED (${failures.length})`} [signedIn=${signedIn}]`);
			if (contactSheets.length) console.log(`Contact sheets: ${contactSheets.join(', ')}`);
			for (const f of failures) console.log(`- [${f.owner}] ${f.check} ${f.route}${f.viewport ? ` @ ${f.viewport}` : ''}: ${f.detail}`);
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
