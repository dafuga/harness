import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { checkDesignPlan } from '../../../src/commands/development-tooling/build-command/checkDesignPlan';
import { markPlan } from '../../../src/commands/development-tooling/build-command/componentRegistryPlan';
import { runReuseFixturePlan } from '../../support/build-plan-reuse-fixture';
import { withTempRepo } from '../../support/temporary';

const findPart = <T extends { name: string }>(rows: T[], name: string) =>
	rows.find((p) => p.name === name);

function tinyPng(width: number, height: number): Buffer {
	const buf = Buffer.alloc(24);
	Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
	buf.writeUInt32BE(width, 16);
	buf.writeUInt32BE(height, 20);
	return buf;
}

function assertNewDeviceCodeResult(result: {
	shared: { name: string; description: string; decision: string; designMatch: string | null; usedBy?: string[] }[];
	generation: { costUsd: number; steps: { model: string }[] };
}) {
	expect(result.generation.costUsd).toBe(0);
	expect(result.generation.steps.every((s) => s.model === 'claude-haiku-5-5')).toBe(true);
	const names = result.shared.map((p) => p.name);
	for (const textPart of [
		'Page heading',
		'Account type label',
		'Six-digit code text',
		'Waiting status message',
		'Code expiry countdown',
		'Centered helper text',
		'Code display panel'
	])
		expect(names).not.toContain(textPart);
	const card = findPart(result.shared, 'Centered card frame');
	expect(card).toMatchObject({
		decision: 'reuse',
		designMatch: 'CardFrame'
	});
	expect(card?.usedBy).toContain('Sign-in code block');
	expect(findPart(result.shared, 'Secondary outlined button')?.designMatch).toBe('TextButton');
	expect(findPart(result.shared, 'Device identity row')?.designMatch).toBe('DetailRow');
}

function assertPrivateBrowserResult(result: {
	main: { name: string }[];
	shared: {
		name: string;
		description: string;
		decision: string;
		designMatch: string | null;
		styleVariants?: { label?: string; style: string }[];
	}[];
	generation: { costUsd: number; steps: { model: string }[] };
}) {
	expect(result.generation.costUsd).toBe(0);
	expect(result.generation.steps.every((s) => s.model === 'claude-haiku-5-5')).toBe(true);
	expect(result.main.map((p) => p.name)).toContain('Remote page viewport');
	const names = result.shared.map((p) => p.name);
	for (const dropped of [
		'Remote login form',
		'Email address label',
		'Email address field',
		'Continue button',
		'Status text line',
		'Back button',
		'Forward button',
		'Reload button',
		'Keyboard icon button',
		'Take over button',
		'End session button'
	])
		expect(names).not.toContain(dropped);
	const iconBtn = findPart(result.shared, 'Icon button')!;
	expect(iconBtn.description).toContain('Forward');
	expect(iconBtn.description).toContain('Reload');
	expect(iconBtn.description).toContain('Type');
	expect(iconBtn).toMatchObject({ decision: 'adapt', designMatch: 'IconOnlyCloseButton' });
	const actionBtn = findPart(result.shared, 'Action button')!;
	expect(actionBtn.styleVariants?.[0]?.label).toBe('End session');
	expect(actionBtn.designMatch).toBe('TextButton');
	expect(findPart(result.shared, 'Address field')?.designMatch).toBe('TextInput');
}

