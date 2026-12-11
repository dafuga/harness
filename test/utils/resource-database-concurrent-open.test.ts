import { execFile } from 'node:child_process';
import { join, resolve } from 'node:path';
import { expect, test } from 'vitest';
import { withTempDir } from '../support/temporary';

const module = resolve('src/services/execution-runtimes/resource-queue-service/resourceDatabase');

const open = (home: string) =>
	new Promise<{ ok: boolean; err: string }>((done) =>
		execFile(
			'bun',
			[
				'-e',
				`import { resourceDatabase } from ${JSON.stringify(module)}; resourceDatabase(process.argv[1]);`,
				home
			],
			(error, _out, err) => done({ ok: !error, err })
		)
	);

test(
	'clients that open a new queue home at once all get it, none is refused as busy',
	() =>
		withTempDir('resource-database-concurrent', async (directory) => {
			for (let round = 0; round < 10; round += 1) {
				const home = join(directory, `queue-home-${round}`);
				const opened = await Promise.all(Array.from({ length: 12 }, () => open(home)));
				expect(opened.filter((one) => !one.ok).map((one) => one.err.slice(0, 200))).toEqual([]);
			}
		}),
	60_000
);
