import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { expect, test } from 'vitest';
import { runBuildDesignMatchLoop } from '../src/commands/development-tooling/factory-command/factoryRunUiDesignMatchLoop';
import { formatDesignMatchSummaryLines } from '../src/commands/development-tooling/factory-command/factoryRunUiDesignMatchStore';
import { runFactory } from '../src/commands/development-tooling/factory-command/factoryRunRunner';
import { builtinFactoryRoot } from '../src/commands/development-tooling/factory-command/factoryRunLoad';
import {
	readAndVerifyReferenceCrops,
	resolvePartReferenceCrops
} from '../src/commands/planning-collaboration/design-command/prototypeReferenceCropsSchema';
import { readDesignMatchReports } from '../packages/hub/src/lib/explorer/readDesignMatchStore';
import { withTempRepo } from './support/temporary';

const HUB_PLAN_DIR = join(process.cwd(), 'output/build-plans/prototypes/harness-hub');

function blendWithReference(reference: Buffer, diffFraction: number): Buffer {
	const img = PNG.sync.read(reference);
	const limit = Math.floor(img.height * diffFraction);
	for (let y = 0; y < limit; y++) {
		for (let x = 0; x < img.width; x++) {
			const i = (y * img.width + x) * 4;
			img.data[i] = (img.data[i] + 120) % 256;
			img.data[i + 1] = (img.data[i + 1] + 90) % 256;
		}
	}
	return PNG.sync.write(img);
}

function loadPlansDefaultCrops() {
	const manifest = readAndVerifyReferenceCrops(HUB_PLAN_DIR, { requireApproved: true });
	const crops = resolvePartReferenceCrops(manifest, 'PlansPage').filter(
		(c) => c.state === 'default'
	);
	const phone = crops.find((c) => c.viewport === 'phone');
	const desktop = crops.find((c) => c.viewport === 'desktop');
	if (!phone || !desktop) throw new Error('Missing PlansPage default crops');
	return {
		crops,
		phone,
		phoneRef: readFileSync(join(HUB_PLAN_DIR, phone.file)),
		desktopRef: readFileSync(join(HUB_PLAN_DIR, desktop.file))
	};
}

function fakeReceipt(model: string, effort: string) {
	return {
		stepId: 'code-part',
		status: 'passed' as const,
		attempts: 1,
		costUsd: 0,
		outputs: ['ui-part-code'],
		passedRung: { model, effort }
	};
}

function makeRenderer(fx: ReturnType<typeof loadPlansDefaultCrops>, drifts: number[]) {
	let round = 0;
	return async ({ referenceCrops }: { referenceCrops: typeof fx.crops }) => {
		const drift = drifts[Math.min(round++, drifts.length - 1)];
		return {
			renderedVia: 'warm-pool' as const,
			shots: referenceCrops.map((crop) => ({
				cropId: crop.id,
				state: crop.state,
				viewport: crop.viewport,
				width: crop.width,
				height: crop.height,
				bytes: blendWithReference(
					crop.viewport === 'phone' ? fx.phoneRef : fx.desktopRef,
					crop.viewport === 'phone' ? drift : drift * 0.5
				)
			}))
		};
	};
}

function plansBag(
	crops: ReturnType<typeof loadPlansDefaultCrops>['crops'],
	extra: Record<string, unknown> = {}
) {
	return {
		referenceCropsDir: HUB_PLAN_DIR,
		'prepared-targets': [
			{ part: 'PlansPage', target: 'src/PlansPage.svelte', referenceCrops: crops }
		],
		'ui-part-code': JSON.stringify({
			files: [
				{ path: 'src/PlansPage.svelte', content: '<section data-part="PlansPage">r1</section>' }
			]
		}),
		...extra
	};
}

