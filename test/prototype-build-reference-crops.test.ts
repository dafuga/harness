import {
	HUB_PARTS,
	hubComponentScenes
} from '../src/commands/planning-collaboration/design-command/prototypeHubScenes';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { PNG } from 'pngjs';
import { expect, test } from 'vitest';
import { prepareUiTargets } from '../src/commands/development-tooling/factory-command/factoryRunUiTargets';
import { buildInstructions } from '../src/commands/development-tooling/factory-command/uiWiringInstructions';
import {
	runUiModuleTests,
	uiTestChild
} from '../src/commands/development-tooling/factory-command/factoryRunUiModuleTests';
import { runFactory } from '../src/commands/development-tooling/factory-command/factoryRunRunner';
import { builtinFactoryRoot } from '../src/commands/development-tooling/factory-command/factoryRunLoad';
import {
	readAndVerifyReferenceCrops,
	resolvePartReferenceCrops,
	sha256Hex
} from '../src/commands/planning-collaboration/design-command/prototypeReferenceCropsSchema';
import { readReference } from '../scripts/shared-checks/checkUnitReferences';
import { withTempRepo } from './support/temporary';
import type { TemporaryRepo } from './support/temporary.types';

const HUB_PLAN_DIR = join(process.cwd(), 'output/build-plans/prototypes/harness-hub');

function writeFile(root: string, rel: string, content: string | Buffer) {
	mkdirSync(dirname(join(root, rel)), { recursive: true });
	writeFileSync(join(root, rel), content);
}

function driftedPng(source: Buffer): Buffer {
	const img = PNG.sync.read(source);
	for (let i = 0; i < img.data.length; i += 4) {
		img.data[i] = 255 - img.data[i];
		img.data[i + 1] = 255 - img.data[i + 1];
		img.data[i + 2] = 255 - img.data[i + 2];
	}
	return PNG.sync.write(img);
}

function buildHubTaskCardPlan(repo: TemporaryRepo) {
	const manifest = readAndVerifyReferenceCrops(HUB_PLAN_DIR, {
		requireApproved: true,
		verifyFiles: true
	});
	const [link] = resolvePartReferenceCrops(manifest, 'TaskCard');
	expect(link).toBeDefined();
	const cropPng = readFileSync(join(HUB_PLAN_DIR, link.file));
	const targetPath = 'packages/reports/src/components/projects-sessions/hub-home/TaskCard.svelte';
	writeFile(repo.root, targetPath, '<article data-part="TaskCard">Task</article>');

	const planPath = 'output/build-plans/TaskCard/run-1/plan.json';
	const approvedPlan = {
		schemaVersion: 1,
		name: 'TaskCard',
		referenceCropsPath: 'reference-crops.json',
		referenceCropsSha256: manifest.manifestSha256,
		parts: ['TaskCard'],
		sections: [],
		shared: [
			{
				name: 'TaskCard',
				path: targetPath,
				componentName: 'TaskCard',
				content: 'Render TaskCard matching approved Hub prototype crop',
				referenceCrops: [link]
			}
		]
	};
	const planBytes = JSON.stringify(approvedPlan, null, 2) + '\n';
	writeFile(repo.root, planPath, planBytes);
	repo.git('add', '.');
	repo.git('commit', '-qm', 'plan with Hub TaskCard reference crop');
	return {
		planPath,
		planCommit: repo.git('rev-parse', 'HEAD'),
		planSha256: createHash('sha256').update(planBytes).digest('hex'),
		approvedPlan,
		targetPath,
		cropPng,
		link
	};
}

async function runTaskCardTestFactory(
	repo: TemporaryRepo,
	fx: ReturnType<typeof buildHubTaskCardPlan>,
	prepared: ReturnType<typeof prepareUiTargets>,
	png: Buffer
) {
	const uiPartCode = JSON.stringify({
		files: [{ path: fx.targetPath, content: '<article data-part="TaskCard">Task</article>' }]
	});
	const baseInputs = {
		'ui-part-code': uiPartCode,
		'prepared-targets': prepared.prepared,
		'judge-rows': prepared.judgeRows,
		referenceCropsDir: HUB_PLAN_DIR,
		referenceCrops: [fx.link]
	};
	const modTests = await runUiModuleTests(repo.root, { ...baseInputs, part: uiPartCode });
	const child = uiTestChild({
		...baseInputs,
		renderedCropPngs: { [fx.link.id]: png.toString('base64') },
		'module-test-result': modTests,
		'landed-parts': { target: fx.targetPath, paths: modTests.paths, parts: modTests.parts }
	});
	return runFactory('TestFactory', {
		root: builtinFactoryRoot(),
		outDir: join(repo.root, 'out-' + sha256Hex(png).slice(0, 8)),
		flow: 'mock-test',
		mock: true,
		inputs: { ...child.inputs, kind: 'component', mode: 'mock', budgetUsd: 0 },
		outsideAdapter: child.outsideAdapter,
		testActions: child.testActions
	});
}

