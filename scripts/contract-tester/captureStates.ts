import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';
import { runBrowserAction } from './browserRowEval';
import { setupRoutes, startPackageServer, type ServerEntry } from './browserRowServer';
import type { BrowserRowSpec } from './browserRowTypes';
import {
	detectModuleThemes,
	extractStatesFromSpec,
	loadContractTargets,
	loadUnitDoc,
	resolveComponentTarget,
	type ContractStateEntry,
	type SkippedStateEntry,
	type ThemeMode
} from './captureStateSpecs';

export type { ContractStateEntry, SkippedStateEntry, ThemeMode };

export interface CapturedStateShot {
	state: string;
	theme: ThemeMode;
	path: string;
	bytes: number;
}

export interface ModuleCaptureSummary {
	unitId: string;
	componentFile: string;
	themes: ThemeMode[];
	listedStates: string[];
	captured: CapturedStateShot[];
	skipped: SkippedStateEntry[];
	failed: Array<{ state: string; theme: ThemeMode; reason: string }>;
}

interface ShotRequest {
	url: string;
	componentAbs: string;
	entry: ContractStateEntry;
	theme: ThemeMode;
	outFile: string;
}

async function captureOneShot(page: Page, req: ShotRequest): Promise<CapturedStateShot> {
	const specLike: BrowserRowSpec = {
		pkgDir: '',
		componentFile: '',
		routes: req.entry.routes,
		checks: []
	};
	await setupRoutes(page, specLike);
	await page.emulateMedia({ colorScheme: req.theme });
	await page.goto(`${req.url}/__contract_case`);
	await page.waitForFunction(
		() => typeof (globalThis as Record<string, unknown>).__contractMount === 'function'
	);
	await page.evaluate((t) => {
		document.documentElement.dataset.theme = t;
		document.documentElement.classList.toggle('dark', t === 'dark');
		document.documentElement.style.colorScheme = t;
	}, req.theme);
	if (req.entry.path) await page.evaluate((p) => history.replaceState(null, '', p), req.entry.path);
	await page.evaluate(
		async (payload) => {
			await (
				globalThis as unknown as { __contractMount: (p: unknown) => Promise<void> }
			).__contractMount(payload);
		},
		{
			file: '/@fs' + req.componentAbs,
			props: req.entry.props,
			callbacks: req.entry.callbacks ?? [],
			returns: req.entry.returns ?? {},
			resolves: {},
			rejects: {},
			snippets: req.entry.snippets ?? {},
			bindings: req.entry.bindings ?? []
		}
	);
	for (const action of req.entry.actions ?? []) await runBrowserAction(page, action);
	await page.screenshot({ path: req.outFile, fullPage: true });
	return {
		state: req.entry.id,
		theme: req.theme,
		path: req.outFile,
		bytes: statSync(req.outFile).size
	};
}

async function captureSingleModule(
	ctx: { root: string; outDir: string; browser: Browser; server: ServerEntry },
	target: {
		unitId: string;
		componentFile: string;
		states: ContractStateEntry[];
		skipped: SkippedStateEntry[];
		themes: ThemeMode[];
	}
): Promise<ModuleCaptureSummary> {
	const { unitId, componentFile, states, skipped, themes } = target;
	const moduleDir = join(ctx.outDir, unitId.replace(/[^a-zA-Z0-9._-]/g, '_'));
	mkdirSync(moduleDir, { recursive: true });
	const captured: CapturedStateShot[] = [];
	const failed: ModuleCaptureSummary['failed'] = [];
	const componentAbs = resolve(ctx.root, componentFile);
	for (const entry of states) {
		for (const theme of entry.themes ?? themes) {
			const safe = entry.id.replace(/[^a-zA-Z0-9._-]/g, '_');
			const outFile = join(moduleDir, `${safe}--${theme}.png`);
			const page = await ctx.browser.newPage({ viewport: { width: 1280, height: 720 } });
			page.setDefaultTimeout(4_000);
			try {
				captured.push(
					await captureOneShot(page, { url: ctx.server.url, componentAbs, entry, theme, outFile })
				);
			} catch (err) {
				failed.push({
					state: entry.id,
					theme,
					reason: err instanceof Error ? err.message : String(err)
				});
			} finally {
				await page.close();
			}
		}
	}
	return {
		unitId,
		componentFile,
		themes,
		listedStates: [...states.map((s) => s.id), ...skipped.map((s) => s.state)],
		captured,
		skipped,
		failed
	};
}

/** 1 when any state failed or was skipped (unless skipped states are explicitly allowed). */
export function captureExitCode(
	summaries: ModuleCaptureSummary[],
	options?: { allowSkipped?: boolean }
): number {
	const failed = summaries.some((s) => s.failed.length > 0);
	const skipped = !options?.allowSkipped && summaries.some((s) => s.skipped.length > 0);
	return failed || skipped ? 1 : 0;
}

export async function captureContractStates(
	repoRoot: string,
	inputPath: string,
	outDir: string,
	options?: { unitIds?: Set<string>; themes?: ThemeMode[] }
): Promise<ModuleCaptureSummary[]> {
	const normalizedRoot = resolve(repoRoot);
	const targets = loadContractTargets(normalizedRoot, inputPath, options?.unitIds);
	const servers = new Map<string, ServerEntry>();
	let browser: Browser | null = null;
	const summaries: ModuleCaptureSummary[] = [];
	try {
		for (const { unitId, spec } of targets) {
			const unit = loadUnitDoc(normalizedRoot, unitId);
			const resolved = unit ? resolveComponentTarget(unit) : null;
			if (!unit || !resolved) {
				summaries.push({
					unitId,
					componentFile: '',
					themes: [],
					listedStates: [],
					captured: [],
					skipped: [
						{
							state: '*',
							reason: !unit
								? `Unit manifest not found for ${unitId}.`
								: `No Svelte component target resolved for ${unitId}.`
						}
					],
					failed: []
				});
				continue;
			}
			const { states, skipped } = extractStatesFromSpec(spec, unit);
			const themes = detectModuleThemes(
				normalizedRoot,
				resolved.pkgDir,
				resolved.componentFile,
				options?.themes ?? unit.contract?.themes
			);
			let server = servers.get(resolved.pkgDir);
			if (!server) {
				server = await startPackageServer(normalizedRoot, resolved.pkgDir);
				servers.set(resolved.pkgDir, server);
			}
			browser ??= await chromium.launch();
			summaries.push(
				await captureSingleModule(
					{ root: normalizedRoot, outDir, browser, server },
					{ unitId, componentFile: resolved.componentFile, states, skipped, themes }
				)
			);
		}
		mkdirSync(outDir, { recursive: true });
		writeFileSync(join(outDir, 'manifest.json'), JSON.stringify(summaries, null, 2), 'utf8');
	} finally {
		if (browser) await browser.close();
		for (const entry of servers.values()) {
			entry.http.closeAllConnections();
			if (entry.http.listening) await new Promise<void>((done) => entry.http.close(() => done()));
			await entry.vite.close();
		}
	}
	return summaries;
}
