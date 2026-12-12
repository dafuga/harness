import { ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { finished } from 'node:stream/promises';
import { afterEach, expect, it, vi } from 'vitest';
import { BoundedCommandAdapter } from '../src/adapters/execution-runtimes/BoundedCommandAdapter';
import {
	liveModelCaller,
	paidStepModel,
	runLedger
} from '../src/commands/development-tooling/factory-command/factoryRunModel';
import { readRunSpec } from '../src/commands/development-tooling/factory-command/factoryRunLoad';

const png =
	'iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAYAAAC09K7GAAAAJElEQVR4AQ3BsQ0AIBAAoSOxsrZ2/y31wT73IYTWCCG0RgihD0AnAXgSXrb1AAAAAElFTkSuQmCC';
const responsivePng =
	'iVBORw0KGgoAAAANSUhEUgAAAAUAAAADCAYAAABbNsX4AAAAFUlEQVR4AWNkBQIGNMDEgAUwMWABAAW2ABppKEhQAAAAAElFTkSuQmCC';
const digest = (image: string) =>
	createHash('sha256').update(Buffer.from(image, 'base64')).digest('hex');
const design = {
	name: 'Reports',
	item: 'test42',
	planCommit: 'c'.repeat(40),
	planSha256: 'a'.repeat(64),
	sheetSha256: digest(png),
	png,
	instructions: ['Use “Due soon” on narrow screens.']
};
const responsive = { ...design, responsivePng, responsiveSheetSha256: digest(responsivePng) };
const path = 'src/ReportCard.svelte';
const props = [
	{ name: 'items', type: '{ label: string; due: string }[]', optional: false },
	{ name: 'count', type: 'string', optional: true }
];
const apis = [{ path, componentName: 'ReportCard', blob: 'b'.repeat(40), props }];
const part = 'Summary';
const { planSha256 } = design;
const row = { part, path, target: path, componentName: 'ReportCard', planSha256 };
const rows = {
	'wave-work': { order: [part] },
	'prepared-targets': [row],
	'judge-rows': [{ ...row, status: 'pending-review' }]
};
const bound = (reference: Record<string, unknown>) => ({
	...rows,
	'approved design': reference,
	'target APIs': apis
});
const raw = {
	...rows,
	'approved design': { ...design, name: 'Spoof' },
	'target APIs': ['spoofed'],
	'judge-rows': [{ part: 'discard-me' }]
};
const content = '<div data-part="Summary"></div>\n<style>div{font-family:"Segoe UI"}</style>';
const wire = { files: [{ path, content }] };
const reply = { 'ui-part-code': JSON.stringify(wire) };
afterEach(() => void vi.restoreAllMocks());
function setup(
	uiCodeFacts?: (facts: Record<string, unknown>) => Record<string, unknown>,
	name = 'UIBuildFactory',
	id = 'code-part'
) {
	const spec = readRunSpec(process.cwd(), name);
	const tally = { modelCalls: 0, paidCalls: 0, costUsd: 0, actions: [] };
	const seen: { input: string; images: string[]; paths: string[] }[] = [];
	const transport = { missing: false };
	const command = vi.spyOn(BoundedCommandAdapter.prototype, 'run');
	command.mockImplementation(async (_, args = [], opts = {}) => {
		if (args.join(' ') === 'login status')
			return { code: 0, stderr: 'Logged in using ChatGPT', stdout: Buffer.alloc(0) };
		expect(args).toContain('--json');
		expect(args).toContain('--output-last-message');
		const file = args[args.indexOf('--output-last-message') + 1];
		const paths = args.flatMap((arg, i) => (arg === '-i' ? [args[i + 1]] : []));
		const images = paths.map((path) => readFileSync(path, 'base64'));
		seen.push({ input: String(opts.input), paths, images });
		const text = JSON.stringify(name === 'UIBuildFactory' && id === 'code-part' ? wire : reply);
		if (transport.missing) unlinkSync(file);
		else writeFileSync(file, text);
		const item = { type: 'agent_message', text: transport.missing ? text : 'ignored' };
		const event = JSON.stringify({ type: 'item.completed', item });
		const stdout = Buffer.from(event + '\n{"type":"turn.completed"}\n');
		const child = Object.assign(new ChildProcess(), {
			stdout: Readable.from([stdout]),
			stderr: Readable.from([])
		});
		if (!opts.onSpawn) throw new Error('Expected command observer');
		opts.onSpawn(child);
		child.emit('exit', 0, null);
		await Promise.all([finished(child.stdout), finished(child.stderr)]);
		return { code: 0, stderr: '', stdout };
	});
	const caller = liveModelCaller(process.cwd());
	const ctx = { spec, tally, caller, ledger: runLedger(spec), uiCodeFacts };
	const call = paidStepModel(ctx, { id, outputs: ['ui-part-code'] }, undefined, reply);
	const run = (facts: Record<string, unknown> = raw) => call({ prompt: 'Implement parts', facts });
	return { run, seen, transport, command, tally };
}

it('delivers both approved sheets in order to the subscription with only replacement facts', async () => {
	const hook = vi.fn(() => bound(responsive));
	const { run, seen, transport, tally } = setup(hook);
	await expect(run()).resolves.toEqual(reply);
	expect(hook).toHaveBeenCalledExactlyOnceWith(raw);
	expect(seen).toHaveLength(1);
	const { input, images, paths } = seen[0];
	expect(images).toEqual([png, responsivePng]);
	expect(paths.some((file) => existsSync(file))).toBe(false);
	expect(input).not.toMatch(/iVBOR|Spoof|spoofed|discard-me|ui-part-code/);
	const facts = JSON.parse(input.split('Facts:\n')[1].split('\n\nReturn only JSON')[0]);
	expect(facts).toEqual({
		...bound({ ...responsive, png: '[attached image 1]', responsivePng: '[attached image 2]' }),
		'mandatory parts': [{ path, parts: [part] }]
	});
	expect(tally.paidCalls).toBe(0);
	expect(responsive.png).toBe(png);
	transport.missing = true;
	await expect(run()).rejects.toMatchObject({ code: 'E_MODEL_OUTPUT' });
});

it('requires exact labels, responsive fidelity, constrained scope and the existing public API', async () => {
	const { run, seen } = setup(() => bound(responsive));
	await run();
	const prompt = seen[0].input.split('Facts:\n')[0];
	for (const pattern of [
		/every judge row/i,
		/exact.*labels/i,
		/responsive.*primary/i,
		/desktop.*tablet.*phone/i,
		/instructions/i,
		/do not invent/i,
		/preserve.*target APIs/i,
		/prop names.*types.*optional/i,
		/data-part/
	])
		expect(prompt).toMatch(pattern);
});

it('supports a parts sheet alone, ignoring arbitrary nested images and paths', async () => {
	const { run, seen } = setup(() => ({
		...bound(design),
		'wave-work': {
			...rows['wave-work'],
			png: responsivePng,
			extra: 'data:image/png;base64,' + responsivePng
		},
		png: '/untrusted/private.png'
	}));
	await run();
	expect(seen[0].images).toEqual([png]);
	expect(seen[0].input).not.toMatch(/iVBOR|data:image|private.png|attached image 2/);
});

it('never promotes request-supplied design or APIs without a trusted binding', async () => {
	const { run, command } = setup();
	const request = { ...raw, 'wave-work': { png: responsivePng }, png: '/untrusted/private.png' };
	await expect(run(request)).rejects.toMatchObject({ code: 'E_UI_CODE_FACTS' });
	expect(command).not.toHaveBeenCalled();
});

it.each([
	{ ...design, png: undefined },
	{ ...design, png: '/untrusted/private.png' },
	{ ...design, sheetSha256: digest(responsivePng) },
	{ ...responsive, responsivePng: undefined },
	{ ...responsive, responsiveSheetSha256: undefined },
	{ ...responsive, responsiveSheetSha256: digest(png) },
	{ ...design, png: 'bm90IGEgcG5n', sheetSha256: digest('bm90IGEgcG5n') }
])('rejects invalid bound sheets before invoking any provider %#', async (reference) => {
	const { run, command } = setup(() => bound(reference));
	await expect(run()).rejects.toMatchObject({ code: 'E_UI_CODE_FACTS' });
	expect(command).not.toHaveBeenCalled();
});

it.each([
	['UIPlanFactory', 'code-part'],
	['UIBuildFactory', 'other']
])('isolates the callback from %s %s', async (name, id) => {
	const hook = vi.fn(() => bound(responsive));
	const { run, seen } = setup(hook, name, id);
	await run({ value: 'unrelated' });
	expect(hook).not.toHaveBeenCalled();
	expect(seen[0].images).toEqual([]);
});

it('requires unchanged typed props and safe static defaults for standalone rendering', async () => {
	const { run, seen } = setup(() => bound(design));
	await run();
	const prompt = seen[0].input.split('Facts:\n')[0];
	expect(prompt).toContain('typed $props()');
	expect(prompt).toContain('named types');
	expect(prompt).toMatch(/required props.*standalone/i);
	expect(prompt).toContain('nested property order');
	expect(prompt).toContain('non-null static literals');
	expect(prompt).toContain('array literals for arrays');
	expect(prompt).toContain('plain object literals');
	expect(prompt).toContain('matching string, number or boolean literals');
	expect(prompt).toContain('Never use null or undefined');
	expect(prompt).toContain('Omit defaults for optional Snippet props');
	expect(prompt).not.toContain('objects or null');
	expect(prompt).toContain('No calls, imported runtime values or expressions in defaults');
});

it('preserves the API reader’s SHA-256 Git object ids and named prop types', async () => {
	const target = {
		...apis[0],
		blob: 'd'.repeat(64),
		props: [{ name: 'report', type: 'Report', optional: false }]
	};
	const { run, seen } = setup(() => ({
		...bound({ ...design, planCommit: 'c'.repeat(64) }),
		'target APIs': [target]
	}));
	await run();
	const parsed = JSON.parse(seen[0].input.split('Facts:\n')[1].split('\n\nReturn only JSON')[0]);
	expect(parsed['target APIs']).toEqual([target]);
});
