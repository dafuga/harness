import { afterEach, expect, test, vi } from 'vitest';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { factoryRepos, git } from './support/factories/factoryDesignRepo';
import { fakeBrowser } from './support/factories/uiBuildEye';
import { assertFeedback, build, facts, path, ref, valid } from './support/factories/uiBuildRepair';

const { grants, launch } = vi.hoisted(() => ({ grants: [] as unknown[], launch: vi.fn() }));
vi.mock('../src/commands/development-tooling/factory-command/factoryUiNavigationContracts', () => ({
	navigationContracts: grants
}));
vi.mock('node:os', async (original) => ({
	...(await original<object>()),
	hostname: () => 'harbor-mbp-2.local'
}));
vi.mock('../src/services/planning-collaboration/design-canvas-service/loadChromium', () => ({
	loadChromium: async () => ({ launch })
}));

const repos = factoryRepos();
const original = process.cwd();
const exitCode = process.exitCode;
const review = 'test-part-and-eye-review';
const markup = valid.slice(valid.indexOf('<section'));
const pinned = `<script lang="ts">let {entries}: {
  entries: {sku:string; amount:number; note?:string}[]
} = $props();</script><section>PRIVATE_SOURCE</section>`;
const alias =
	`<script lang="ts">
type Line = { note? : string, amount: number, sku: string };
let { entries = [] }: { entries: Line[] } = $props();
</script>` + markup;

afterEach(() => {
	process.chdir(original);
	process.exitCode = exitCode;
	grants.length = 0;
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
	repos.cleanup();
});

// Intercept only the verified blob read after generation. All other Git operations stay local.
function fault(root: string, kind: string) {
	const oid = git(root, 'hash-object', path);
	const stub = `#!/bin/sh
if [ -f "fake-bin/prompt0" ] && [ "$4" = cat-file ] && [ "$5" = blob ] && [ "$6" = "${oid}" ]; then
 echo hit >> "read-fault"
 ${kind === 'pin' ? 'echo "<section>WRONG_BYTES</section>"; exit 0' : 'exit 1'}
fi
exec /usr/bin/git "$@"
`;
	writeFileSync(join(root, 'fake-bin/git'), stub, { mode: 0o700 });
}

async function run(candidates: string[], kind = '') {
	const root = repos.make('ui-api-repair-');
	launch.mockReset().mockImplementation(fakeBrowser);
	const result = await build(root, grants, candidates, {
		prepare(dir) {
			writeFileSync(join(dir, path), pinned);
			if (kind) fault(dir, kind);
		}
	});
	const { receipt, prompts } = result;
	expect(facts(prompts[0])).not.toHaveProperty('candidate feedback');
	expect(prompts.join('')).not.toMatch(/PRIVATE_SOURCE|PRIVATE_PROP|FORGED|WRONG_BYTES/);
	const tip = git(root, 'rev-parse', ref);
	expect(git(root, '--git-dir=origin.git', 'rev-parse', ref)).toBe(tip);
	if (receipt.status === 'failed') {
		expect(process.exitCode).toBe(1);
		expect(git(root, 'rev-parse', tip + '^')).toBe(result.planCommit);
		expect(git(root, 'diff', '--name-only', result.planCommit, tip)).toBe('build.json');
		expect(launch).not.toHaveBeenCalled();
	} else {
		expect(receipt).not.toHaveProperty('stoppedAt');
		expect(git(root, '--git-dir=origin.git', 'show', tip + ':' + path)).toBe(alias);
		expect(launch).toHaveBeenCalledTimes(2);
	}
	return result;
}