test('Hub reference plan covers 13 pages and 60+ components with verified PNG hashes', () => {
	const manifest = readAndVerifyReferenceCrops(HUB_PLAN_DIR, {
		requireApproved: true,
		verifyFiles: true
	});
	const entries = Object.values(manifest.crops);
	const pages = new Set(entries.filter((c) => c.kind === 'page').map((c) => c.part));
	const components = new Set(entries.filter((c) => c.kind === 'component').map((c) => c.part));
	expect(manifest.prototype.artifact).toBe('Mkdmryjnj1QL6DHTYBZ91L');
	expect(pages.size).toBe(13);
	expect(entries.filter((c) => c.part === 'AppShell' && c.state !== 'default')).toHaveLength(110);
	expect(components.size).toBeGreaterThanOrEqual(59);
	expect(manifest.missing ?? []).toEqual([]);
	for (const viewport of ['phone', 'desktop'] as const) {
		const card = readReference(process.cwd(), {
			id: `component-TaskCard-default-${viewport}`,
			kind: 'component',
			part: 'TaskCard',
			route: 'tasks',
			state: 'default',
			viewport
		});
		expect(card.image.length).toBeGreaterThan(0);
		const page = readReference(process.cwd(), {
			id: `page-TasksPage-default-${viewport}`,
			kind: 'page',
			part: 'TasksPage',
			route: 'tasks',
			state: 'default',
			viewport
		});
		expect(page.image.length).toBeGreaterThan(0);
	}
});

test('Hub TaskCard build target, builder instructions, and TestFactory strictly enforce its crop', async () => {
	await withTempRepo(async (repo) => {
		const fx = buildHubTaskCardPlan(repo);
		const prepared = prepareUiTargets(repo.root, {
			item: '2varxk',
			buildName: 'TaskCard',
			planPath: fx.planPath,
			planCommit: fx.planCommit,
			planSha256: fx.planSha256,
			approvedPlan: fx.approvedPlan,
			targets: ['component'],
			plan: {
				item: '2varxk',
				name: 'TaskCard',
				branch: 'build/2varxk',
				from: fx.planCommit,
				target: 'component',
				parts: ['TaskCard'],
				remainingParts: ['TaskCard'],
				plannedParts: ['TaskCard'],
				plannedPartNames: ['TaskCard']
			}
		});
		expect(prepared.prepared[0]?.referenceCrops).toEqual([fx.link]);
		const prompt = buildInstructions(
			{
				version: 1,
				kind: 'component',
				target: 'TaskCard',
				bindings: [],
				inventory: [],
				states: [],
				issues: []
			},
			false,
			prepared.prepared[0]?.referenceCrops
		);
		expect(prompt).toContain(fx.link.id);
		expect((await runTaskCardTestFactory(repo, fx, prepared, fx.cropPng)).status).toBe('passed');
		expect((await runTaskCardTestFactory(repo, fx, prepared, driftedPng(fx.cropPng))).status).toBe(
			'failed'
		);
	});
}, 30_000);

test('preview cannot write into existing plan directories or sign off a prototype', async () => {
	const { previewReferenceCrops } =
		await import('../src/commands/planning-collaboration/design-command/prototypeReferenceCropper');
	const opts = { root: process.cwd(), outDir: HUB_PLAN_DIR, source: 'unused' };
	await expect(
		previewReferenceCrops({ ...opts, approval: { status: 'approved' } })
	).rejects.toThrow(/cannot record approval/);
	await expect(
		previewReferenceCrops({ ...opts, approval: { status: 'unapproved' } })
	).rejects.toThrow(/EEXIST/);
});

test('every final component has a scene per state the prototype draws', () => {
	const map = Object.fromEntries(HUB_PARTS.map((part) => [part, [[`open:${part}`], []]]));
	const none = { StatusLabel: { empty: 'n', loading: 'n', unavailable: 'n' } };
	const html = `const PSC=${JSON.stringify(map)};\nconst CSNA=${JSON.stringify(none)};\n`;
	const scenes = hubComponentScenes(html);
	const states = (part: string) => scenes.filter((s) => s.parts[0] === part).map((s) => s.state);
	expect(HUB_PARTS).toHaveLength(43);
	expect(new Set(scenes.flatMap((s) => s.parts))).toEqual(new Set(HUB_PARTS));
	expect(states('StatusLabel')).toEqual(['default']);
	expect(states('Picker')).toEqual(['default', 'loading', 'empty', 'unavailable', 'sheet-open']);
	expect(scenes.find((s) => s.id === 'TaskBoard-loading')?.then).toEqual([
		'cstate:TaskBoard:loading'
	]);
	expect(() => hubComponentScenes('<p></p>')).toThrow(/no PSC map/);
});
