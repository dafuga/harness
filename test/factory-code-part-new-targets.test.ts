import { uiTestRow, uiTestFiles } from './support/factories/uiCodeReply';
import { compile } from 'svelte/compiler';
import { createHash } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { withTempRepo } from './support/temporary';
import { project, code, path } from './support/uiNewTarget';
import {
	readUiVisualFixture,
	uiNewTargetContracts,
	uiVisualFixtureProps
} from '../src/commands/development-tooling/factory-command/factoryRunUiVisualFixture';
import { readRunSpec } from '../src/commands/development-tooling/factory-command/factoryRunLoad';
import {
	paidStepModel,
	runLedger
} from '../src/commands/development-tooling/factory-command/factoryRunModel';
import type { FactorySubscriptionRequest } from '../src/commands/development-tooling/factory-command/factoryRunModel.types';

const key = 'new target contracts';
const type = '{ agent: string; task: string; status: string }[]';
const field = { name: 'requests', type, optional: false };
const contract = { path, componentName: 'Inbox', props: [field] };
const row = uiTestRow(path, 'summary', 'd'.repeat(64));
const png =
	'iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAYAAAC09K7GAAAAJElEQVR4AQ3BsQ0AIBAAoSOxsrZ2/y31wT73IYTWCCG0RgihD0AnAXgSXrb1AAAAAElFTkSuQmCC';
const design = {
	name: 'Inbox',
	item: 'sample',
	planCommit: 'c'.repeat(40),
	planSha256: row.planSha256,
	png,
	sheetSha256: createHash('sha256').update(Buffer.from(png, 'base64')).digest('hex'),
	instructions: ['Display supplied data.']
};
const production = `<script lang="ts">let { requests = [] }: { requests: ${type} } = $props();</script>
<section data-part="summary">{#each requests as r}<p>{r.agent} {r.task} {r.status}</p>{:else}<p>Empty</p>{/each}</section>`;

function setup(
	contracts: unknown,
	patch: Record<string, unknown> = {},
	extra: { path: string; content: string }[] = []
) {
	const spec = readRunSpec(process.cwd(), 'UIBuildFactory');
	const step = spec.steps.find((s) => s.id === 'code-part')!;
	const caller = vi.fn(async (req: FactorySubscriptionRequest) => ({
		model: req.model,
		costUsd: 0,
		data: { files: [{ path, content: production }, ...extra] }
	}));
	const work = {
		'prepared-targets': [row],
		'judge-rows': patch['prepared-targets'] ?? [row],
		'wave-work': { order: ['summary'], [key]: 'FORGED', props: ['SAMPLE'] }
	};
	const call = paidStepModel(
		{
			spec,
			caller,
			ledger: runLedger(spec),
			tally: { modelCalls: 0, paidCalls: 0, costUsd: 0, actions: [] },
			uiCodeFacts: () => ({
				...work,
				'target APIs': [],
				'approved design': design,
				navigation: [],
				[key]: contracts,
				...patch
			})
		},
		step
	);
	const run = async () => {
		await call({ prompt: 'untrusted', facts: { ...work, [key]: 'FORGED' } });
		const { prompt, images } = caller.mock.calls[0][0];
		const [instructions, serialized] = prompt.split('\n\nFacts:\n');
		return { prompt, images, instructions, facts: JSON.parse(serialized) };
	};
	return { run, caller };
}

