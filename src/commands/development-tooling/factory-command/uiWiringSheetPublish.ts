import { join } from 'node:path';
import type { z } from 'zod';
import { runArtifacts } from './factoryRunCommit';
import type { FactoryRunConfig, FactoryRunContext } from './factoryRunRunner.types';
import { shootSheetPng } from './factoryPlanTable';
import { bindingModule } from './uiWiringBinding';
import { componentSheets } from './uiWiringCaptureComponents';
import { missingFactories, type wiring } from './uiWiringPlan';
import { digest } from './uiWiringRegistry';
import { wiringSheet } from './uiWiringSheet';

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
	html: string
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
	await shootSheetPng(cfg.root, html, 1440, sheetPng);
	return sheetPng;
}

export async function publishWiringArtifacts(
	cfg: FactoryRunConfig,
	ctx: FactoryRunContext,
	plan: z.infer<typeof wiring>,
	build = false
) {
	const files = runArtifacts(cfg.root, cfg.outDir, cfg.outDir);
	const json = JSON.stringify(plan, null, 2) + '\n';
	const { path } = files.write('ui-wiring.json', json);
	const sheets = componentSheets(plan);
	sheets.forEach((entry) => files.write(entry.path, wiringSheet(entry.sheet, cfg.mock)));
	const html = wiringSheet(plan, cfg.mock, sheets);
	const sheet = files.write('ui-wiring.html', html).path;
	const sheetPng = build ? undefined : await writePlanFiles(cfg, files, plan, html);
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
