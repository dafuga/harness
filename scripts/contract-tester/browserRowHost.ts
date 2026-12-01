import { existsSync, mkdirSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';
import { runBrowserAction, runBrowserCheck } from './browserRowEval';
import {
	initTrustedTracking,
	setupRoutes,
	startPackageServer,
	type ServerEntry
} from './browserRowServer';
import type { BrowserRowSpec } from './browserRowTypes';
import type { RowShadowResult } from './shadowTypes';

export interface BrowserRowHost {
	runRow(unitId: string, caseId: string, spec: BrowserRowSpec): Promise<RowShadowResult>;
	close(): Promise<void>;
}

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
	await page.screenshot({ path: file, fullPage: true });
	return file;
}

async function mountAndAct(
	page: Page,
	url: string,
	component: string,
	spec: BrowserRowSpec
): Promise<number> {
	await page.goto(`${url}/__contract_case`);
	await page.waitForFunction(
		() => typeof (globalThis as Record<string, unknown>).__contractMount === 'function'
	);
	if (spec.path) {
		await page.evaluate((p) => history.replaceState(null, '', p), spec.path);
	}
	const initialHistory = await page.evaluate(() => history.length);
	await page.evaluate(
		async (payload) => {
			await (
				globalThis as unknown as { __contractMount: (p: unknown) => Promise<void> }
			).__contractMount(payload);
		},
		{
			file: '/@fs' + component,
			props: spec.props ?? {},
			callbacks: spec.callbacks ?? [],
			returns: spec.returns ?? {},
			resolves: spec.resolves ?? {},
			rejects: spec.rejects ?? {},
			snippets: spec.snippets ?? {},
			bindings: spec.bindings ?? []
		}
	);
	for (const action of spec.actions ?? []) {
		await runBrowserAction(page, action);
	}
	return initialHistory;
}

async function evaluateRowOutcome(
	page: Page,
	spec: BrowserRowSpec,
	ctx: {
		unitId: string;
		caseId: string;
		errors: string[];
		initialHistory: number;
		screenshotPath?: string;
	}
): Promise<RowShadowResult> {
	const { unitId, caseId, errors, initialHistory, screenshotPath } = ctx;
	const needsTrusted =
		!spec.renderOnly &&
		(spec.actions ?? []).some((a) => a.kind === 'click' || a.kind === 'fill' || a.kind === 'press');
	if (needsTrusted) {
		const acted = await page.evaluate(() =>
			Boolean((globalThis as Record<string, unknown>).__contractTrustedActions)
		);
		if (!acted) {
			return {
				unitId,
				caseId,
				lane: 'browser',
				verdict: 'refused',
				stage: 'action',
				reason: 'No trusted user action was observed.',
				screenshotPath
			};
		}
	}
	if (errors.length) {
		return {
			unitId,
			caseId,
			lane: 'browser',
			verdict: 'refused',
			stage: 'mount',
			reason: `Page error: ${errors.join('; ')}`,
			screenshotPath
		};
	}
	for (const check of spec.checks) {
		const err = await runBrowserCheck(page, check, initialHistory);
		if (err) {
			return {
				unitId,
				caseId,
				lane: 'browser',
				verdict: 'refused',
				stage: 'assertion',
				reason: err,
				screenshotPath
			};
		}
	}
	return {
		unitId,
		caseId,
		lane: 'browser',
		verdict: 'proven',
		reason: `browser-row: verified ${spec.checks.length} structured check(s) in Chromium.`,
		screenshotPath
	};
}

export function createBrowserRowHost(repoRoot: string, screenshotsDir?: string): BrowserRowHost {
	const normalizedRoot = resolve(repoRoot);
	const servers = new Map<string, ServerEntry>();
	let browser: Browser | null = null;

	const ensureBrowser = async () => (browser ??= await chromium.launch());
	const ensureServer = async (pkgDir: string) => {
		const existing = servers.get(pkgDir);
		if (existing) return existing;
		const started = await startPackageServer(normalizedRoot, pkgDir);
		servers.set(pkgDir, started);
		return started;
	};

	return {
		async runRow(unitId, caseId, spec): Promise<RowShadowResult> {
			const component = resolve(normalizedRoot, spec.componentFile);
			if (!component.startsWith(normalizedRoot + sep) || !existsSync(component)) {
				return {
					unitId,
					caseId,
					lane: 'browser',
					verdict: 'refused',
					stage: 'bind/setup',
					reason: `Missing component file: ${spec.componentFile}`
				};
			}
			const server = await ensureServer(spec.pkgDir);
			const page = await (await ensureBrowser()).newPage();
			const errors: string[] = [];
			page.setDefaultTimeout(4_000);
			page.on('pageerror', (err) => errors.push(err.message));
			await initTrustedTracking(page);
			await setupRoutes(page, spec);
			try {
				const initialHistory = await mountAndAct(page, server.url, component, spec);
				const screenshotPath = await captureRowScreenshot(page, screenshotsDir, unitId, caseId);
				return await evaluateRowOutcome(page, spec, {
					unitId,
					caseId,
					errors,
					initialHistory,
					screenshotPath
				});
			} catch (err) {
				const screenshotPath = await captureRowScreenshot(
					page,
					screenshotsDir,
					unitId,
					caseId
				).catch(() => undefined);
				return {
					unitId,
					caseId,
					lane: 'browser',
					verdict: 'refused',
					stage: 'action',
					reason: err instanceof Error ? err.message : String(err),
					screenshotPath
				};
			} finally {
				await page.close();
			}
		},
		async close() {
			if (browser) await browser.close();
			browser = null;
			for (const entry of servers.values()) {
				entry.http.closeAllConnections();
				if (entry.http.listening) await new Promise<void>((done) => entry.http.close(() => done()));
				await entry.vite.close();
			}
			servers.clear();
		}
	};
}
