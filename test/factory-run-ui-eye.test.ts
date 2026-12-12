import { ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { finished } from 'node:stream/promises';
import { PNG } from 'pngjs';
import { afterEach, expect, it, vi } from 'vitest';
import { BoundedCommandAdapter } from '../src/adapters/execution-runtimes/BoundedCommandAdapter';
import { readRunSpec } from '../src/commands/development-tooling/factory-command/factoryRunLoad';
import * as model from '../src/commands/development-tooling/factory-command/factoryRunModel';
import { uiTestBinding, uiTestFiles, uiTestRow } from './support/factories/uiCodeReply';

const digest = (png: string) =>
	createHash('sha256').update(Buffer.from(png, 'base64')).digest('hex');
function render(width: number, height: number, shade: number) {
	const image = new PNG({ width, height });
	image.data.fill(255);
	for (let i = 0; i < width * height * 2; i += 4) image.data[i] = shade;
	return PNG.sync.write(image, { filterType: 0, deflateLevel: 1 }).toString('base64');
}
const [png, responsivePng] = [render(4, 4, 1), render(5, 6, 2)];
const design = {
	name: 'Reports',
	item: 'test42',
	planCommit: 'c'.repeat(40),
	planSha256: 'a'.repeat(64),
	png,
	sheetSha256: digest(png),
	instructions: ['Keep the summary visible.']
};
const fixture = { visualFixtureSha256: 'd'.repeat(64), designBindingSha256: 'e'.repeat(64) };
const rows = ['Summary', 'Card'].map((part) => ({ part, target: 'src/' + part + '.svelte' }));
const base = {
	'ui-part-code': '<section>Generated candidate</section>',
	'module-test-result': { ok: true, passed: true },
	'judge-rows': rows,
	'part-tester-results': rows.map((row) => ({ ...row, ok: true, passed: true }))
};
function shots(populated: boolean) {
	const phone = [390, 844];
	const sizes = populated ? [[1440, 900], [768, 1024], phone] : [[1440, 844], phone];
	return rows.flatMap((row, i) =>
		sizes.map(([width, height], j) => {
			const png = render(width, height, i * 10 + j);
			const state = populated ? 'populated' : 'unpopulated';
			return { ...row, width, height, png, sha256: digest(png), state };
		})
	);
}
const [populated, unpopulated] = [shots(true), shots(false)];
const trusted = {
	...base,
	'approved design': { ...design, responsivePng, responsiveSheetSha256: digest(responsivePng) },
	'tested screenshots': populated,
	'visual fixture': fixture
};
const props = { title: 'private fixture' };
const raw = { ...base, 'ui-part-code': 'spoof', 'tested screenshots': [{ png: 'forged' }] };
const bind = uiTestBinding([uiTestRow(rows[0].target, rows[0].part, design.planSha256)]);
const files = uiTestFiles(rows[0].target, rows[0].part);
const reply = { 'part-review-result': { passed: false } };
afterEach(() => void vi.restoreAllMocks());

function setup(
	uiEyeFacts?: (facts: Record<string, unknown>) => Record<string, unknown>,
	id = 'test-part-and-eye-review',
	name = 'UIBuildFactory',
	uiCodeFacts?: typeof bind
) {
	const code = id === 'code-part';
	const spec = { ...readRunSpec(process.cwd(), 'UIBuildFactory'), name };
	const seen: { input: string; paths: string[]; images: string[] }[] = [];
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
		const text = JSON.stringify(code ? files : reply);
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
	const tally = { modelCalls: 0, paidCalls: 0, costUsd: 0, actions: [] };
	const caller = vi.fn(model.liveModelCaller(process.cwd()));
	const ctx = { spec, tally, caller, ledger: model.runLedger(spec), uiEyeFacts, uiCodeFacts };
	const outputs = [code ? 'ui-part-code' : 'part-review-result'];
	const call = model.paidStepModel(ctx, { id, outputs }, undefined, code ? undefined : reply);
	const run = (facts: Record<string, unknown> = raw) =>
		call({ prompt: 'Review every judge row.', facts });
	return { run, seen, transport, command, caller };
}

it('attaches both approved images then one populated set per part to the actual subscription command', async () => {
	const extra = { paths: ['/temp/local'], source: 'secret source' };
	const hook = vi.fn(() => ({
		...trusted,
		'module-test-result': { ...base['module-test-result'], ...extra },
		'judge-rows': rows.map((row) => ({ ...row, props })),
		'raw source': 'secret source',
		props
	}));
	const { run, seen, transport } = setup(hook);
	await expect(run()).resolves.toEqual(reply);
	expect(hook).toHaveBeenCalledExactlyOnceWith(raw);
	const { images, paths, input } = seen[0];
	expect(images).toEqual([png, responsivePng, ...populated.map((shot) => shot.png)]);
	expect(paths.some((path) => existsSync(path))).toBe(false);
	expect(input).not.toMatch(/iVBOR|spoof|forged|private fixture|secret source|local|data:image/);
	expect(input).toMatch(/reject.*empty/i);
	expect(input).toMatch(/populated/i);
	const facts = JSON.parse(input.split('Facts:\n')[1].split('\n\nReturn only JSON')[0]);
	expect(facts).toEqual({
		...trusted,
		'approved design': {
			...trusted['approved design'],
			png: '[attached image 1]',
			responsivePng: '[attached image 2]'
		},
		'tested screenshots': populated.map((shot, i) => ({
			...shot,
			png: '[attached image ' + (i + 3) + ']'
		}))
	});
	transport.missing = true;
	await expect(run()).rejects.toMatchObject({ code: 'E_MODEL_OUTPUT' });
});
it('keeps unpopulated screenshots distinct from a proven empty state without a fixture', async () => {
	const { run, seen } = setup(() => ({
		...base,
		'approved design': design,
		'tested screenshots': unpopulated
	}));
	await run();
	expect(seen[0].images).toEqual([png, ...unpopulated.map((shot) => shot.png)]);
	expect(seen[0].input).toContain('[attached image 5]');
	expect(seen[0].input).toContain('unpopulated');
	expect(seen[0].input).not.toContain('visual fixture');
});
const blank = render(390, 844, 255);
const invalid = [
	['blank render with matching digest', { png: blank, sha256: digest(blank) }],
	['wrong digest', { sha256: 'f'.repeat(64) }],
	['wrong PNG dimensions', { png, sha256: digest(png) }],
	['wrong state', { state: 'unpopulated' }],
	['wrong part', { part: 'Other' }],
	['wrong target', { target: 'src/Other.svelte' }],
	['local path', { path: '/private/screenshot.png' }],
	['data URL', { png: 'data:image/png;base64,' + blank }]
] as const;
it.each(invalid)('refuses %s before invoking Codex', async (_, patch) => {
	const screenshots = populated.map((shot, i) => (i === 2 ? { ...shot, ...patch } : shot));
	const { run, command } = setup(() => ({ ...trusted, 'tested screenshots': screenshots }));
	await expect(run()).rejects.toMatchObject({ code: 'E_UI_EYE_FACTS' });
	expect(command).not.toHaveBeenCalled();
});

it.each([
	{ 'judge-rows': rows.map((row) => ({ ...row, content: '[attached image 1]' })) },
	{ 'tested screenshots': populated.slice(0, -1) },
	{ 'tested screenshots': [...populated, populated[0]] },
	{ 'tested screenshots': [populated[1], ...populated.slice(1)] },
	{ 'visual fixture': { ...fixture, props: { title: 'private' } } },
	{ 'approved design': { ...design, sheetSha256: digest(responsivePng) } },
	{ 'approved design': { ...trusted['approved design'], responsiveSheetSha256: digest(png) } }
])('rejects incomplete or unbound evidence %#', async (patch) => {
	const { run, command } = setup(() => ({ ...trusted, ...patch }));
	await expect(run()).rejects.toMatchObject({ code: 'E_UI_EYE_FACTS' });
	expect(command).not.toHaveBeenCalled();
});
const supplied = { ...trusted, 'visual fixture': { ...fixture, props } };
it('rejects code-part without a trusted map before eye or provider access', async () => {
	const hook = vi.fn(() => trusted);
	const { run, seen, command, caller } = setup(hook, 'code-part');
	await expect(run(supplied)).rejects.toMatchObject({ code: 'E_UI_CODE_FACTS' });
	expect(hook).not.toHaveBeenCalled();
	expect(command).not.toHaveBeenCalled();
	expect(caller).not.toHaveBeenCalled();
	expect(seen).toEqual([]);
});
it('sends only the trusted code sheet and never binds eye fixtures in code-part', async () => {
	const hook = vi.fn(() => trusted);
	const { run, seen } = setup(hook, 'code-part', 'UIBuildFactory', bind);
	await expect(run(supplied)).resolves.toEqual({ 'ui-part-code': JSON.stringify(files) });
	expect(hook).not.toHaveBeenCalled();
	expect(seen).toHaveLength(1);
	expect(seen[0].images).toEqual([bind({})['approved design'].png]);
	expect(seen[0].input).not.toMatch(/private fixture|visualFixtureSha256|iVBOR|tested screenshots/);
});
it('never binds eye fixtures in test-part-and-eye-review of TestFactory', async () => {
	const hook = vi.fn(() => trusted);
	const { run, seen } = setup(hook, 'test-part-and-eye-review', 'TestFactory');
	await run(base);
	expect(hook).not.toHaveBeenCalled();
	expect(seen[0].images).toEqual([]);
});
it('preserves the original review without a host hook', async () => {
	const { run, seen } = setup();
	await run(base);
	expect(seen[0].images).toEqual([]);
	expect(seen[0].input).toContain('Review every judge row.');
	expect(seen[0].input).toContain('Generated candidate');
});
