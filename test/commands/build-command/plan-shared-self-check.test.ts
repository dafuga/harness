import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { checkDesignPlan } from '../../../src/commands/development-tooling/build-command/checkDesignPlan';
import type { Visual } from '../../../src/commands/development-tooling/build-command/checkDesignPlan.types';
import type { Elements } from '../../../src/commands/development-tooling/build-command/designCropCandidates.types';
import { withTempRepo } from '../../support/temporary';

function tinyPng(width: number, height: number): Buffer {
	const buf = Buffer.alloc(24);
	Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
	buf.writeUInt32BE(width, 16);
	buf.writeUInt32BE(height, 20);
	return buf;
}

const sha = (buf: Buffer) => createHash('sha256').update(buf).digest('hex');

async function writeCrops(
	run: string,
	prefix: 'main' | 'shared',
	specs: { name: string; id: string; description?: string; box: { x: number; y: number; width: number; height: number } }[]
) {
	const entries = [];
	for (const [i, spec] of specs.entries()) {
		const file = `${prefix}-${i}.png`;
		const png = tinyPng(spec.box.width, spec.box.height);
		await writeFile(join(run, file), png);
		const digest = sha(png);
		entries.push({
			picture: { name: spec.name, file, ...spec.box, sha256: digest },
			visual: { name: spec.name, image: file, sha256: digest, elementIds: [spec.id], verdict: 'OK', model: 'code', reason: 'ok' },
			mainRow: { name: spec.name, description: spec.description, image: file },
			sharedRow: { name: spec.name, image: file, decision: 'new', designMatch: null, usedBy: ['ExamplePage'] },
			link: `/${file})`
		});
	}
	return entries;
}

async function writeSelfCheckRun(spec: {
	root: string;
	name: string;
	elements: Elements;
	sharedParts: { name: string; id: string; description?: string; box: { x: number; y: number; width: number; height: number } }[];
	mainExtra?: { name: string; id: string; description?: string; box: { x: number; y: number; width: number; height: number } }[];
}) {
	const run = join(spec.root, spec.name);
	await mkdir(run, { recursive: true });
	const boardPng = tinyPng(400, 300);
	await writeFile(join(run, 'artboard-0.png'), boardPng);
	await writeFile(join(run, 'elements.json'), JSON.stringify(spec.elements));
	const mainRows = await writeCrops(run, 'main', spec.mainExtra ?? []);
	const sharedRows = await writeCrops(run, 'shared', spec.sharedParts);
	const boardSha = sha(boardPng);
	const pictures = [
		{ name: 'ExamplePage', file: 'artboard-0.png', x: 0, y: 0, width: 400, height: 300, sha256: boardSha },
		...mainRows.map((r) => r.picture),
		...sharedRows.map((r) => r.picture)
	];
	const visual: Visual[] = [
		{ name: 'ExamplePage', image: 'artboard-0.png', sha256: boardSha, elementIds: [], verdict: 'OK', model: 'code', reason: 'ok' },
		...mainRows.map((r) => r.visual),
		...sharedRows.map((r) => r.visual)
	];
	const tableText = ['Non-visual modules', '/artboard-0.png)', ...mainRows.map((r) => r.link), ...sharedRows.map((r) => r.link)].join('\n');
	await writeFile(join(run, 'plan.txt'), tableText + '\n');
	const plan = {
		pictures,
		main: [{ name: 'ExamplePage', image: 'artboard-0.png' }, ...mainRows.map((r) => r.mainRow)],
		shared: sharedRows.map((r) => r.sharedRow),
		data: [],
		generation: {
			steps: [{ stage: 'data', costUsd: 0 }, { stage: 'main', costUsd: 0 }, { stage: 'shared', costUsd: 0 }],
			costUsd: 0
		}
	};
	return { run, plan, tableText, visual };
}

