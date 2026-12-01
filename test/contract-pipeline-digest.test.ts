import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { buildContractsDigest } from '../scripts/contract-pipeline/contractsDigest';
import type { Draft } from '../scripts/contract-pipeline/pipeline.types';

const COMMIT = '5efe18ec8ac7fd77fc2564f57981d0e453746199';

function sampleDraft(id: string, overrides: Partial<Draft> = {}): Draft {
	return {
		contract: {
			responsibility: `Handles ${id} logic cleanly in one sentence.`,
			inputs: [{ name: 'input', type: 'string', required: true, description: 'input value' }],
			outputs: [{ name: 'result', type: 'boolean', required: true, description: 'outcome' }],
			errors: [{ name: 'RangeError', type: 'Error', description: 'invalid input' }]
		},
		provides: [
			{
				name: 'run' + id.replace(/[^a-zA-Z0-9]/g, ''),
				parameters: [{ name: 'input', type: 'string' }],
				returns: 'boolean',
				events: []
			}
		],
		uses: [],
		states: [{ id: 'ready', description: 'Ready state' }],
		rules: ['Must validate input'],
		exampleTests: [
			{
				title: 'validates input',
				state: 'ready',
				caseId: 'valid-input',
				arrange: 'valid string',
				assert: 'returns true',
				evidence: { lane: 'node', values: [true], throws: null }
			},
			{
				title: 'renders error state',
				state: 'ready',
				caseId: 'render-err',
				arrange: 'rejected promise',
				assert: 'shows error banner',
				evidence: { lane: 'browser', values: ['failed'], throws: null }
			}
		],
		requests: [],
		...overrides
	};
}

async function createBatchFixture(
	units: string[],
	drafts: Record<string, Draft>,
	deps: Record<string, Array<{ owner: string; interface: string; need: string }>> = {},
	connections: Record<string, Draft['provides']> = {}
) {
	const dir = await mkdtemp(join(tmpdir(), 'harness-digest-'));
	await mkdir(join(dir, 'drafts'), { recursive: true });
	await writeFile(
		join(dir, 'run.json'),
		JSON.stringify({ item: 'rjvwpp', sourceCommit: COMMIT, units }, null, 2)
	);
	await writeFile(
		join(dir, 'module-map.json'),
		JSON.stringify(
			{
				sourceCommit: COMMIT,
				modules: units.map((id) => ({
					id,
					responsibility: drafts[id].contract.responsibility,
					dependencies: deps[id] ?? [],
					files: [`src/${id}.ts`]
				})),
				externals: []
			},
			null,
			2
		)
	);
	await writeFile(join(dir, 'connections.1.json'), JSON.stringify(connections, null, 2));
	for (const id of units) {
		await writeFile(join(dir, 'drafts', `2.${id}.json`), JSON.stringify(drafts[id], null, 2));
	}
	return dir;
}

it('renders a minimal digest with mappings, mismatches, rows, lanes, and token count', async () => {
	const ownerDraft = sampleDraft('core.owner');
	const consumerDraft = sampleDraft('app.consumer', {
		uses: [
			{
				owner: 'core.owner',
				shape: {
					name: 'runcoreowner',
					parameters: [{ name: 'input', type: 'number' }],
					returns: 'boolean',
					events: []
				}
			}
		]
	});
	const dir = await createBatchFixture(
		['core.owner', 'app.consumer'],
		{ 'core.owner': ownerDraft, 'app.consumer': consumerDraft },
		{
			'app.consumer': [
				{ owner: 'core.owner', interface: 'runcoreowner', need: 'calls owner' },
				{ owner: 'core.owner', interface: 'missingFn', need: 'missing export' }
			]
		},
		{ 'core.owner': ownerDraft.provides }
	);
	try {
		const digest = await buildContractsDigest(dir);
		expect(digest.moduleCount).toBe(2);
		expect(digest.mappingCount).toBe(2);
		expect(digest.tokenCount).toBeGreaterThan(20);
		expect(digest.text).toContain('## core.owner');
		expect(digest.text).toContain('## app.consumer');
		expect(digest.text).toContain('valid-input [node]');
		expect(digest.text).toContain('render-err [browser]');
		expect(digest.text).toContain('[SHAPE MISMATCH');
		expect(digest.text).toContain('[MISSING SHAPE]');
		expect(digest.contractHashes['core.owner']).toHaveLength(64);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

it('sizes a 100-module batch comfortably inside one Opus 200k context', async () => {
	const units = Array.from({ length: 100 }, (_, i) => `pkg.mod.unit-${i + 1}`);
	const drafts: Record<string, Draft> = {};
	for (const id of units) drafts[id] = sampleDraft(id);
	const dir = await createBatchFixture(units, drafts);
	try {
		const digest = await buildContractsDigest(dir);
		expect(digest.moduleCount).toBe(100);
		expect(digest.tokenCount).toBeLessThan(60_000);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

it('filters to a subset of units and rejects unknown unit IDs', async () => {
	const dir = await createBatchFixture(['pkg.a', 'pkg.b'], {
		'pkg.a': sampleDraft('pkg.a'),
		'pkg.b': sampleDraft('pkg.b')
	});
	try {
		const subset = await buildContractsDigest(dir, ['pkg.b']);
		expect(subset.moduleCount).toBe(1);
		expect(subset.text).toContain('## pkg.b');
		expect(subset.text).not.toContain('## pkg.a');
		await expect(buildContractsDigest(dir, ['pkg.unknown'])).rejects.toThrow('Unknown unit IDs');
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});
