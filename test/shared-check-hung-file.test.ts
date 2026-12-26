import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import type { UnitJob } from '../scripts/shared-checks/checkUnitProtocol.types';
import { runWorkspace } from '../scripts/shared-checks/TestFactory/checkUnitWorkspace';

let root = '';
afterEach(() => rmSync(root, { recursive: true, force: true }));

const body = (code: string) =>
	`import { expect, test } from 'vitest';\ntest('case', async () => { ${code} }, 0);\n`;

test('one hung file loses only itself and leaves no process behind', async () => {
	root = realpathSync(mkdtempSync(join(tmpdir(), 'harness-hung-')));
	symlinkSync(join(import.meta.dirname, '../node_modules'), join(root, 'node_modules'));
	mkdirSync(join(root, 'test'));
	const pid = join(root, 'pid');
	const hang = `(await import('node:fs')).writeFileSync(${JSON.stringify(pid)}, String(process.pid)); await new Promise((r) => setInterval(r.bind, 1000));`;
	const files = {
		pass: 'expect(1).toBe(1);',
		fail: 'expect(1).toBe(2);',
		hang
	};
	for (const [name, code] of Object.entries(files))
		writeFileSync(join(root, 'test', name + '.test.ts'), body(code));
	writeFileSync(join(root, 'vitest.config.ts'), 'export default {};\n');
	const jobs = Object.keys(files).map(
		(id) => ({ id, testFile: `test/${id}.test.ts` }) as unknown as UnitJob
	);
	const rows = await runWorkspace(root, '', jobs, 1, { batchMs: 6000, fileMs: 4000 });
	expect(rows.map((row) => [row.id, row.error])).toEqual([
		['pass', undefined],
		['fail', 'Vitest failed: case'],
		['hang', 'Vitest timed out after 4s: test/hang.test.ts']
	]);
	const worker = Number(readFileSync(pid, 'utf8'));
	const gone = () => expect(() => process.kill(worker, 0)).toThrow(/ESRCH/);
	await vi.waitFor(gone, { timeout: 5000 });
}, 60000);

test('a platform-skipped Vitest file passes while an empty file still fails', async () => {
	root = realpathSync(mkdtempSync(join(tmpdir(), 'harness-skipped-')));
	symlinkSync(join(import.meta.dirname, '../node_modules'), join(root, 'node_modules'));
	mkdirSync(join(root, 'test'));
	writeFileSync(
		join(root, 'test', 'skipped.test.ts'),
		"import { test } from 'vitest';\ntest.skip('mac only', () => {});\n"
	);
	writeFileSync(join(root, 'test', 'empty.test.ts'), 'export const none = 1;\n');
	writeFileSync(join(root, 'vitest.config.ts'), 'export default {};\n');
	const jobs = ['skipped', 'empty'].map(
		(id) => ({ id, testFile: `test/${id}.test.ts` }) as unknown as UnitJob
	);
	const rows = await runWorkspace(root, '', jobs, 1, { batchMs: 15000, fileMs: 10000 });
	expect(rows.map((row) => [row.id, row.error])).toEqual([
		['skipped', undefined],
		['empty', 'Vitest failed: test/empty.test.ts']
	]);
}, 30000);
