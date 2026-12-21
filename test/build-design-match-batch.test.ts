import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { expect, test } from 'vitest';
import { runBuildDesignMatchLoop } from '../src/commands/development-tooling/factory-command/factoryRunUiDesignMatchLoop';
import {
	readAndVerifyReferenceCrops,
	resolvePartReferenceCrops
} from '../src/commands/planning-collaboration/design-command/prototypeReferenceCropsSchema';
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

function loadBatchCrops() {
	const manifest = readAndVerifyReferenceCrops(HUB_PLAN_DIR, { requireApproved: true });
	const pageCrop = resolvePartReferenceCrops(manifest, 'PlansPage').find(
		(c) => c.state === 'default' && c.viewport === 'phone'
	)!;
	const cardCrop = resolvePartReferenceCrops(manifest, 'PlanCard').find(
		(c) => c.viewport === 'phone'
	)!;
	const statusCrop = resolvePartReferenceCrops(manifest, 'StatusLabel').find(
		(c) => c.viewport === 'phone'
	)!;
	const refs = new Map<string, Buffer>([
		[pageCrop.id, readFileSync(join(HUB_PLAN_DIR, pageCrop.file))],
		[cardCrop.id, readFileSync(join(HUB_PLAN_DIR, cardCrop.file))],
		[statusCrop.id, readFileSync(join(HUB_PLAN_DIR, statusCrop.file))]
	]);
	return { pageCrop, cardCrop, statusCrop, refs };
}

function driftFor(part: string, round: number): number {
	if (part === 'PlansPage') return 0.02;
	return round === 1 ? 0.45 : 0.02;
}

test('stops early on plateau without burning remaining rounds', async () => {
	await withTempRepo(async (repo) => {
		const { pageCrop, refs } = loadBatchCrops();
		const bag: Record<string, unknown> = {
			referenceCropsDir: HUB_PLAN_DIR,
			designMatchTargets: { PlansPage: 99 },
			'prepared-targets': [
				{ part: 'PlansPage', target: 'src/PlansPage.svelte', referenceCrops: [pageCrop] }
			],
			'ui-part-code': JSON.stringify({
				files: [{ path: 'src/PlansPage.svelte', content: '<div/>' }]
			})
		};
		let reruns = 0;
		const reports = await runBuildDesignMatchLoop({
			root: repo.root,
			outDir: join(repo.root, 'out-flat'),
			mock: true,
			bag,
			initialReceipt: fakeReceipt('muse-ember-1.1', 'medium'),
			defaultModel: 'muse-ember-1.1',
			renderer: async ({ referenceCrops }) => ({
				renderedVia: 'warm-pool',
				shots: referenceCrops.map((crop) => ({
					cropId: crop.id,
					state: crop.state,
					viewport: crop.viewport,
					width: crop.width,
					height: crop.height,
					bytes: blendWithReference(refs.get(crop.id)!, 0.2)
				}))
			}),
			rerunCodePart: async (rung) => {
				reruns++;
				return {
					receipt: fakeReceipt(rung?.model ?? '', rung?.effort ?? ''),
					outputs: { 'ui-part-code': bag['ui-part-code'] }
				};
			}
		});
		expect(reports?.[0]?.rounds).toHaveLength(2);
		expect(reruns).toBe(1);
		expect(reports?.[0]?.status).toBe('max-rounds-reached');
	});
});

function makeBatchBag(fx: ReturnType<typeof loadBatchCrops>): Record<string, unknown> {
	return {
		referenceCropsDir: HUB_PLAN_DIR,
		'prepared-targets': [
			{ part: 'PlansPage', target: 'src/PlansPage.svelte', referenceCrops: [fx.pageCrop] },
			{ part: 'PlanCard', target: 'src/PlanCard.svelte', referenceCrops: [fx.cardCrop] },
			{ part: 'StatusLabel', target: 'src/StatusLabel.svelte', referenceCrops: [fx.statusCrop] }
		],
		'ui-part-code': JSON.stringify({ files: [{ path: 'src/PlansPage.svelte', content: '<div/>' }] })
	};
}

test('builds components first in one batched model call per round before pages', async () => {
	await withTempRepo(async (repo) => {
		const fx = loadBatchCrops();
		const bag = makeBatchBag(fx);
		const renderOrder: string[] = [];
		const roundByPart = new Map<string, number>();
		let reruns = 0;
		const reports = await runBuildDesignMatchLoop({
			root: repo.root,
			outDir: join(repo.root, 'out-batch'),
			mock: true,
			bag,
			initialReceipt: fakeReceipt('muse-ember-1.1', 'medium'),
			defaultModel: 'muse-ember-1.1',
			renderer: async ({ part, referenceCrops }) => {
				renderOrder.push(part);
				const r = (roundByPart.get(part) ?? 0) + 1;
				roundByPart.set(part, r);
				const drift = driftFor(part, r);
				return {
					renderedVia: 'warm-pool',
					shots: referenceCrops.map((crop) => ({
						cropId: crop.id,
						state: crop.state,
						viewport: crop.viewport,
						width: crop.width,
						height: crop.height,
						bytes: blendWithReference(fx.refs.get(crop.id)!, drift)
					}))
				};
			},
			rerunCodePart: async (rung) => {
				reruns++;
				return {
					receipt: fakeReceipt(rung?.model ?? '', rung?.effort ?? ''),
					outputs: { 'ui-part-code': bag['ui-part-code'] }
				};
			}
		});
		expect(reruns).toBe(1);
		expect(renderOrder.indexOf('PlansPage')).toBeGreaterThan(renderOrder.lastIndexOf('PlanCard'));
		expect(renderOrder.indexOf('PlansPage')).toBeGreaterThan(
			renderOrder.lastIndexOf('StatusLabel')
		);
		expect(reports?.every((r) => r.status === 'matched')).toBe(true);
	});
});
