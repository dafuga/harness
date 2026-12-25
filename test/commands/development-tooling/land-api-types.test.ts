import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { checkTypes } from '../../../src/commands/development-tooling/factory-command/LandFactory/landFactoryTypes';

test('a landing that breaks the public API types is reported, with no type unit chosen', async () => {
	const root = await mkdtemp(join(tmpdir(), 'harness-land-api-types-'));
	const git = (...args: string[]) =>
		execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t.invalid', ...args], {
			cwd: root,
			encoding: 'utf8'
		}).trim();
	const commit = async (script: string) => {
		await writeFile(join(root, 'scripts', 'build-api.ts'), script);
		git('add', '-A');
		git('commit', '-qm', 'change');
		return git('rev-parse', 'HEAD');
	};
	try {
		git('init', '-q');
		await mkdir(join(root, 'scripts'));
		await writeFile(
			join(root, 'package.json'),
			JSON.stringify({ scripts: { 'build:api': 'bun scripts/build-api.ts' } })
		);
		const base = await commit('process.exit(0);\n');
		const problem = "error TS2307: Cannot find module 'bun:ffi'.";
		await commit(`console.log("src/a.ts(1,1): ${problem}");\nprocess.exit(1);\n`);
		const { rows, baseline } = await checkTypes(root, [], base);
		expect(rows).toEqual([{ id: 'types:api', kind: 'code', error: `src/a.ts: ${problem}` }]);
		expect(baseline).toEqual([{ id: 'types:api', kind: 'code' }]);
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});
