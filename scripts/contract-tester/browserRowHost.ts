import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';
import { runBrowserAction } from './browserRowActions';
import { isTimeoutError, withDeadline } from './browserRowDeadline';
import { readCheckedPageError } from './browserRowErrors';
import {
	evaluateRowOutcome,
	handleCaughtError,
	normalizeEvidence,
	rowRes
} from './browserRowOutcome';
import {
	checkComponentFile,
	loadOwnedSources,
	type OwnedSourcesLookup
} from './browserRowOwnership';
import {
	closeServerEntry,
	initTrustedTracking,
	setupRoutes,
	startPackageServer,
	type ServerEntry
} from './browserRowServer';
import { rowServer } from './browserRowStandIns';
import type { BrowserRowSpec } from './browserRowTypes';
import type { FailureStage, LockedEvidence, RowShadowResult } from './shadowTypes';
import type {
	BrowserRowHost,
	BrowserRowHostOptions,
	HostState,
	Run,
	RowInput
} from './browserRowLane.types';
export type { BrowserRowHost, BrowserRowHostOptions } from './browserRowLane.types';

async function captureRowScreenshot(
	page: Page,
	screenshotsDir: string | undefined,
	unitId: string,
	caseId: string
): Promise<string | undefined> {
	if (!screenshotsDir) return undefined;
	mkdirSync(screenshotsDir, { recursive: true });
	const safe = `${unitId}--${caseId}`.replace(/[^a-zA-Z0-9._-]/g, '_');
	const file = join(screenshotsDir, `${safe}.png`);
	await page.screenshot({ path: file, fullPage: true, timeout: 5_000 });
	return file;
}

function mountPayload(component: string, spec: BrowserRowSpec) {
	return {
		file: '/@fs' + component,
		props: spec.props ?? {},
		callbacks: spec.callbacks ?? [],
		returns: spec.returns ?? {},
		resolves: spec.resolves ?? {},
		rejects: spec.rejects ?? {},
		pending: spec.pending ?? [],
		snippets: spec.snippets ?? {},
		bindings: spec.bindings ?? []
	};
}

/** Mount and act, each step under a real deadline; returns the history length before mount. */
async function mountAndAct(run: Run): Promise<number> {
	const { page, spec } = run;
	await page.goto(`${run.url}/__contract_case`, { timeout: run.mountMs });
	await page.waitForFunction(
		() => typeof (globalThis as Record<string, unknown>).__contractMount === 'function',
		undefined,
		{ timeout: run.mountMs }
	);
	if (spec.path) await page.evaluate((p) => history.replaceState(null, '', p), spec.path);
	const initialHistory = await page.evaluate(() => history.length);
	const mount = page.evaluate(
		(p) =>
			(globalThis as unknown as { __contractMount: (x: unknown) => Promise<void> }).__contractMount(
				p
			),
		mountPayload(run.component, spec)
	);
	await withDeadline(mount, run.mountMs, 'mount', 'Component mount');
	run.progress.stage = 'action';
	for (const action of spec.actions ?? []) {
		// Backstop for a hung page: Playwright's own waits (target, then actionability) come first.
		await withDeadline(
			runBrowserAction(page, action),
			run.stepMs * 2 + 1_000,
			'action',
			action.kind
		);
	}
	run.progress.stage = 'assertion';
	return initialHistory;
}

async function runRowIn(host: HostState, row: RowInput): Promise<RowShadowResult> {
	const { unitId, caseId, spec } = row;
	const ids = { unitId, caseId };
	const evidence = normalizeEvidence(row.evidence);
	if (!spec.checks?.length && evidence?.throws === undefined) {
		return rowRes(ids, 'not-expressible', 'No assertions.', 'assertion');
	}
	const file = checkComponentFile(host.root, unitId, spec, host.owned(unitId));
	if (!('component' in file)) return rowRes(ids, file.verdict, file.reason, 'bind/setup');
	const server = await rowServer(host, unitId, spec, file.component);
	if ('verdict' in server) return rowRes(ids, server.verdict, server.reason, 'bind/setup');
	try {
		const judged = await runOnPage(host, { ...row, evidence }, server.url, file.component);
		// An import the row's stand-in does not provide is the row's fault, whatever was observed.
		return server.faults.length
			? rowRes(ids, 'contract-defect', `Cannot use ${server.faults[0]}`, 'bind/setup')
			: judged;
	} finally {
		await server.release();
	}
}

async function runOnPage(
	host: HostState,
	row: RowInput,
	url: string,
	component: string
): Promise<RowShadowResult> {
	const { unitId, caseId, spec, evidence } = row;
	const page = await host.newPage();
	const errors: Error[] = [];
	page.setDefaultTimeout(host.timeoutMs);
	page.on('pageerror', (err) => errors.push(err));
	const run: Run = {
		...{ page, url, component, spec },
		...{ stepMs: host.timeoutMs, mountMs: host.mountMs, progress: { stage: 'mount' } }
	};
	const shoot = () => captureRowScreenshot(page, host.screenshotsDir, unitId, caseId);
	await initTrustedTracking(page);
	await setupRoutes(page, spec);
	try {
		const initialHistory = await mountAndAct(run);
		const screenshotPath = await shoot();
		const ctx = { unitId, caseId, errors, initialHistory, screenshotPath, evidence };
		return await evaluateRowOutcome(page, spec, { ...ctx, timing: host.timing });
	} catch (err) {
		const screenshotPath = await shoot().catch(() => undefined);
		// A mount failure is judged on the page-side copy, whose class was checked in the page.
		const checked = isTimeoutError(err)
			? undefined
			: await readCheckedPageError(page, evidence?.throws);
		return handleCaughtError(
			{ unitId, caseId, screenshotPath },
			checked ?? err,
			run.progress.stage,
			evidence
		);
	} finally {
		await host.closePage(page);
	}
}

async function closeServers(servers: Map<string, ServerEntry>): Promise<void> {
	for (const entry of servers.values()) await closeServerEntry(entry);
	servers.clear();
}

export function createBrowserRowHost(
	repoRoot: string,
	screenshotsDir?: string,
	timeoutMs = 4_000,
	options: BrowserRowHostOptions = {}
): BrowserRowHost {
	const root = resolve(repoRoot);
	const servers = new Map<string, ServerEntry>();
	let browser: Browser | null = null;
	const ensureBrowser = async () => (browser ??= await chromium.launch({ headless: true }));
	const host: HostState = {
		...{ root, screenshotsDir, timeoutMs },
		mountMs: options.mountTimeoutMs ?? Math.max(15_000, timeoutMs),
		timing: { waitMs: timeoutMs, settleMs: options.settleMs ?? 500 },
		owned: options.ownedSources ?? ((unitId) => loadOwnedSources(root, unitId)),
		async ensureServer(pkgDir) {
			const started = servers.get(pkgDir) ?? (await startPackageServer(root, pkgDir));
			servers.set(pkgDir, started);
			return started;
		},
		newPage: async () => (await ensureBrowser()).newPage(),
		// A page stuck in a component loop may never close; then the whole browser is replaced.
		async closePage(page) {
			await withDeadline(page.close(), 3_000, 'mount', 'page close').catch(async () => {
				const stuck = browser;
				browser = null;
				await stuck?.close().catch(() => undefined);
			});
		}
	};
	return {
		runRow: (unitId, caseId, spec, evidence) => runRowIn(host, { unitId, caseId, spec, evidence }),
		async close() {
			await browser?.close();
			browser = null;
			await closeServers(servers);
		}
	};
}
