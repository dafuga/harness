// What a build does at its contract stage: a design is read in this process, then children run.
// Used under Node by build-runtime.e2e.test.ts and under Bun by bunChildAfterRender.ts.
import { BoundedCommandAdapter } from '../../../src/adapters/execution-runtimes/BoundedCommandAdapter';
import type { BoundedCommandOptions } from '../../../src/adapters/execution-runtimes/BoundedCommandAdapter.types';
import { inspectPlanBoard } from '../../../src/commands/development-tooling/build-command/designPlanArtboard';

const html = '<!doctype html><html><body><h1>Done</h1></body></html>';
const collect = () => (globalThis as { Bun?: { gc(force: boolean): void } }).Bun?.gc(true);

/** A synchronous observer that holds the thread long enough for the child to exit under it. */
const slowObserver = () => {
	collect();
	const until = Date.now() + 150;
	while (Date.now() < until) {
		// Wait synchronously so the child exits before onSpawn returns.
	}
};

/** One child, started while the runtime collects garbage, as it may at any moment of a build. */
async function child(argv: string[], bytes: number, options: BoundedCommandOptions = {}) {
	const [command, ...args] = argv;
	const run = new BoundedCommandAdapter().run(command, args, { timeoutMs: 20_000, ...options });
	collect();
	let timer: ReturnType<typeof setTimeout> | undefined;
	const lost = new Promise<string>((resolve) => {
		timer = setTimeout(() => resolve('no exit reported'), 6000);
	});
	const said = run.then(
		({ code, stdout }) =>
			code === 0 && stdout.length >= bytes ? 'ok' : `exit ${code}, ${stdout.length} bytes`,
		(error: Error) => `failed: ${error.message}`
	);
	return Promise.race([said, lost]).finally(() => clearTimeout(timer));
}

/** Each round reads a design, then watches a fast exit, a long output and a slow observer. */
export async function childAfterRender(root: string, rounds: number) {
	const seen: string[] = [];
	for (let round = 0; round < rounds; round++) {
		const headings = await inspectPlanBoard(root, html, (page) => page.locator('h1').count());
		const fast = await child(['git', '--version'], 11);
		const long = await child(['sh', '-c', 'head -c 200000 /dev/zero'], 200_000);
		const slow = await child(['git', '--version'], 11, { onSpawn: slowObserver });
		seen.push(`${headings} heading: exit ${fast}, output ${long}, observer ${slow}`);
	}
	return seen;
}
