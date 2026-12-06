import { execFile } from 'node:child_process';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { describe, expect, test } from 'vitest';
import { withTempDir } from '../../support/temporary';
import { childAfterRender } from './childAfterRender';

const run = promisify(execFile);

/** Run a test-owned script under Bun, the runtime of the build's CLI, and read its last line. */
async function underBun(script: string, ...given: string[]) {
	const path = resolve('test/commands/build-command', script);
	const argv = ['run', path, process.cwd(), ...given];
	const { stdout } = await run('bun', argv, { timeout: 100_000 });
	return JSON.parse(stdout.trim().split('\n').at(-1)!) as unknown;
}

describe('the build under the Bun runtime its CLI runs in', () => {
	// Runs 114 and 122: the git child after the contract stage's artboard renders was lost
	// ("EBADF: bad file descriptor, epoll_ctl", or no exit ever reported) and the build never ended.
	const watched = '1 heading: exit ok, output ok, observer ok';

	test('a child command started after a design was read in this process is still watched', async () => {
		// Bun re-closes a closed browser's pipes whenever it collects it, in some later round.
		expect(await underBun('bunChildAfterRender.ts')).toEqual(Array(16).fill(watched));
	}, 120_000);

	test('under Node a child after a read design exits, keeps its output and meets a slow observer', async () => {
		expect(await childAfterRender(process.cwd(), 3)).toEqual(Array(3).fill(watched));
	}, 120_000);

	test('the sheet a build ends with is drawn in this process, and the next child is still watched', async () => {
		// The receipt is committed by a git child right after the sheet's browser closed.
		const sheet = '.cache/harness/part-tester/HubListsPage/run-test/sheet.png';
		const seen = await withTempDir('build-sheet-runtime-', (folder) =>
			underBun('bunSheetAfterBuild.ts', folder)
		);
		expect(seen).toEqual({
			// A MOCK build has no judge and no built part: its crops are still drawn.
			mock: { sheet, width: 1920, child: 'exit 0' },
			// A build that ran one part, by the script entry with --only-tested: one band of real-size
			// pictures, and a picture no taller than what it shows.
			script: {
				exit: 0,
				said: 'again.png',
				width: 1920,
				shorter: true,
				fitted: true,
				child: 'exit 0'
			}
		});
	}, 120_000);
});
