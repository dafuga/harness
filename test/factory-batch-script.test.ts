import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, it } from 'vitest';
import { jobScript } from '../scripts/shared-checks/TestFactory/checkBatchScript';

/** Reports the first file it is given and ignores the rest, as a crashed or filtered run does. */
const vitest = `const file = process.argv.slice(3).find((name) => name.endsWith('.test.ts'));
const id = file.slice(process.env.BATCH_ROOT.length + 1) + ' > works';
process.stdout.write('\\n@@' + JSON.stringify({ id, ok: true }) + '\\n');`;

it('reports a listed file that gave no result as a failure', () => {
	const root = realpathSync(mkdtempSync(join(tmpdir(), 'batch-script-')));
	try {
		const write = (path: string, text: string) => {
			mkdirSync(dirname(join(root, path)), { recursive: true });
			writeFileSync(join(root, path), text);
		};
		write('node_modules/vitest/vitest.mjs', vitest);
		write('jobs/000', ['.', join(root, 'a.test.ts'), join(root, 'b.test.ts')].join('\n') + '\n');
		write('run.sh', jobScript(join(root, 'jobs'), 1));
		const out = execFileSync('bash', ['run.sh', 'reporter'], { cwd: root, encoding: 'utf8' });
		const rows = out
			.split('\n')
			.filter((line) => line.startsWith('@@'))
			.map((line) => JSON.parse(line.slice(2)));
		expect(rows).toEqual([
			{ id: 'a.test.ts > works', ok: true },
			{ id: 'b.test.ts', ok: false, why: 'not-finished' }
		]);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});
