import { chmodSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createConnection } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import {
	exactOfferSocket,
	offerExactCheck,
	readProtocolLine
} from '../scripts/shared-checks/checkExactOffer';
import { allowsWorkerPlan } from '../scripts/shared-checks/checkScheduling';
import { fixture, git, holdCheckWorker, submit } from './shared-checks.fixture';

const scripts = new URL('../scripts/shared-checks/', import.meta.url);

test.each(['matching', 'wrong tree'] as const)(
	'independent exact candidates use the second worker only for a %s receipt',
	async (receipt) => {
		const interlock = receipt === 'matching';
		const inputs = fixture({ browser: interlock });
		const { repo, folder, home } = inputs;
		try {
			const { base, first, second } = exactCandidates(repo, folder, interlock);
			const worker = holdCheckWorker(inputs);
			installFixturePeer(repo, folder, home, !interlock);
			const firstQueued = expect.poll(() => queued(home), { timeout: 5_000 }).toBe(1);
			const complete = Promise.all([
				submit(inputs, first, 'first1', { exact: true }),
				Promise.resolve(firstQueued).then(() => submit(inputs, second, 'second2', { exact: true }))
			]);
			const settled = Promise.allSettled([complete]);
			try {
				try {
					await expect.poll(() => queued(home), { timeout: 10_000 }).toBe(2);
				} finally {
					worker();
				}
				const results = await complete;
				for (const [index, { result }] of results.entries()) {
					const commit = [first, second][index];
					expect(result.status, result.detail).toBe('passed');
					expect(result).toMatchObject({
						base,
						commit,
						testedCommit: commit,
						batch: [commit],
						tree: git(repo, 'rev-parse', `${commit}^{tree}`)
					});
					expect(result.checks.map(({ id }) => id)).toContain('test/affected.test.ts');
				}
				const remote = results.filter(({ result }) => result.workerHost === 'fixture-peer');
				expect(existsSync(join(folder, 'peer-attempted'))).toBe(true);
				expect(remote).toHaveLength(interlock ? 1 : 0);
			} finally {
				await settled;
			}
		} finally {
			rmSync(folder, { recursive: true, force: true });
		}
	},
	60_000
);

function queued(home: string): number {
	const path = join(home, 'checks', 'queue.sqlite');
	if (!existsSync(path)) return 0;
	using database = new DatabaseSync(path, { readOnly: true });
	const count = database
		.prepare('SELECT count(*) AS count FROM requests WHERE result IS NULL')
		.get();
	return Number(count?.count ?? 0);
}

function exactCandidates(repo: string, folder: string, interlock: boolean) {
	writeFileSync(
		join(repo, 'test/affected.test.ts'),
		`import { top, bottom } from '../src/utils/values.js';
const folder = ${JSON.stringify(folder)};
if (${interlock}) {
  const side = top > bottom ? 'first' : 'second';
  const opposite = side === 'first' ? 'second' : 'first';
  await Bun.write(folder + '/' + side, 'started');
  const deadline = Date.now() + 8000;
  while (!(await Bun.file(folder + '/' + opposite).exists())) {
    if (Date.now() > deadline) throw new Error('The independent candidate did not start concurrently');
    await Bun.sleep(25);
  }
}
`
	);
	git(repo, 'commit', '-qam', 'Test that independent candidates overlap');
	const base = git(repo, 'rev-parse', 'HEAD');
	const candidates = ['first', 'second'].map((side, index) => {
		git(repo, 'switch', '-qc', `exact-${side}`, base);
		const values = index === 0 ? [2, 1] : [1, 2];
		writeFileSync(
			join(repo, 'src/utils/values.js'),
			`export const top = ${values[0]};\nexport const bottom = ${values[1]};\n`
		);
		git(repo, 'commit', '-qam', `Change ${side} value`);
		return git(repo, 'rev-parse', 'HEAD');
	});
	return { base, first: candidates[0], second: candidates[1] };
}