test('iterates with the same model until target % is reached and records tracker, receipt, and Hub cache', async () => {
	await withTempRepo(async (repo) => {
		const fx = loadPlansDefaultCrops();
		const bag = plansBag(fx.crops, {
			item: 'j4c5rt',
			designMatchTarget: 90,
			designMatchMaxRounds: 5
		});
		const rerunModels: string[] = [];
		const trackerNotes: Array<{ item: string; text: string }> = [];
		const reports = await runBuildDesignMatchLoop({
			root: repo.root,
			outDir: join(repo.root, 'out-run'),
			mock: false,
			bag,
			initialReceipt: fakeReceipt('gemini-4-neon', 'high'),
			defaultModel: 'gemini-4-neon',
			defaultEffort: 'high',
			renderer: makeRenderer(fx, [0.55, 0.32, 0.04]),
			rerunCodePart: async (rung) => {
				rerunModels.push(`${rung?.model}:${rung?.effort}`);
				bag['ui-part-code'] = JSON.stringify({
					files: [
						{
							path: 'src/PlansPage.svelte',
							content: `<section data-part="PlansPage">r${rerunModels.length + 1}</section>`
						}
					]
				});
				return {
					receipt: fakeReceipt(rung?.model ?? '', rung?.effort ?? ''),
					outputs: { 'ui-part-code': bag['ui-part-code'] }
				};
			},
			trackerWriter: (item, text) => Boolean(trackerNotes.push({ item, text }))
		});
		const report = reports?.[0];
		expect(report?.model).toBe('gemini-4-neon');
		expect(report?.status).toBe('matched');
		expect(report?.rounds).toHaveLength(3);
		expect(report?.rounds[2]?.matchPercent).toBeGreaterThanOrEqual(90);
		expect(rerunModels).toEqual(['gemini-4-neon:high', 'gemini-4-neon:high']);
		expect(trackerNotes).toHaveLength(4);
		expect(readDesignMatchReports(repo.root).get('PlansPage')?.rounds).toHaveLength(3);
		expect(formatDesignMatchSummaryLines(reports ?? []).join('\n')).toContain(
			'PlansPage [gemini-4-neon] matched'
		);
	});
});

test('stops at maxRounds (default 5) when rounds keep improving and honors per-part targets', async () => {
	await withTempRepo(async (repo) => {
		const fx = loadPlansDefaultCrops();
		const bag = plansBag([fx.phone], { designMatchTargets: { PlansPage: 99 } });
		const reports = await runBuildDesignMatchLoop({
			root: repo.root,
			outDir: join(repo.root, 'out-max'),
			mock: true,
			bag,
			initialReceipt: fakeReceipt('claude-opus-5-5', 'medium'),
			defaultModel: 'claude-opus-5-5',
			renderer: makeRenderer(fx, [0.5, 0.4, 0.3, 0.2, 0.15]),
			rerunCodePart: async (rung) => ({
				receipt: fakeReceipt(rung?.model ?? '', rung?.effort ?? ''),
				outputs: { 'ui-part-code': bag['ui-part-code'] }
			})
		});
		const report = reports?.[0];
		expect(report?.maxRounds).toBe(5);
		expect(report?.targetPercent).toBe(99);
		expect(report?.status).toBe('max-rounds-reached');
		expect(report?.rounds).toHaveLength(5);
		expect(report?.model).toBe('claude-opus-5-5');
	});
});

test('integrates inside runFactory(UIBuildFactory) and writes designMatch to run-receipt.json', async () => {
	await withTempRepo(async (repo) => {
		const fx = loadPlansDefaultCrops();
		const path = 'packages/reports/src/components/projects-sessions/hub-home/PlansPage.svelte';
		const prepared = [{ part: 'PlansPage', target: path, path, referenceCrops: [fx.phone] }];
		const judgeRows = [{ part: 'PlansPage', target: path, status: 'pending-review' }];
		const receipt = await runFactory('UIBuildFactory', {
			root: builtinFactoryRoot(),
			uiProjectRoot: repo.root,
			outDir: join(repo.root, 'factory-run-out'),
			mock: true,
			model: 'muse-ember-1.1:medium',
			inputs: {
				name: 'PlansPage',
				from: 'HEAD',
				parts: ['PlansPage'],
				target: 'page',
				concurrency: 1,
				mode: 'create',
				item: 'j4c5rt',
				referenceCropsDir: HUB_PLAN_DIR,
				designMatchTarget: 90,
				designMatchMaxRounds: 3
			},
			testActions: new Set(['target:prepare']),
			outsideAdapter: async (family, action) => {
				if (family === 'target' && action === 'prepare') return { ok: true, prepared, judgeRows };
				throw new Error(`Unexpected action ${family}:${action}`);
			},
			designMatchRenderer: makeRenderer(fx, [0.25, 0.04])
		});
		expect(receipt.designMatch).toHaveLength(1);
		expect(receipt.designMatch?.[0]?.status).toBe('matched');
		expect(receipt.designMatch?.[0]?.rounds).toHaveLength(2);
		expect(JSON.parse(readFileSync(receipt.receiptPath, 'utf8')).designMatch).toHaveLength(1);
		const cacheFile = join(repo.root, '.cache/harness/design-match/PlansPage.json');
		expect(JSON.parse(readFileSync(cacheFile, 'utf8')).rounds).toHaveLength(2);
	});
});