it('projects identical declarations from signed populated and empty samples with no production imports', () =>
	withTempRepo(async (repo) => {
		const { binding, pin, request, row } = project(repo);
		const prompts = [];
		for (const requests of [
			[{ agent: 'PRIVATE_AGENT', task: 'SECRET_TASK', status: 'INTERNAL_STATUS' }],
			[]
		]) {
			const hash = pin([{ path, contract: [field], props: { requests } }]);
			const visualFixture = readUiVisualFixture(repo.root, binding, hash);
			const declarations = uiNewTargetContracts(visualFixture, [row]);
			const { prompt, images, instructions, facts } = await setup(declarations, {
				'prepared-targets': [row],
				'approved design': {
					...design,
					planCommit: binding.planCommit,
					planSha256: binding.planSha256
				}
			}).run();
			expect(facts[key]).toEqual([contract]);
			expect(facts['target APIs']).toEqual([]);
			expect(images).toEqual([png]);
			expect(instructions).toMatch(/new target contracts/i);
			expect(instructions).toMatch(/no imports/i);
			expect(instructions).toContain('[]');
			expect(instructions).toContain('false');
			expect(prompt).not.toMatch(
				/PRIVATE_AGENT|SECRET_TASK|INTERNAL_STATUS|FORGED|SAMPLE|visual-fixture.json|build-approvals/
			);
			expect(
				uiVisualFixtureProps({ ...request, visualFixture, 'ui-part-code': code(production) })
			).toEqual({ requests });
			expect(() =>
				uiVisualFixtureProps({
					...request,
					visualFixture,
					'ui-part-code': code(production.replace('let {', 'import seed from "./fixture"; let {'))
				})
			).toThrow();
			prompts.push(prompt);
		}
		expect(prompts[1]).toBe(prompts[0]);
		const compiled = compile(production, { generate: 'client' }).js.code;
		expect(compiled).not.toMatch(
			/PRIVATE_AGENT|SECRET_TASK|INTERNAL_STATUS|visual-fixture|build-approvals/
		);
	}));

it('retains the declared order and normalized primitive and array types', async () => {
	const props = ['string', 'number', 'boolean', 'number[]', 'string[]', 'boolean[]', type].map(
		(type, i) => ({ name: 'data' + i, type, optional: false })
	);
	const rows = [{ ...contract, props }];
	expect((await setup(rows).run()).facts[key]).toEqual(rows);
});
it('leaves existing prompts alone when no new contracts are bound', async () => {
	const { prompt, facts } = await setup(undefined).run();
	expect(facts[key]).toBeUndefined();
	expect(prompt).not.toMatch(/FORGED|SAMPLE|new target contracts/);
});

it.each<[string, unknown]>([
	['wrong API', [{ ...contract, componentName: 'Elsewhere' }]],
	['duplicate', [contract, contract]],
	['unknown path', [{ ...contract, path: 'src/Other.svelte', componentName: 'Other' }]],
	['blob', [{ ...contract, blob: '1'.repeat(40) }]],
	['link', [{ ...contract, links: [] }]],
	['samples', [{ ...contract, values: ['REDACT'] }]],
	...[
		{ optional: true },
		{ name: 'onClick' },
		{ name: 'href' },
		{ type: 'Action[]' },
		{ type: '{ agent:string }[]' },
		{ type: 'string | number' },
		{ value: 'sample' }
	].map((p): [string, unknown] => [
		JSON.stringify(p),
		[{ ...contract, props: [{ ...field, ...p }] }]
	])
])('refuses invalid %s before the caller', async (_, rows) => {
	const { run, caller } = setup(rows);
	await expect(run()).rejects.toMatchObject({ code: 'E_UI_CODE_FACTS' });
	expect(caller).not.toHaveBeenCalled();
});
it.each([
	{ 'target APIs': [{ ...contract, blob: 'b'.repeat(40) }] },
	{ 'prepared-targets': [] },
	{ 'prepared-targets': [{ ...row, target: 'src/Other.svelte' }] },
	{ 'prepared-targets': [{ ...row, componentName: 'Another' }] },
	{ 'prepared-targets': [{ ...row, planSha256: 'a'.repeat(64) }] }
])('requires a new target in the exact prepared wave %#', async (patch) => {
	const { run, caller } = setup([contract], patch);
	await expect(run()).rejects.toMatchObject({ code: 'E_UI_CODE_FACTS' });
	expect(caller).not.toHaveBeenCalled();
});

it('keeps new declarations apart from existing targets and their navigation', async () => {
	const existing = {
		path: 'src/Original.svelte',
		componentName: 'Original',
		blob: 'b'.repeat(40),
		props: [{ name: 'count', type: 'number', optional: false }]
	};
	const navigation = [
		{
			path: existing.path,
			links: [{ label: 'Details', href: '/?page=details' }],
			callbacks: [],
			shellControls: []
		}
	];
	const { facts } = await setup(
		[contract],
		{
			'target APIs': [existing],
			navigation,
			'prepared-targets': [row, uiTestRow(existing.path, 'other', row.planSha256)]
		},
		uiTestFiles(existing.path, 'other').files
	).run();
	expect(facts[key]).toEqual([contract]);
	expect(facts['target APIs']).toEqual([existing]);
	expect(facts.navigation).toEqual(navigation);
});
