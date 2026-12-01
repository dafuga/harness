import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'vitest';
import { expect } from './verificationExpect';
import { moduleTaskFixture } from './support/moduleTaskFixture';
import { completionReceipt } from './completion-hooks.cases';
import { ModuleTaskService } from '../src/services/agents-providers/ModuleTaskService';
import { ModuleTaskWorkerService } from '../src/services/agents-providers/ModuleTaskWorkerService';
import { ModuleCompletionWorkspacePool } from '../src/services/agents-providers/completion-hooks/ModuleCompletionWorkspacePool';

test('matching declared checks seed coverage once and pooled reduction workspaces reset', async () => {
	const f = await moduleTaskFixture({
		checks: [],
		moduleVerification: ['bun', 'measure.ts', '{tests}']
	});
	const pool = new ModuleCompletionWorkspacePool();
	try {
		const log = join(f.root, 'runs');
		await writeFile(join(f.root, 'measure.ts'), measurement(log));
		await f.git.run(['add', 'measure.ts']);
		await f.git.run(['commit', '-qm', 'chore: pin measurable declared tests']);
		const service = new ModuleTaskService(f.root);
		await service.feature({ id: 'checkout', goal: 'Validate orders', tldr: 'Orders' });
		const reductions: string[] = [];
		for (const id of ['orders-first', 'orders-second']) {
			await service.add(
				JSON.parse(
					await readFile(
						await f.input({
							id,
							model: 'claude-haiku-5-5',
							verificationFiles: ['src/orders.test.ts'],
							check: { argv: ['bun', 'measure.ts', './src/orders.test.ts'] }
						}),
						'utf8'
					)
				)
			);
			const worker = pooledWorker(f.root, id, reductions, pool);
			const result = await worker.once('owner');
			if (result.status !== 'review') throw new Error('Expected native review');
			const receipt = await completionReceipt(result.result.text);
			expect(receipt.checks[0]).toMatchObject({
				disposition: 'unchanged',
				before: { testExitCode: 0, testDurationMs: expect.any(Number) }
			});
		}
		expect(new Set(reductions).size).toBe(1);
		expect(await readFile(log, 'utf8')).toBe('covered\ncovered\n');
		await pool.close();
		await expect(access(reductions[0])).rejects.toThrow();
	} finally {
		await pool.close();
		await f.dispose();
	}
}, 30_000);

function pooledWorker(
	root: string,
	id: string,
	reductions: string[],
	pool: ModuleCompletionWorkspacePool
) {
	return new ModuleTaskWorkerService(
		root,
		{
			async run(input) {
				const reduce = input.prompt.startsWith('Harness completion check:');
				if (reduce) {
					const cache = join(input.cwd, '.cache');
					const marker = join(cache, 'review-marker');
					await expect(access(marker)).rejects.toThrow();
					await mkdir(cache, { recursive: true });
					await writeFile(marker, id);
					reductions.push(input.cwd);
				}
				return {
					provider: input.provider,
					model: input.model,
					intelligence: input.intelligence,
					reportedModel: input.model,
					text: reduce ? '{"status":"passed","summary":"No reduction."}' : 'Implemented.'
				};
			}
		},
		undefined,
		{
			taskId: id,
			allowTaskChecks: true,
			completionWorkspaces: pool,
			reuseDeclaredCoverage: true
		}
	);
}

function measurement(log: string): string {
	return (
		"import { appendFileSync } from 'node:fs';\n" +
		"import { dirname } from 'node:path';\n" +
		'const coverage = process.env.HARNESS_COMPLETION_LCOV;\n' +
		"if (!coverage) throw new Error('Expected bound coverage context.');\n" +
		'appendFileSync(' +
		JSON.stringify(log) +
		", 'covered\\n');\n" +
		"process.exit(Bun.spawnSync(['bun','test','--coverage','--coverage-reporter=lcov','--coverage-dir',dirname(coverage),...process.argv.slice(2)]).exitCode);\n"
	);
}