describe('2dczsm self-check guards for defects (2), (3), and (4)', () => {
	test('Defect (2): self-check rejects plain text fragment listed as a shared component', () =>
		withTempRepo(async ({ root }) => {
			const elements: Elements = [
				{ id: 'e1', parent: '-', tag: 'main', role: '', label: '', text: '', size: '400x300', rect: { x: 0, y: 0, width: 400, height: 300 }, painted: false, trimmed: false },
				{ id: 'e2', parent: 'e1', tag: 'h1', role: '', label: '', text: 'Enter this code', size: '200x32', rect: { x: 20, y: 20, width: 200, height: 32 }, painted: false, trimmed: false }
			];
			const ctx = await writeSelfCheckRun({
				root,
				name: 'run-plain-text',
				elements,
				sharedParts: [{ name: 'Page heading', id: 'e2', box: { x: 16, y: 16, width: 208, height: 40 } }]
			});
			await expect(checkDesignPlan(ctx.run, ctx.plan, ctx.tableText, ctx.visual)).rejects.toThrow(/plain text/i);
		}));

	test('Defect (3): self-check rejects shared component decomposing opaque remote content', () =>
		withTempRepo(async ({ root }) => {
			const elements: Elements = [
				{ id: 'e1', parent: '-', tag: 'main', role: '', label: '', text: '', size: '400x300', rect: { x: 0, y: 0, width: 400, height: 300 }, painted: false, trimmed: false },
				{ id: 'e2', parent: 'e1', tag: 'div', role: '', label: 'Remote page', text: '', size: '360x240', rect: { x: 20, y: 20, width: 360, height: 240 }, painted: true, opaque: true, trimmed: false },
				{ id: 'e3', parent: 'e2', tag: 'button', role: '', label: '', text: 'Continue', size: '120x40', rect: { x: 40, y: 60, width: 120, height: 40 }, painted: true, trimmed: false }
			];
			const ctx = await writeSelfCheckRun({
				root,
				name: 'run-opaque',
				elements,
				sharedParts: [{ name: 'Continue button', id: 'e3', box: { x: 36, y: 56, width: 128, height: 48 } }],
				mainExtra: [{ name: 'Remote page viewport', id: 'e2', description: 'Live remote page.', box: { x: 16, y: 16, width: 368, height: 248 } }]
			});
			await expect(checkDesignPlan(ctx.run, ctx.plan, ctx.tableText, ctx.visual)).rejects.toThrow(/opaque|remote/i);
		}));

	test('Defect (4): self-check rejects unmerged duplicate icon/action buttons as separate shared components', () =>
		withTempRepo(async ({ root }) => {
			const elements: Elements = [
				{ id: 'e1', parent: '-', tag: 'main', role: '', label: '', text: '', size: '400x300', rect: { x: 0, y: 0, width: 400, height: 300 }, painted: false, trimmed: false },
				{ id: 'e2', parent: 'e1', tag: 'button', role: '', label: 'Back', text: '', size: '32x32', rect: { x: 20, y: 20, width: 32, height: 32 }, painted: true, style: 'bg:#fff;fg:#000;border:#ccc', trimmed: false },
				{ id: 'e3', parent: 'e2', tag: 'svg', role: '', label: '', text: '', size: '16x16', rect: { x: 28, y: 28, width: 16, height: 16 }, painted: false, trimmed: false },
				{ id: 'e4', parent: 'e1', tag: 'button', role: '', label: 'Forward', text: '', size: '32x32', rect: { x: 80, y: 20, width: 32, height: 32 }, painted: true, style: 'bg:#fff;fg:#000;border:#ccc', trimmed: false },
				{ id: 'e5', parent: 'e4', tag: 'svg', role: '', label: '', text: '', size: '16x16', rect: { x: 88, y: 28, width: 16, height: 16 }, painted: false, trimmed: false }
			];
			const ctx = await writeSelfCheckRun({
				root,
				name: 'run-dup-buttons',
				elements,
				sharedParts: [
					{ name: 'Back button', id: 'e2', box: { x: 16, y: 16, width: 40, height: 40 } },
					{ name: 'Forward button', id: 'e4', box: { x: 76, y: 16, width: 40, height: 40 } }
				]
			});
			await expect(checkDesignPlan(ctx.run, ctx.plan, ctx.tableText, ctx.visual)).rejects.toThrow(/variant|merge|button/i);
		}));
});