test('reordered local record alias passes the pinned API on the first attempt', async () => {
	const { receipt, calls, prompts } = await run([alias]);
	expect(receipt.status).toBe('passed');
	expect(calls).toEqual(['files', 'part-review-result', 'test-factory-result']);
	expect(receipt.steps.filter((s) => s.status === 'failed')).toEqual([]);
	const instructions = prompts[0].split('Facts:\n')[0];
	expect(instructions).toContain(
		'Verbatim props for ' +
			path +
			'\n' +
			'let { entries = [] }: { entries: { sku: string; amount: number; note?: string }[] } = $props();'
	);
	expect(instructions).toContain('Required data-sveltekit-reload on Orders');
	expect(facts(prompts[0])['target APIs'][0].props).toEqual([
		{ name: 'entries', type: '{ sku: string; amount: number; note?: string }[]', optional: false }
	]);
}, 20000);

const typeMismatch = { stage: 'api', path, prop: 'entries', reason: 'prop type mismatch' };
const extra = (optional: boolean) =>
	alias
		.replace('entries = []', 'entries = [], PRIVATE_PROP = 0')
		.replace(
			'entries: Line[]',
			'entries: Line[]; PRIVATE_PROP' + (optional ? '?' : '') + ': number'
		);

test.each([
	['changed member', alias.replace('amount: number', 'amount: string'), typeMismatch],
	['omitted member', alias.replace('note? : string,', ''), typeMismatch],
	[
		'added member',
		alias.replace('sku: string', 'sku: string; PRIVATE_PROP?: number'),
		typeMismatch
	],
	['nested optionality', alias.replace('note?', 'note'), typeMismatch],
	[
		'top-level optionality',
		alias.replace('entries: Line', 'entries?: Line'),
		{ ...typeMismatch, reason: 'prop optionality mismatch' }
	],
	['extra required', extra(false), { stage: 'api', path, reason: 'unexpected required prop' }],
	['extra optional', extra(true), { stage: 'api', path, reason: 'unexpected optional prop' }]
] as const)(
	'one bounded API repair for %s',
	async (_, invalid, feedback) => {
		const { receipt, prompts, calls } = await run([invalid, alias]);
		expect(receipt.status).toBe('passed');
		expect(calls).toEqual(['files', 'files', 'part-review-result', 'test-factory-result']);
		assertFeedback(prompts, feedback);
		const gates = receipt.steps.filter((s) => s.stepId === review);
		expect(gates).toMatchObject([
			{
				status: 'failed',
				errorCode: 'PART_REVIEW_FAILED',
				candidateAttempt: 1,
				repairFeedback: feedback,
				repaired: true,
				modelCalls: 0
			},
			{ status: 'passed', candidateAttempt: 2, modelCalls: 1 }
		]);
		expect(gates[0]).toHaveProperty('repairFeedback', feedback);
	},
	20000
);

test.each(['reader', 'pin'])(
	'post-generation %s failure is terminal without repair',
	async (kind) => {
		const { receipt, calls } = await run([alias, alias], kind);
		expect(existsSync('read-fault')).toBe(true);
		expect(calls).toEqual(['files']);
		expect(receipt).toMatchObject({ status: 'failed', stoppedAt: review, modelCalls: 1 });
		const failed = receipt.steps.filter((s) => s.status === 'failed');
		expect(failed).toMatchObject([{ errorCode: 'INVALID_BUILD_REQUEST', candidateAttempt: 1 }]);
		expect(failed[0]).not.toHaveProperty('repairFeedback');
	},
	15000
);

test.each([
	[
		'unverified import',
		alias.replace(
			'type Line = { note? : string, amount: number, sku: string };',
			'import type { Line } from "./unverified";'
		)
	],
	['missing default', alias.replace('entries = []', 'entries')],
	['computed default', alias.replace('entries = []', 'entries = makeEntries()')]
])(
	'%s is terminal before rendering or repair',
	async (_, source) => {
		const { receipt, calls } = await run([source, alias]);
		expect(calls).toEqual(['files']);
		expect(receipt).toMatchObject({ status: 'failed', stoppedAt: review, modelCalls: 1 });
		const failed = receipt.steps.filter((s) => s.status === 'failed');
		expect(failed).toMatchObject([{ errorCode: 'INVALID_BUILD_REQUEST' }]);
		expect(failed[0]).not.toHaveProperty('repairFeedback');
	},
	15000
);
