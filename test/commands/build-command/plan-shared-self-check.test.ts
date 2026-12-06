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

describe('nteq22 self-check guards for close X merge, main/shared duplicates, and chat bubbles', () => {
	test('nteq22 (1): self-check rejects non-close icon button merging dialog close X', () =>
		withTempRepo(async ({ root }) => {
			const elements: Elements = [
				{ id: 'e1', parent: '-', tag: 'main', role: '', label: '', text: '', size: '400x300', rect: { x: 0, y: 0, width: 400, height: 300 }, painted: false, trimmed: false },
				{ id: 'e2', parent: 'e1', tag: 'button', role: '', label: 'Send', text: '', size: '36x36', rect: { x: 300, y: 240, width: 36, height: 36 }, painted: true, style: 'bg:#755200;fg:#fff', trimmed: false },
				{ id: 'e3', parent: 'e1', tag: 'button', role: '', label: 'Close', text: '', size: '32x32', rect: { x: 350, y: 12, width: 32, height: 32 }, painted: true, style: 'bg:#fafcfe;fg:#33414f', trimmed: false }
			];
			const ctx = await writeSelfCheckRun({
				root,
				name: 'run-close-merged',
				elements,
				sharedParts: [{ name: 'Icon button', id: 'e2', box: { x: 296, y: 236, width: 44, height: 44 } }]
			});
			(ctx.plan.shared[0] as { description?: string }).description = 'Icon-only Send button. Also covers "Close".';
			await expect(checkDesignPlan(ctx.run, ctx.plan, ctx.tableText, ctx.visual)).rejects.toThrow(/close/i);
		}));

	test('nteq22 (2) & (4): self-check rejects main sections labeled Reusable control or duplicating shared parts', () =>
		withTempRepo(async ({ root }) => {
			const elements: Elements = [
				{ id: 'e1', parent: '-', tag: 'main', role: '', label: '', text: '', size: '400x300', rect: { x: 0, y: 0, width: 400, height: 300 }, painted: false, trimmed: false },
				{ id: 'e2', parent: 'e1', tag: 'div', role: '', label: '', text: '', size: '300x60', rect: { x: 20, y: 20, width: 300, height: 60 }, painted: true, trimmed: false },
				{ id: 'e3', parent: 'e2', tag: 'span', role: '', label: '', text: 'Chief of Staff', size: '120x20', rect: { x: 30, y: 30, width: 120, height: 20 }, painted: false, trimmed: false }
			];
			const reusableCtx = await writeSelfCheckRun({
				root,
				name: 'run-reusable-main',
				elements,
				sharedParts: [],
				mainExtra: [{ name: 'Message composer', id: 'e2', description: 'Reusable control, 760x80 bar.', box: { x: 16, y: 16, width: 308, height: 68 } }]
			});
			await expect(checkDesignPlan(reusableCtx.run, reusableCtx.plan, reusableCtx.tableText, reusableCtx.visual)).rejects.toThrow(/reusable control/i);

			const dupCtx = await writeSelfCheckRun({
				root,
				name: 'run-dup-main-shared',
				elements,
				sharedParts: [{ name: 'Agent status row', id: 'e2', box: { x: 16, y: 16, width: 308, height: 68 } }],
				mainExtra: [{ name: 'Agent row', id: 'e2', description: 'One agent row.', box: { x: 16, y: 16, width: 308, height: 68 } }]
			});
			await expect(checkDesignPlan(dupCtx.run, dupCtx.plan, dupCtx.tableText, dupCtx.visual)).rejects.toThrow(/duplicates shared/i);
		}));

	test('nteq22 (3): self-check rejects chat message bubble planned as CardFrame', () =>
		withTempRepo(async ({ root }) => {
			const elements: Elements = [
				{ id: 'e1', parent: '-', tag: 'div', role: '', label: '', text: '', size: '400x300', rect: { x: 0, y: 0, width: 400, height: 300 }, painted: false, trimmed: false },
				{ id: 'e2', parent: 'e1', tag: 'div', role: '', label: '', text: '', size: '240x64', rect: { x: 20, y: 20, width: 240, height: 64 }, painted: false, trimmed: false },
				{ id: 'e3', parent: 'e2', tag: 'p', role: '', label: '', text: 'Morning brief is out.', size: '240x44', rect: { x: 20, y: 20, width: 240, height: 44 }, painted: true, style: 'bg:#f2eedf', trimmed: false },
				{ id: 'e4', parent: 'e2', tag: 'time', role: '', label: '', text: '22:04', size: '40x16', rect: { x: 20, y: 68, width: 40, height: 16 }, painted: false, trimmed: false },
				{ id: 'e5', parent: 'e1', tag: 'div', role: '', label: '', text: '', size: '220x64', rect: { x: 160, y: 100, width: 220, height: 64 }, painted: false, trimmed: false },
				{ id: 'e6', parent: 'e5', tag: 'p', role: '', label: '', text: 'What changed?', size: '220x44', rect: { x: 160, y: 100, width: 220, height: 44 }, painted: true, style: 'bg:#e2c262', trimmed: false },
				{ id: 'e7', parent: 'e5', tag: 'time', role: '', label: '', text: '22:27', size: '40x16', rect: { x: 340, y: 148, width: 40, height: 16 }, painted: false, trimmed: false }
			];
			const ctx = await writeSelfCheckRun({
				root,
				name: 'run-bubble-card',
				elements,
				sharedParts: [{ name: 'Card frame', id: 'e2', box: { x: 16, y: 16, width: 248, height: 72 } }]
			});
			Object.assign(ctx.plan.shared[0], {
				decision: 'reuse',
				designMatch: 'CardFrame',
				description: "Boxed container around one chat message's text and its timestamp."
			});
			await expect(checkDesignPlan(ctx.run, ctx.plan, ctx.tableText, ctx.visual)).rejects.toThrow(/MessageBubble|chat.*bubble/i);
		}));
});
