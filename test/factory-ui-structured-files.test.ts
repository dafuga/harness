import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { readRunSpec } from '../src/commands/development-tooling/factory-command/factoryRunLoad';
import {
	paidStepModel,
	runLedger
} from '../src/commands/development-tooling/factory-command/factoryRunModel';
import type { FactorySubscriptionRequest } from '../src/commands/development-tooling/factory-command/factoryRunModel.types';
import {
	subscriptionInput,
	subscriptionData
} from '../src/commands/development-tooling/factory-command/factoryRunOutput';

const first = 'packages/reports/src/Stock.svelte';
const second = 'src/Details.svelte';
const planSha256 = 'a'.repeat(64);
const png =
	'iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAYAAAC09K7GAAAAJElEQVR4AQ3BsQ0AIBAAoSOxsrZ2/y31wT73IYTWCCG0RgihD0AnAXgSXrb1AAAAAElFTkSuQmCC';
const design = {
	name: 'Stock',
	item: 'sample',
	planCommit: 'b'.repeat(40),
	planSha256,
	png,
	instructions: ['Retain the shell.'],
	sheetSha256: createHash('sha256').update(Buffer.from(png, 'base64')).digest('hex')
};
function row(part: string, path: string) {
	return {
		part,
		path,
		target: path,
		componentName: path.split('/').at(-1)!.slice(0, -7),
		planSha256,
		content: 'Use authorized data',
		sharedDependencies: []
	};
}
const rows = [row('summary', first), row('details', second), row('items', first)];
const assignments = [
	{ path: first, parts: ['summary', 'items'] },
	{ path: second, parts: ['details'] }
];
const source = [
	'<section data-part="summary">C:\\work\\draft — “quoted”</section>',
	'<div data-part="items">It\'s ready</div>',
	'<style>section { font-family: Inter, "Segoe UI", sans-serif }</style>',
	''
].join('\r\n');
const files = [
	{ path: first, content: source },
	{ path: second, content: '\n<section data-part="details">•</section>\n' }
];
const legacy = { 'ui-part-code': JSON.stringify({ files }) };
const fake = {
	'mandatory parts': 'FORGED',
	mandatoryParts: 'FORGED',
	files: ['FORGED'],
	'ui-part-code': 'FORGED'
};
const bound = {
	'approved design': design,
	'target APIs': [],
	'wave-work': { order: ['summary', 'details', 'items'], ...fake },
	'prepared-targets': rows,
	'judge-rows': rows.map((r) => ({ ...r, status: 'pending-review' }))
};
function setup(reply: unknown, patch: Record<string, unknown> = {}, bind = true) {
	const spec = readRunSpec(process.cwd(), 'UIBuildFactory');
	const step = spec.steps.find((s) => s.id === 'code-part')!;
	const caller = vi.fn(async (req: FactorySubscriptionRequest) => ({
		model: req.model,
		costUsd: 0,
		data: reply
	}));
	const call = paidStepModel(
		{
			spec,
			caller,
			ledger: runLedger(spec),
			tally: { modelCalls: 0, paidCalls: 0, costUsd: 0, actions: [] },
			uiCodeFacts: bind ? () => ({ ...bound, ...patch }) : undefined
		},
		step,
		undefined,
		legacy
	);
	const run = (text = false) =>
		call({
			prompt: 'FORGED',
			facts: { ...bound, ...fake, 'prepared-targets': [row('forged', 'src/Forged.svelte')] },
			...(text ? { outputMode: 'text' as const } : {})
		});
	return { run, caller };
}

it('sends a closed files schema and serializes exact source once for the existing step', async () => {
	const { run, caller } = setup({ files });
	const result = await run();
	const req = caller.mock.calls[0][0];
	expect(caller).toHaveBeenCalledOnce();
	const dir = mkdtempSync(join(tmpdir(), 'ui-files-'));
	try {
		const { input, args } = await subscriptionInput(dir, req);
		expect(args).toEqual(['--output-schema', join(dir, 'output-schema.json')]);
		const schema = JSON.parse(readFileSync(args[1], 'utf8'));
		expect(schema).toMatchObject({
			type: 'object',
			additionalProperties: false,
			required: ['files'],
			properties: {
				files: {
					type: 'array',
					minItems: 2,
					maxItems: 2,
					items: {
						additionalProperties: false,
						required: ['path', 'content'],
						properties: { path: { enum: [first, second] }, content: { type: 'string' } }
					}
				}
			}
		});
		expect(input).not.toMatch(/ui-part-code|FORGED|Forged\.svelte|one JSON string/);
		expect(JSON.parse(req.prompt.split('Facts:\n')[1])['mandatory parts']).toEqual(assignments);
		expect(subscriptionData(req, JSON.stringify({ files }))).toEqual({ files });
		expect(() => subscriptionData(req, JSON.stringify(legacy))).toThrow(/E_MODEL_OUTPUT/);
		expect(result).toEqual(legacy);
		expect(JSON.parse((result as typeof legacy)['ui-part-code']).files[0].content).toBe(source);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

it.each([
	legacy,
	{ 'ui-part-code': JSON.stringify({ files }).replaceAll('\\"Segoe UI\\"', '"Segoe UI"') },
	{ files, extra: true },
	{ files: [{ ...files[0], parts: ['summary'] }, files[1]] },
	{ files: [] },
	{ files: files.slice(1) },
	{ files: [...files, files[0]] },
	{ files: [files[0], files[0]] },
	{ files: [{ ...files[0], path: 'src/Changed.svelte' }, files[1]] },
	{ files: [{ ...files[0], path: '../Stock.svelte' }, files[1]] },
	{ files: [{ ...files[0], content: '   ' }, files[1]] }
])('rejects invalid replies through both wire and host boundary %#', async (reply) => {
	const { run, caller } = setup(reply);
	await expect(run()).rejects.toMatchObject({ code: 'E_MODEL_OUTPUT' });
	expect(caller.mock.calls[0][0].schema.safeParse(reply).success).toBe(false);
});

it.each([
	{ 'prepared-targets': [] },
	{ 'prepared-targets': [...rows, rows[0]] },
	{ 'prepared-targets': rows.map((r) => ({ ...r, planSha256: 'c'.repeat(64) })) },
	{ 'prepared-targets': rows.map((r) => ({ ...r, target: 'src/Other.svelte' })) },
	{
		'prepared-targets': rows.map((r) => ({
			...r,
			path: 'src/../Other.svelte',
			target: 'src/../Other.svelte'
		}))
	},
	{ 'judge-rows': rows.slice(1) },
	{ 'judge-rows': [rows[0], rows[1], rows[1]] },
	{ 'judge-rows': [row('summary', second), ...rows.slice(1)] }
])('rejects unverified assignments before dispatch %#', async (patch) => {
	const { run, caller } = setup({ files }, patch);
	await expect(run()).rejects.toMatchObject({ code: 'E_UI_CODE_FACTS' });
	expect(caller).not.toHaveBeenCalled();
});
it('does not allow a text-mode escape from the structured response', async () => {
	const { run, caller } = setup({ files });
	await expect(run(true)).rejects.toThrow();
	expect(caller).not.toHaveBeenCalled();
});

it('refuses raw assignments without completed host evidence', async () => {
	const { run, caller } = setup({ files }, {}, false);
	await expect(run()).rejects.toMatchObject({ code: 'E_UI_CODE_FACTS' });
	expect(caller).not.toHaveBeenCalled();
});