async function setupZeroMatchesRun(root: string) {
	const run = join(root, 'run-zero-matches');
	await mkdir(run, { recursive: true });
	const boardPng = tinyPng(400, 300);
	const btnPng = tinyPng(128, 48);
	await writeFile(join(run, 'artboard-0.png'), boardPng);
	await writeFile(join(run, 'shared-0.png'), btnPng);
	const elements = [
		{ id: 'e1', parent: '-', tag: 'main', role: '', label: '', text: '', size: '400x300', rect: { x: 0, y: 0, width: 400, height: 300 }, painted: false, trimmed: false },
		{ id: 'e2', parent: 'e1', tag: 'button', role: '', label: '', text: 'Get a new code', size: '120x40', rect: { x: 20, y: 20, width: 120, height: 40 }, painted: true, style: 'bg:#fff;fg:#000;border:#ccc', trimmed: false }
	];
	await writeFile(join(run, 'elements.json'), JSON.stringify(elements));
	const tableText = 'Non-visual modules\n/artboard-0.png)\n/shared-0.png)';
	await writeFile(join(run, 'plan.txt'), tableText + '\n');
	const sha = (buf: Buffer) => createHash('sha256').update(buf).digest('hex');
	const plan = {
		pictures: [
			{ name: 'ExamplePage', file: 'artboard-0.png', x: 0, y: 0, width: 400, height: 300, sha256: sha(boardPng) },
			{ name: 'Secondary outlined button', file: 'shared-0.png', x: 16, y: 16, width: 128, height: 48, sha256: sha(btnPng) }
		],
		main: [{ name: 'ExamplePage', image: 'artboard-0.png' }],
		shared: [{ name: 'Secondary outlined button', image: 'shared-0.png', decision: 'new', designMatch: null, usedBy: ['ExamplePage'] }],
		sharedLibrary: [{ name: 'TextButton', aliases: ['PrimaryActionButton'], roles: ['action-button' as const] }],
		data: [],
		generation: { steps: [{ stage: 'data', costUsd: 0 }, { stage: 'main', costUsd: 0 }, { stage: 'shared', costUsd: 0 }], costUsd: 0 }
	};
	const visual = [
		{ name: 'ExamplePage', image: 'artboard-0.png', sha256: sha(boardPng), elementIds: [], verdict: 'OK', model: 'code', reason: 'ok' },
		{ name: 'Secondary outlined button', image: 'shared-0.png', sha256: sha(btnPng), elementIds: ['e2'], verdict: 'OK', model: 'code', reason: 'ok' }
	];
	return { run, plan, tableText, visual };
}

describe('2dczsm: NewDeviceCodePage & PrivateBrowserViewerPage reuse fixtures', () => {
	test('NewDeviceCodePage (run-n2Q0xw): drops plain text, matches library on Haiku, marks reuse-existing', () =>
		withTempRepo(async ({ root, git }) => {
			const run = await runReuseFixturePlan(root, git, 'new-device-code');
			expect(run.stderr).toContain('MOCK');
			const result = JSON.parse(run.stdout);
			assertNewDeviceCodeResult(result);
			const check = JSON.parse(await readFile(join(root, result.imageFolder, 'check.json'), 'utf8'));
			expect(check.passed).toBe(true);
			const marks = markPlan(
				result,
				[{ component: 'CardFrame', target: 'packages/hub/src/components/shared-primitives/CardFrame.svelte', files: ['packages/hub/src/components/shared-primitives/CardFrame.svelte'], owner: 'vsg883', status: 'EXISTING', at: '2026-12-06T00:00:00.000Z', from: 'file' }],
				{ page: 'ExamplePage', package: 'packages/hub' }
			);
			expect(marks.find((m) => m.part === 'Centered card frame')).toMatchObject({ mark: 'reuse-existing', component: 'CardFrame' });
		}), 90000);

	test('PrivateBrowserViewerPage (run-5yIMZZ): keeps remote opaque, collapses buttons, matches library', () =>
		withTempRepo(async ({ root, git }) => {
			const run = await runReuseFixturePlan(root, git, 'private-browser-viewer');
			expect(run.stderr).toContain('MOCK');
			const result = JSON.parse(run.stdout);
			assertPrivateBrowserResult(result);
			const check = JSON.parse(await readFile(join(root, result.imageFolder, 'check.json'), 'utf8'));
			expect(check.passed).toBe(true);
		}), 90000);

	test('Defect (1b): self-check fails a plan with 0 library matches when obvious library matches exist', () =>
		withTempRepo(async ({ root }) => {
			const { run, plan, tableText, visual } = await setupZeroMatchesRun(root);
			await expect(checkDesignPlan(run, plan, tableText, visual)).rejects.toThrow(/library match/i);
		}));

	test('mg40j8: rejects forbidden pairing names across stages and collapses single-use card wrapper into CardFrame', () =>
		withTempRepo(async ({ root, git }) => {
			const run = await runReuseFixturePlan(root, git, 'new-device-code-pairing');
			expect(run.stderr).toContain('MOCK');
			expect(run.exitCode, run.stderr).toBe(0);
			const result = JSON.parse(run.stdout) as {
				imageFolder: string;
				data: { name: string }[];
				main: { name: string }[];
				shared: { name: string; usedBy?: string[] }[];
			};
			const allNames = [
				...result.data.map((d) => d.name),
				...result.main.map((m) => m.name),
				...result.shared.map((s) => s.name)
			];
			expect(allNames.some((n) => /pairing/i.test(n))).toBe(false);
			expect(result.shared.map((s) => s.name)).not.toContain('Device code card');
			expect(findPart(result.shared, 'Centered card frame')?.usedBy).toContain('Sign-in code block');
			const check = JSON.parse(await readFile(join(root, result.imageFolder, 'check.json'), 'utf8'));
			expect(check.passed).toBe(true);
		}), 90000);
});