describe('mg40j8 self-check guards for pairing wording and single-use card wrapper', () => {
	test('mg40j8 (1): self-check rejects forbidden pairing wording in module, section, and shared names', () =>
		withTempRepo(async ({ root }) => {
			const elements: Elements = [
				{ id: 'e1', parent: '-', tag: 'main', role: '', label: '', text: '', size: '400x300', rect: { x: 0, y: 0, width: 400, height: 300 }, painted: false, trimmed: false },
				{ id: 'e2', parent: 'e1', tag: 'button', role: '', label: '', text: 'Get a new code', size: '120x40', rect: { x: 20, y: 20, width: 120, height: 40 }, painted: true, trimmed: false }
			];
			const modCtx = await writeSelfCheckRun({ root, name: 'run-pair-mod', elements, sharedParts: [] });
			modCtx.plan.data = [{ name: 'Pairing session store', description: 'Stores session.' } as never];
			await expect(checkDesignPlan(modCtx.run, modCtx.plan, modCtx.tableText, modCtx.visual)).rejects.toThrow(/pairing/i);

			const secCtx = await writeSelfCheckRun({
				root,
				name: 'run-pair-sec',
				elements,
				sharedParts: [],
				mainExtra: [{ name: 'Pairing code', id: 'e2', box: { x: 16, y: 16, width: 128, height: 48 } }]
			});
			await expect(checkDesignPlan(secCtx.run, secCtx.plan, secCtx.tableText, secCtx.visual)).rejects.toThrow(/pairing/i);

			const sharedCtx = await writeSelfCheckRun({
				root,
				name: 'run-pair-shared',
				elements,
				sharedParts: [{ name: 'Pairing code card', id: 'e2', box: { x: 16, y: 16, width: 128, height: 48 } }]
			});
			await expect(checkDesignPlan(sharedCtx.run, sharedCtx.plan, sharedCtx.tableText, sharedCtx.visual)).rejects.toThrow(/pairing/i);

			const okCtx = await writeSelfCheckRun({
				root,
				name: 'run-label-pair-ok',
				elements,
				sharedParts: [{ name: 'Label and value pair', id: 'e2', box: { x: 16, y: 16, width: 128, height: 48 } }]
			});
			okCtx.plan.data = [{ name: 'Device code session store', description: 'Stores session.' } as never];
			await expect(checkDesignPlan(okCtx.run, okCtx.plan, okCtx.tableText, okCtx.visual)).resolves.toMatchObject({ passed: true });
		}));

	test('mg40j8 (2): self-check rejects single-use NEW card wrapper around CardFrame with one value', () =>
		withTempRepo(async ({ root }) => {
			const elements: Elements = [
				{ id: 'e1', parent: '-', tag: 'main', role: '', label: '', text: '', size: '400x300', rect: { x: 0, y: 0, width: 400, height: 300 }, painted: false, trimmed: false },
				{ id: 'e2', parent: 'e1', tag: 'div', role: '', label: '', text: '', size: '320x100', rect: { x: 20, y: 20, width: 320, height: 100 }, painted: true, trimmed: false },
				{ id: 'e3', parent: 'e2', tag: 'data', role: '', label: '', text: '482 913', size: '200x60', rect: { x: 80, y: 40, width: 200, height: 60 }, painted: false, trimmed: false }
			];
			const ctx = await writeSelfCheckRun({
				root,
				name: 'run-single-card-wrapper',
				elements,
				sharedParts: [{ name: 'Device code card', id: 'e2', box: { x: 16, y: 16, width: 328, height: 108 } }],
				mainExtra: [{ name: 'Sign-in code block', id: 'e2', box: { x: 16, y: 16, width: 328, height: 108 } }]
			});
			ctx.plan.shared[0].usedBy = ['Sign-in code block'];
			(ctx.plan as { sharedLibrary?: unknown }).sharedLibrary = [{ name: 'CardFrame', aliases: [], roles: ['card-frame'] }];
			await expect(checkDesignPlan(ctx.run, ctx.plan, ctx.tableText, ctx.visual)).rejects.toThrow(/single-use.*wrapper|CardFrame/i);
		}));
});
