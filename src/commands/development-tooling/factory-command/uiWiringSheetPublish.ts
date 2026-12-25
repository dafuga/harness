import type { Browser } from '@playwright/test';
import { join } from 'node:path';
import type { z } from 'zod';
import { runArtifacts } from './factoryRunCommit';
import type { FactoryRunConfig, FactoryRunContext } from './factoryRunRunner.types';
import { shootSheetPng } from './factoryPlanTable';
import { bindingModule } from './uiWiringBinding';
import type { BrowserProvider } from './uiWiringCapture';
import { componentSheets } from './uiWiringCaptureComponents';
import { missingFactories, type wiring } from './uiWiringPlan';
import { digest } from './uiWiringRegistry';
import { wiringSheet } from './uiWiringSheet';

async function shootWithBrowser(browser: Browser, html: string, path: string): Promise<void> {
	const context = await browser.newContext({
		viewport: { width: 1440, height: 844 },
		deviceScaleFactor: 1,
		javaScriptEnabled: false
	});
	try {
		await context.route('**/*', (route) => route.abort());
		const page = await context.newPage();
		await page.setContent(html, { waitUntil: 'load' });
		await page.screenshot({ path, fullPage: true, animations: 'disabled' });
	} finally {
		await context.close();
	}
}

export async function renderWiringSheetPng(
	root: string,
	plan: z.infer<typeof wiring>,
	outPath: string,
	width = 1440
): Promise<void> {
	await shootSheetPng(root, wiringSheet(plan), width, outPath);
}

async function writePlanFiles(
	cfg: FactoryRunConfig,
	files: ReturnType<typeof runArtifacts>,
	plan: z.infer<typeof wiring>,
	meta: { html: string; getBrowser?: BrowserProvider }
): Promise<string | undefined> {
	const planJson =
		JSON.stringify(
			{ name: plan.target, kind: plan.kind ?? 'page', model: plan.model, uiWiring: plan },
			null,
			2
		) + '\n';
	files.write('plan.json', planJson);
	if (!plan.views?.length) return undefined;
	const sheetPng = join(cfg.outDir, 'ui-wiring.png');
	if (meta.getBrowser) await shootWithBrowser(await meta.getBrowser(), meta.html, sheetPng);
	else await shootSheetPng(cfg.root, meta.html, 1440, sheetPng);
	return sheetPng;
}

function normalizePublishOptions(
	options: boolean | { build?: boolean; getBrowser?: BrowserProvider }
) {
	return typeof options === 'boolean'
		? { build: options, getBrowser: undefined }
		: { build: Boolean(options.build), getBrowser: options.getBrowser };
}

export async function publishWiringArtifacts(
	cfg: FactoryRunConfig,
	ctx: FactoryRunContext,
	plan: z.infer<typeof wiring>,
	options: boolean | { build?: boolean; getBrowser?: BrowserProvider } = false
) {
	const { build, getBrowser } = normalizePublishOptions(options);
	const files = runArtifacts(cfg.root, cfg.outDir, cfg.outDir);
	const json = JSON.stringify(plan, null, 2) + '\n';
	const { path } = files.write('ui-wiring.json', json);
	const sheets = componentSheets(plan);
	sheets.forEach((entry) => files.write(entry.path, wiringSheet(entry.sheet, cfg.mock)));
	const html = wiringSheet(plan, cfg.mock, sheets);
	const sheet = files.write('ui-wiring.html', html).path;
	const sheetPng = build ? undefined : await writePlanFiles(cfg, files, plan, { html, getBrowser });
	const gaps = missingFactories(plan);
	const canAdapt = build && !plan.issues.length && !gaps.length;
	const adapter = canAdapt ? files.write('ui-bindings.mjs', bindingModule(plan)).path : undefined;
	ctx.tally.uiWiring = {
		path,
		sheet,
		...(sheetPng ? { sheetPng } : {}),
		...(plan.model ? { model: plan.model } : {}),
		sha256: digest(json),
		issues: plan.issues,
		...(gaps.length ? { missingFactories: gaps } : {}),
		...(adapter ? { adapter } : {})
	};
}
