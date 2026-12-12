import { uiTestRow, uiTestFiles, unboundProjection } from './support/factories/uiCodeReply';
import { createHash } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import {
	paidStepModel,
	runLedger
} from '../src/commands/development-tooling/factory-command/factoryRunModel';
import type { FactorySubscriptionRequest } from '../src/commands/development-tooling/factory-command/factoryRunModel.types';
import { readRunSpec } from '../src/commands/development-tooling/factory-command/factoryRunLoad';

const png =
	'iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAYAAAC09K7GAAAAJElEQVR4AQ3BsQ0AIBAAoSOxsrZ2/y31wT73IYTWCCG0RgihD0AnAXgSXrb1AAAAAElFTkSuQmCC';
const responsivePng =
	'iVBORw0KGgoAAAANSUhEUgAAAAUAAAADCAYAAABbNsX4AAAAFUlEQVR4AWNkBQIGNMDEgAUwMWABAAW2ABppKEhQAAAAAElFTkSuQmCC';
const digest = (data: string) =>
	createHash('sha256').update(Buffer.from(data, 'base64')).digest('hex');
const design = {
	name: 'Inventory',
	item: 'sample',
	planCommit: 'c'.repeat(40),
	planSha256: 'd'.repeat(64),
	png,
	sheetSha256: digest(png),
	responsivePng,
	responsiveSheetSha256: digest(responsivePng),
	instructions: ['Use the existing application shell.']
};
const path = 'packages/reports/src/Inventory.svelte';
const base = {
	path,
	componentName: 'Inventory',
	blob: 'b'.repeat(40),
	props: [
		{ name: 'scope', type: 'HubScope', optional: false },
		{ name: 'tiles', type: 'Entry[]', optional: false },
		{ name: 'summary', type: 'Snippet', optional: true }
	]
};
const typeImports = [
	{ name: 'Entry', imported: 'Tile', from: './tiles.types' },
	{ name: 'HubScope', from: '$reports/lib/projects-sessions/hub-home/hubScope.types' },
	{ name: 'Snippet', from: 'svelte' }
];
const fields = [
	{ name: 'id', type: 'string', optional: false },
	{ name: 'label', type: 'string', optional: false },
	{ name: 'work', type: 'number', optional: false },
	{ name: 'personal', type: 'number', optional: false }
];
const entry = { name: 'Entry', fields };
const scope = { name: 'HubScope', values: ['work', 'personal', 'both'] };
const target = { ...base, typeImports, typeShapes: [entry, scope] };
const work = {
	'wave-work': { order: ['List'] },
	'prepared-targets': [uiTestRow(path, 'List', design.planSha256)],
	'judge-rows': [uiTestRow(path, 'List', design.planSha256)]
};

const raw = {
	...work,
	'target APIs': [{ ...target, source: 'FORGED' }],
	typeShapes: [entry],
	typeImports,
	'visual fixture': { props: 'FIXTURE_ONLY' }
};
function setup(api: unknown, bind = true) {
	const spec = readRunSpec(process.cwd(), 'UIBuildFactory');
	const step = spec.steps.find((s) => s.id === 'code-part')!;
	const caller = vi.fn(async (request: FactorySubscriptionRequest) => ({
		model: request.model,
		costUsd: 0,
		data: uiTestFiles(path, 'List')
	}));
	const uiCodeFacts = vi.fn(() => ({
		...work,
		'wave-work': {
			...work['wave-work'],
			props: ['FIXTURE_ONLY'],
			visualFixture: { props: 'FIXTURE_ONLY' }
		},
		'prepared-targets': [
			{
				...work['prepared-targets'][0],
				source: 'RAW_PRIVATE_SOURCE',
				props: { title: 'FIXTURE_ONLY' }
			}
		],
		'approved design': design,
		'target APIs': [api],
		'visual fixture': { props: { tiles: 'FIXTURE_ONLY' } },
		source: 'RAW_PRIVATE_SOURCE'
	}));
	const call = paidStepModel(
		{
			spec,
			ledger: runLedger(spec),
			caller,
			uiCodeFacts: bind ? uiCodeFacts : undefined,
			tally: { modelCalls: 0, paidCalls: 0, costUsd: 0, actions: [] }
		},
		step
	);
	const run = async () => {
		const result = call({ prompt: 'untrusted', facts: raw });
		if (!bind) {
			await expect(result).rejects.toMatchObject({ code: 'E_UI_CODE_FACTS' });
			expect(caller).not.toHaveBeenCalled();
			return { ...unboundProjection(raw), images: undefined };
		}
		await result;
		const { images, prompt } = caller.mock.calls[0][0];
		const [instructions, json] = prompt.split('\n\nFacts:\n');
		return { images, prompt, instructions, facts: JSON.parse(json) };
	};
	return { run, caller, uiCodeFacts };
}

