import { execFileSync } from 'node:child_process';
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
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import {
	recordedReaders,
	touches,
	withReads
} from '../scripts/shared-checks/TestFactory/checkUnitReads';
import { runWorkspace } from '../scripts/shared-checks/TestFactory/checkUnitWorkspace';

let root = '';
const write = (path: string, text: string) => {
	mkdirSync(dirname(join(root, path)), { recursive: true });
	writeFileSync(join(root, path), text);
};
const git = (...args: string[]) =>
	execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: root });
const scanner = `import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';
it('has no fixed colour', () => {
	for (const file of readdirSync(process.cwd() + '/styles'))
		expect(readFileSync(process.cwd() + '/styles/' + file, 'utf8')).not.toContain('#fff');
});`;
const plain = `import { expect, it } from 'vitest';
it('adds', () => expect(1 + 1).toBe(2));`;
const spawner = `import { execFileSync } from 'node:child_process';
import { expect, it } from 'vitest';
it('runs a child', () => expect(String(execFileSync('node', ['-e', 'console.log(1)']))).toContain('1'));`;
const names = ['scanner', 'plain', 'spawner'];
const selected = (changed: string[]) =>
	recordedReaders(root, changed)
		.map((job) => job.testFile)
		.sort();

beforeAll(async () => {
	root = realpathSync(mkdtempSync(join(tmpdir(), 'harness-reads-')));
	write('styles/a.css', 'a { color: var(--gold) }\n');
	write('package.json', '{"type":"module"}');
	write('.gitignore', 'node_modules\n');
	write('other.md', 'x\n');
	const tests = names.map((name) => 'test/' + name + '.test.ts');
	write('scripts/shared-checks/TestFactory/safetySet.json', JSON.stringify({ tests }));
	write('test/scanner.test.ts', scanner);
	write('test/plain.test.ts', plain);
	write('test/spawner.test.ts', spawner);
	symlinkSync(join(process.cwd(), 'node_modules'), join(root, 'node_modules'));
	git('init', '-q');
	git('add', '-A');
	git('commit', '-qm', 'x');
	const jobs = names.map((name) => ({
		id: 'vitest:test/' + name + '.test.ts',
		testFile: 'test/' + name + '.test.ts',
		files: ['test/' + name + '.test.ts']
	}));
	const rows = await runWorkspace(root, '', jobs, 2);
	expect(rows.filter((row) => row.error)).toEqual([]);
}, 120_000);
afterAll(() => rmSync(root, { recursive: true, force: true }));

it('selects a test by what it read, and one whose reads are unknown every time', () => {
	const scan = 'test/scanner.test.ts';
	const spawn = 'test/spawner.test.ts';
	expect(selected(['styles/a.css'])).toEqual([scan, spawn]);
	expect(selected(['styles/added-later.css'])).toEqual([scan, spawn]);
	expect(selected(['styles/new/deeper.css'])).toEqual([scan, spawn]);
}, 60_000);

it('ends a cached pass when a file the test read changes', () => {
	const jobs = [{ id: 'v', testFile: 'test/scanner.test.ts', files: ['test/scanner.test.ts'] }];
	const [job] = withReads(root, jobs, new Map([['styles/a.css', '1']]));
	expect(job!.files).toContain('styles/a.css');
});

it('matches a read file, and anything under a listed folder', () => {
	const record = { files: ['a/b.ts'], dirs: ['styles'] };
	expect(touches(record, ['a/b.ts'])).toBe(true);
	expect(touches(record, ['styles/x/y.css'])).toBe(true);
	expect(touches(record, ['a/c.ts', 'docs/x.md'])).toBe(false);
});
