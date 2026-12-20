import { spawnSync } from 'node:child_process';
import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { computeCaseFileHash } from '../scripts/contract-tester';
import { createTempDirectory } from './support/temporary';

const root = fileURLToPath(new URL('../', import.meta.url));

test('CLI report includes SHA-256 judgeHash covering the case file bytes', async () => {
	const dir = await createTempDirectory('contract-tester-hash-');
	try {
		const caseFile = join(dir, 'one-case.json');
		const content = JSON.stringify({
			schemaVersion: 1,
			modules: [
				{
					unit: 'function.case',
					cases: [
						{
							id: 'kebab',
							kind: 'call',
							target: { source: 'src/helpers/strings/case.ts', export: 'toKebabCase' },
							input: { args: [{ value: 'Hello world' }] },
							expect: { value: 'hello-world' }
						}
					]
				}
			]
		});
		await writeFile(caseFile, content);
		const run = spawnSync('bun', ['scripts/contract-tester.ts', '--experimental', caseFile], {
			cwd: root,
			encoding: 'utf8'
		});
		expect(run.status).toBe(0);
		const report = JSON.parse(run.stdout) as { judgeHash: string; counts: { pass: number } };
		expect(report.counts.pass).toBe(1);
		expect(report.judgeHash).toBe(computeCaseFileHash(content));
		expect(report.judgeHash).not.toBe(computeCaseFileHash(`${content}\n`));
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}, 30_000);
