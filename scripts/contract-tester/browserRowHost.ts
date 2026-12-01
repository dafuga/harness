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
import { verifyLockedEvidence } from './lockedEvidence';
import type { FailureStage, LockedEvidence, RowShadowResult, ShadowVerdict } from './shadowTypes';

export interface BrowserRowHost {
	runRow(
		unitId: string,
		caseId: string,
		spec: BrowserRowSpec,
		evidence?: LockedEvidence
	): Promise<RowShadowResult>;
	close(): Promise<void>;
}

interface RowCtx {
	unitId: string;
	caseId: string;
	errors: Error[];
	initialHistory: number;
	screenshotPath?: string;
	evidence?: LockedEvidence;
}

function rowRes(
	ctx: { unitId: string; caseId: string; screenshotPath?: string },
	verdict: ShadowVerdict,
	reason: string,
	stage?: FailureStage
): RowShadowResult {
	return {
		unitId: ctx.unitId,
		caseId: ctx.caseId,
		lane: 'browser',
		verdict,
		...(stage ? { stage } : {}),
		reason,
		...(ctx.screenshotPath ? { screenshotPath: ctx.screenshotPath } : {})
	};
}

function isTimeoutError(err: unknown): boolean {
	return err instanceof Error && (err.name === 'TimeoutError' || /\btimeout\b/i.test(err.message));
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
	if (spec.path) await page.evaluate((p) => history.replaceState(null, '', p), spec.path);
	const initialHistory = await page.evaluate(() => history.length);
	await page.evaluate(
		async (p) =>
			(globalThis as unknown as { __contractMount: (x: unknown) => Promise<void> }).__contractMount(
				p
			),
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
	for (const action of spec.actions ?? []) await runBrowserAction(page, action);
	return initialHistory;
}

async function evaluateRowOutcome(
	page: Page,
	spec: BrowserRowSpec,
	ctx: RowCtx
): Promise<RowShadowResult> {
	const needsTrusted =
		!spec.renderOnly &&
		(spec.actions ?? []).some((a) => a.kind === 'click' || a.kind === 'fill' || a.kind === 'press');
	if (needsTrusted) {
		const acted = await page.evaluate(() =>
			Boolean((globalThis as Record<string, unknown>).__contractTrustedActions)
		);
		if (!acted) return rowRes(ctx, 'refused', 'No trusted user action was observed.', 'action');
	}
	const pageError = ctx.errors[0];
	if (pageError && ctx.evidence?.throws === undefined) {
		const msg = ctx.errors.map((e) => `${e.name}: ${e.message}`).join('; ');
		return rowRes(ctx, 'refused', `Page error: ${msg}`, 'mount');
	}
	const observedValues: unknown[] = [];
	for (const check of spec.checks) {
		const res = await runBrowserCheck(page, check, ctx.initialHistory);
		if (res.status === 'invalid') return rowRes(ctx, 'not-expressible', res.error, 'assertion');
		if (res.status === 'fail') return rowRes(ctx, 'refused', res.error, 'assertion');
		observedValues.push(res.observed);
	}
	const ev = verifyLockedEvidence(observedValues, pageError, ctx.evidence);
	if (!ev.ok) return rowRes(ctx, ev.verdict, ev.reason, 'assertion');
	return rowRes(
		ctx,
		'proven',
		`browser-check: verified ${spec.checks.length} structured check(s) against locked evidence in Chromium.`
	);
}

function handleCaughtError(
	ctx: { unitId: string; caseId: string; screenshotPath?: string },
	err: unknown,
	evidence?: LockedEvidence
): RowShadowResult {
	const msg = err instanceof Error ? err.message : String(err);
	if (isTimeoutError(err)) return rowRes(ctx, 'timeout', msg, 'action');
	if (evidence?.throws !== undefined) {
		const ev = verifyLockedEvidence([], err, evidence);
		return ev.ok
			? rowRes(ctx, 'proven', 'browser-check: thrown error matched locked throws.')
			: rowRes(ctx, ev.verdict, ev.reason, 'assertion');
	}
	return rowRes(ctx, 'refused', msg, 'action');
}

export function createBrowserRowHost(
	repoRoot: string,
	screenshotsDir?: string,
	timeoutMs = 4_000
): BrowserRowHost {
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
		async runRow(unitId, caseId, spec, evidence): Promise<RowShadowResult> {
			const base = { unitId, caseId };
			if (!spec.checks?.length && evidence?.throws === undefined) {
				return rowRes(base, 'not-expressible', 'No assertions.', 'assertion');
			}
			const component = resolve(normalizedRoot, spec.componentFile);
			if (!component.startsWith(normalizedRoot + sep) || !existsSync(component)) {
				return rowRes(base, 'refused', `Missing file: ${spec.componentFile}`, 'bind/setup');
			}
			const server = await ensureServer(spec.pkgDir);
			const page = await (await ensureBrowser()).newPage();
			const errors: Error[] = [];
			page.setDefaultTimeout(timeoutMs);
			page.on('pageerror', (err) => errors.push(err));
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
					screenshotPath,
					evidence
				});
			} catch (err) {
				const screenshotPath = await captureRowScreenshot(
					page,
					screenshotsDir,
					unitId,
					caseId
				).catch(() => undefined);
				return handleCaughtError({ unitId, caseId, screenshotPath }, err, evidence);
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
