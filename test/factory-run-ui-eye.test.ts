import { uiTestBinding, uiTestFiles, uiTestRow } from './support/factories/uiCodeReply';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { afterEach, expect, it, vi } from 'vitest';
import { BoundedCommandAdapter } from '../src/adapters/execution-runtimes/BoundedCommandAdapter';
import { readRunSpec } from '../src/commands/development-tooling/factory-command/factoryRunLoad';
import {
	liveModelCaller,
	paidStepModel,
	runLedger
} from '../src/commands/development-tooling/factory-command/factoryRunModel';

const digest = (png: string) =>
	createHash('sha256').update(Buffer.from(png, 'base64')).digest('hex');
function render(width: number, height: number, shade: number) {
	const image = new PNG({ width, height });
	image.data.fill(255);
	for (let i = 0; i < width * height * 2; i += 4) image.data[i] = shade;
	return PNG.sync.write(image, { filterType: 0, deflateLevel: 1 }).toString('base64');
}
const png = render(4, 4, 1);
const responsivePng = render(5, 6, 2);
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
	const sizes = populated
		? [
				[1440, 900],
				[768, 1024],
				[390, 844]
			]
		: [
				[1440, 844],
				[390, 844]
			];
	return rows.flatMap((row, i) =>
		sizes.map(([width, height], j) => {
			const png = render(width, height, i * 10 + j);
			return {
				...row,
				width,
				height,
				png,
				sha256: digest(png),
				state: populated ? 'populated' : 'unpopulated'
			};
		})
	);
}
const populated = shots(true);
const unpopulated = shots(false);
const trusted = {
	...base,
	'approved design': { ...design, responsivePng, responsiveSheetSha256: digest(responsivePng) },
	'tested screenshots': populated,
	'visual fixture': fixture
};
const raw = { ...base, 'ui-part-code': 'spoof', 'tested screenshots': [{ png: 'forged' }] };
const reply = { 'part-review-result': { passed: false } };
afterEach(() => {
	vi.restoreAllMocks();
});

const bind = uiTestBinding([uiTestRow(rows[0].target, rows[0].part, design.planSha256)]);
const files = uiTestFiles(rows[0].target, rows[0].part);
function setup(
	uiEyeFacts?: (facts: Record<string, unknown>) => Record<string, unknown>,
	id = 'test-part-and-eye-review',
	name = 'UIBuildFactory'
) {
	const code = id === 'code-part';
	const uiCodeFacts = code ? bind : undefined;
	const answer = JSON.stringify(code ? files : reply);
	const spec = { ...readRunSpec(process.cwd(), 'UIBuildFactory'), name };
	const seen: { input: string; paths: string[]; images: string[] }[] = [];
	const command = vi
		.spyOn(BoundedCommandAdapter.prototype, 'run')
		.mockImplementation(async (_, args = [], opts = {}) => {
			const login = args.join(' ') === 'login status';
			if (!login) {
				const paths = args.flatMap((arg, i) => (arg === '-i' ? [args[i + 1]] : []));
				seen.push({
					input: String(opts.input),
					paths,
					images: paths.map((file) => readFileSync(file, 'base64'))
				});
			}
			return {
				code: 0,
				stderr: '',
				stdout: Buffer.from(login ? 'Logged in using ChatGPT' : answer)
			};
		});
	const ledger = runLedger(spec);
	const caller = liveModelCaller(process.cwd());
	const tally = { modelCalls: 0, paidCalls: 0, costUsd: 0, actions: [] };
	const ctx = { spec, uiEyeFacts, uiCodeFacts, ledger, caller, tally };
	const outputs = [code ? 'ui-part-code' : 'part-review-result'];
	const call = paidStepModel(ctx, { id, outputs }, undefined, code ? undefined : reply);
	const run = (facts: Record<string, unknown> = raw) =>
		call({ prompt: 'Review every judge row.', facts });
	return { run, seen, command };
}

it('attaches both approved images then one populated set per part to the actual subscription command', async () => {
	const hook = vi.fn(() => ({
		...trusted,
		'module-test-result': {
			...base['module-test-result'],
			paths: ['/temp/local'],
			source: 'secret source'
		},
		'judge-rows': rows.map((row) => ({ ...row, props: { title: 'private fixture' } })),
		'raw source': 'secret source',
		props: { title: 'private fixture' }
	}));
	const { run, seen } = setup(hook);
	await expect(run()).resolves.toEqual(reply);
	expect(hook).toHaveBeenCalledExactlyOnceWith(raw);
	const { images, paths, input } = seen[0];
	expect(images).toEqual([png, responsivePng, ...populated.map((shot) => shot.png)]);
	expect(input).toContain('R1: 1440px=#3, 768px=#4, 390px=#5');
	expect(input).toContain('R2: 1440px=#6, 768px=#7, 390px=#8');
	expect(paths.some((path) => existsSync(path))).toBe(false);
	expect(input).not.toMatch(/iVBOR|spoof|forged|private fixture|secret source|local|data:image/);
	for (const check of [/reject.*empty/i, /populated/i]) expect(input).toMatch(check);
	const facts = JSON.parse(input.split('Facts:\n')[1].split('\n\nReturn only JSON')[0]);
	expect(facts).toEqual({
		...trusted,
		'review checks': rows.map((row) => ({ ...row, checkIds: expect.any(Array) })),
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

it.each([
	['code-part', 'UIBuildFactory'],
	['test-part-and-eye-review', 'TestFactory']
])('never binds eye fixtures in %s of %s', async (id, name) => {
	const hook = vi.fn(() => trusted);
	const { run, seen } = setup(hook, id, name);
	const props = { title: 'private fixture' };
	const supplied = { ...trusted, 'visual fixture': { ...fixture, props } };
	await run(id === 'code-part' ? supplied : base);
	expect(hook).not.toHaveBeenCalled();
	const expected = id === 'code-part' ? [bind({})['approved design'].png] : [];
	expect(seen[0].images).toEqual(expected);
	if (id === 'code-part')
		expect(seen[0].input).not.toMatch(/private fixture|visualFixtureSha256|iVBOR/);
});

it('preserves the original review without a host hook', async () => {
	const { run, seen } = setup();
	await run(base);
	expect(seen[0].images).toEqual([]);
	expect(seen[0].input).toContain('Review every judge row.');
	expect(seen[0].input).toContain('Generated candidate');
});
