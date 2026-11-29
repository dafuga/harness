import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { fixture, git, submit } from './shared-checks.fixture';

test('reports a candidate assertion alongside the passing pinned main check', async () => {
	const inputs = fixture();
	try {
		const verifyConfig = join(inputs.repo, 'harness.verify.json');
		const config = JSON.parse(git(inputs.repo, 'show', 'HEAD:harness.verify.json'));
		config.runners.vitest = 'bun test {target}';
		writeFileSync(verifyConfig, JSON.stringify(config));
		const assertion = join(inputs.repo, 'test/affected.test.ts');
		writeFileSync(
			assertion,
			`import { expect, test } from 'bun:test';
import { bottom } from '../src/utils/values.js';
test('recorded Tracker jobs appear as cards on the board (tablet)', () => {
  expect(bottom).toBe(1);
});`
		);
		git(inputs.repo, 'add', 'test/affected.test.ts', 'harness.verify.json');
		git(inputs.repo, 'commit', '-qm', 'Use a real assertion at both revisions');
		const main = git(inputs.repo, 'rev-parse', 'HEAD');
		git(inputs.repo, 'switch', '-qc', 'candidate-assertion');
		writeFileSync(
			join(inputs.repo, 'src/utils/values.js'),
			'export const top = 1;\n// preserve merge context\nexport const bottom = 5;\n'
		);
		git(inputs.repo, 'commit', '-qam', 'Change the recorded board result');
		const candidate = git(inputs.repo, 'rev-parse', 'HEAD');
		const { result } = await submit(inputs, candidate, undefined, { exact: true });
		expect(result.detail).toContain('test/affected.test.ts failed');
		expect(result).toMatchObject({
			status: 'failed',
			comparisons: [
				{
					classification: 'candidate-only',
					checkId: 'test/affected.test.ts',
					candidate: {
						commit: candidate,
						failures: [
							{
								id: 'test/affected.test.ts › recorded Tracker jobs appear as cards on the board (tablet)',
								signature: expect.any(String)
							}
						]
					},
					main: { commit: main, status: 'passed', failures: [] }
				}
			]
		});
	} finally {
		rmSync(inputs.folder, { recursive: true, force: true });
	}
}, 120_000);