function installFixturePeer(repo: string, folder: string, home: string, corrupt: boolean) {
	const peerRepo = join(folder, 'peer-repo');
	git(repo, 'clone', '--quiet', '--bare', repo, peerRepo);
	const transport = join(home, 'checks', 'exact-worker');
	writeFileSync(transport, '#!/bin/sh\nexec bun ../../fixture-peer.ts "$@"\n');
	chmodSync(transport, 0o700);
	writeFileSync(
		join(folder, 'fixture-peer.ts'),
		`import { executePlannedCandidate } from ${JSON.stringify(fileURLToPath(new URL('checkExecution.ts', scripts)))};
import { exactPlanId, exactReceiptPrefix } from ${JSON.stringify(fileURLToPath(new URL('checkExactReceipt.ts', scripts)))};
import { checkPlan } from ${JSON.stringify(fileURLToPath(new URL('checkPlanning.ts', scripts)))};
import { CheckQueue } from ${JSON.stringify(fileURLToPath(new URL('checkQueue.ts', scripts)))};
const [base, commit, tree, planId] = process.argv.slice(2);
const candidate = { repo: ${JSON.stringify(peerRepo)}, base, commit, tree };
const plan = await checkPlan(candidate, false);
if (exactPlanId(plan) !== planId) process.exit(75);
await Bun.write(${JSON.stringify(join(folder, 'peer-attempted'))}, commit);
const queue = new CheckQueue(${JSON.stringify(join(folder, 'peer-queue'))});
try {
  const result = await executePlannedCandidate(queue, candidate, plan, {
    signal: new AbortController().signal, readOnly: true
  });
  console.log(exactReceiptPrefix + JSON.stringify({
    ...result, planId, workerHost: 'fixture-peer', tree: ${corrupt} ? 'wrong' : tree
  }));
} finally {
  queue.close();
}
`
	);
}

test.each(['receipt', 'cancel'] as const)(
	'a pulled offer has one consumer and handles %s',
	async (mode) => {
		// Keep the socket path inside the macOS Unix-domain length limit.
		const home = mkdtempSync(join(tmpdir(), 'hx-'));
		const stop = new AbortController();
		const args = ['base', 'commit', 'tree', 'plan'];
		const offered = offerExactCheck(home, args, stop.signal);
		const outcome = Promise.allSettled([offered]);
		const worker = createConnection(exactOfferSocket(home));
		try {
			const message = await readProtocolLine(worker, 1024, AbortSignal.timeout(2000));
			expect(JSON.parse(message)).toEqual(args);
			if (mode === 'cancel') {
				stop.abort();
				await expect(offered).rejects.toThrow();
			} else {
				worker.end('receipt\n');
				await expect(offered).resolves.toBe('receipt');
			}
			expect(existsSync(exactOfferSocket(home))).toBe(false);
		} finally {
			worker.destroy();
			stop.abort();
			await outcome;
			rmSync(home, { recursive: true, force: true });
		}
	}
);

test('the primary worker admits focused unit checks and leaves E2Es on MB2', () => {
	for (const command of [
		'CI=1 bun x playwright test flow.spec.ts',
		'bun run test:e2e',
		'bun x --no-install vitest run test/cli.e2e.test.ts'
	]) {
		const check = { id: 'scenario', command: ['/bin/sh', '-c', command] };
		expect(allowsWorkerPlan({ mode: 'focused', checks: [check] }, new Map(), true)).toBe(false);
	}
	const unit = {
		id: 'unit',
		command: ['bun', 'x', 'vitest', 'run', 'test/resource-scripts.test.ts']
	};
	const setup = { id: 'setup:browser', command: ['install-browser'], browser: true };
	expect(allowsWorkerPlan({ mode: 'focused', checks: [unit] }, new Map(), true)).toBe(true);
	expect(
		allowsWorkerPlan({ mode: 'focused', checks: [unit], setup: [setup] }, new Map(), true)
	).toBe(false);
});