it('delivers ordered field and union contracts with exact local aliases and both design attachments', async () => {
	const { run, uiCodeFacts } = setup(target);
	const { images, prompt, facts } = await run();
	expect(uiCodeFacts).toHaveBeenCalledOnce();
	expect(images).toEqual([png, responsivePng]);
	expect(facts).toEqual({
		...work,
		'mandatory parts': [{ path, parts: ['List'] }],
		'target APIs': [target],
		'approved design': {
			...design,
			png: '[attached image 1]',
			responsivePng: '[attached image 2]'
		}
	});
	expect(prompt).not.toMatch(/FORGED|RAW_PRIVATE_SOURCE|FIXTURE_ONLY|iVBOR|visual fixture/);
});

it('limits collection keys and field reads to the contract and keeps shell controls outside the part', async () => {
	const { instructions } = await setup(base).run();
	for (const rule of [
		/typeShapes/,
		/typeImports/,
		/import type/,
		/specifier/,
		/alias/,
		/only (?:the )?declared fields/i,
		/each.*key/i,
		/runtime imports/i,
		/fixture props/i,
		/shell.*scope (control|switch)/i,
		/do not duplicate/i
	])
		expect(instructions).toMatch(rule);
	expect(instructions).not.toMatch(/HubDashboardTile|HubScope|Inventory|tiles\.types/);
});

it('allows imported external types without a local shape and local shapes without imports', async () => {
	for (const api of [
		{ ...base, typeImports: [typeImports[2]] },
		{ ...base, typeShapes: [entry] }
	]) {
		const { facts } = await setup(api).run();
		expect(facts['target APIs']).toEqual([api]);
	}
});

it('never gives command-supplied shapes or fixtures authority without the host hook', async () => {
	const { run, uiCodeFacts } = setup(target, false);
	const { facts, images } = await run();
	expect(uiCodeFacts).not.toHaveBeenCalled();
	expect(images).toBeUndefined();
	expect(facts).toEqual(work);
});

it.each([
	'./types',
	'../../lib/area.types.ts',
	'./model.d.ts',
	'$lib/types',
	'$shared/items.types',
	'$desktop/items.types'
])('retains the original pinned declaration specifier %s', async (from) => {
	const api = {
		...base,
		path: 'packages/reports/src/components/panels/Inventory.svelte',
		typeImports: [{ ...typeImports[0], from }]
	};
	const { facts } = await setup(api).run();
	expect(facts['target APIs']).toEqual([api]);
});

it.each([
	{ typeImports: [{ ...typeImports[0], from: '$reports/../outside.types' }] },
	{ typeImports: [{ ...typeImports[0], from: './runtime.ts' }] },
	{ typeImports: [{ ...typeImports[0], from: 'svelte' }] },
	{ typeShapes: [{ ...entry, fields: [...fields, fields[0]] }] },
	{ typeShapes: [{ ...scope, values: ['both', 'both'] }] },
	{ typeImports: [{ ...typeImports[0], imported: 'Entry' }] },
	{ typeImports: [{ ...typeImports[0], imported: '' }] },
	{ typeImports: [{ ...typeImports[0], imported: 'Tile as Entry' }] },
	{ typeImports: [{ ...typeImports[0], from: '/Users/private/secret.ts' }] },
	{ typeImports: [{ ...typeImports[0], from: '../../../../private/secret.ts' }] },
	{ typeImports: [{ ...typeImports[0], from: 'file:///tmp/fixture.ts' }] },
	{ typeImports: [{ ...typeImports[0], from: './tiles.types', source: 'RAW_PRIVATE_SOURCE' }] },
	{ typeShapes: [{ ...entry, values: ['wrong'] }] },
	{ typeShapes: [{ ...entry, fields: [{ ...fields[0], optional: 'yes' }] }] },
	{ typeShapes: [{ ...entry, fields: [{ ...fields[0], value: 'FIXTURE_ONLY' }] }] },
	{ typeShapes: [{ ...scope, values: [1] }] },
	{ typeShapes: [{ ...scope, values: [] }] },
	{ typeShapes: [{ ...scope, source: 'RAW_PRIVATE_SOURCE' }] },
	{ typeShapes: [{ ...scope, props: { tiles: [] } }] },
	{ path: '/Users/private/secret.svelte' }
])('refuses malformed or private contract metadata before the caller %#', async (patch) => {
	const { run, caller } = setup({ ...target, ...patch });
	await expect(run()).rejects.toMatchObject({ code: 'E_UI_CODE_FACTS' });
	expect(caller).not.toHaveBeenCalled();
});
