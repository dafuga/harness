// Run under Bun by build-runtime.e2e.test.ts: the build's CLI is a Bun process, the tests are not.
import { BoundedCommandAdapter } from '../../../src/adapters/execution-runtimes/BoundedCommandAdapter';
import { mockDesignModel } from '../../../src/commands/development-tooling/build-command/designDrawMock';
import { drawRounds } from '../../../src/commands/development-tooling/build-command/designDrawRounds';
import type { RoundsAsk } from '../../../src/commands/development-tooling/build-command/designDrawRounds.types';
import { inspectPlanBoard } from '../../../src/commands/development-tooling/build-command/designPlanArtboard';

const root = process.argv[2];
const html = '<!doctype html><html><body><h1>Done</h1></body></html>';
const collect = () => (globalThis as { Bun?: { gc(force: boolean): void } }).Bun?.gc(true);

/** One git child, started while the runtime collects garbage, as it may at any moment of a build. */
function child() {
	const run = new BoundedCommandAdapter().run('git', ['--version'], { timeoutMs: 20_000 });
	collect();
	const lost = new Promise<string>((resolve) =>
		setTimeout(() => resolve('no exit reported'), 6000)
	);
	const said = run.then(
		(result) => `exit ${result.code}`,
		(error: Error) => `failed: ${error.message}`
	);
	return Promise.race([said, lost]);
}

if (process.argv[3] === 'drawRounds') {
	const dir = process.argv[4];
	const ask = {
		root,
		canvasRoot: dir,
		canvas: 'test-page',
		target: 'TestPage',
		sources: { root: dir, target: 'TestPage', options: { goal: 'Test list' } },
		session: { run: dir, budgetUsd: 1, spentUsd: 0, call: mockDesignModel('success'), attempts: [] }
	} as unknown as RoundsAsk;
	await drawRounds(ask);
	console.log(JSON.stringify([await child(), await child()]));
	process.exit(0);
}

const rounds: string[] = [];
for (let round = 0; round < 3; round++) {
	const headings = await inspectPlanBoard(root, html, (page) => page.locator('h1').count());
	rounds.push(`${headings} heading read: ${await child()}, ${await child()}`);
}
console.log(JSON.stringify(rounds));
process.exit(0);
