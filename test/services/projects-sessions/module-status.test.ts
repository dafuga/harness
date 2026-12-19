import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, test } from 'vitest';
import { GitAdapter } from '../../../src/adapters/git-source-history/GitAdapter';
import { ModuleTaskRepository } from '../../../src/repositories/agents-providers/ModuleTaskRepository';
import { ModuleStatusService } from '../../../src/services/projects-sessions/ModuleStatusService';
import { passedContractReview } from '../../../src/services/projects-sessions/module-status-service/contractReview';
import { moduleStatusFixture, statusTime } from '../../support/moduleStatusFixture';

async function initRepo(root: string, files: Record<string, string>) {
	await mkdir(root, { recursive: true });
	const git = new GitAdapter(root);
	await git.run(['init', '-qb', 'main']);
	await git.run(['config', 'user.name', 'Module status test']);
	await git.run(['config', 'user.email', 'test@example.invalid']);
	for (const [path, content] of Object.entries(files)) {
		await mkdir(dirname(join(root, path)), { recursive: true });
		await writeFile(join(root, path), content);
	}
	await git.run(['add', '.']);
	await git.run(['commit', '-qm', 'feat: seed repo']);
	return git;
}

test('counts distinct units, exact main evidence and attributable work in the last hour', async () => {
	const f = await moduleStatusFixture();
	try {
		const service = new ModuleStatusService({
			harness: { root: f.harness, queues: f.queues },
			harbor: { root: f.harbor, planRef: 'review-plan' }
		});
		const [harness, harbor] = (await service.read(statusTime)).projects;
		expect(harness).toMatchObject({
			main: f.harnessMain,
			total: 5,
			contracts: { written: 3, reviewed: 2, missing: 1, exempt: 1 },
			modules: { built: 2, landed: 2, queued: 1, failed: 0, running: 0 },
			lastHour: [{ device: 'mb2', built: 1 }],
			etaHours: 2,
			queueRevisions: [f.queueRevision]
		});
		expect(harbor).toMatchObject({
			main: f.harborMain,
			total: 2,
			unscoped: 1,
			contracts: { written: 2, reviewed: 1, missing: 0, exempt: 0 },
			modules: { built: 1, landed: 1, queued: null, failed: null, running: null },
			lastHour: [],
			etaHours: null
		});
		expect(harbor.planRevision).not.toBe(harbor.main);
		const pastWindow = (await service.read(statusTime + 3_600_000)).projects[0];
		expect(pastWindow.lastHour).toEqual([{ device: 'mb2', built: 0 }]);
		expect(pastWindow.etaHours).toBeNull();
	} finally {
		await f.dispose();
	}
});

test('resolves workspace example cwd and preserves device rates over newer unlabeled queues', async () => {
	const f = await moduleStatusFixture();
	try {
		await mkdir(join(f.harness, 'packages/reports/test/examples'), { recursive: true });
		await writeFile(join(f.harness, 'packages/reports/test/examples/pkg.test.ts'), '// ok\n');
		await writeFile(
			join(f.harness, 'specification/scenarios/examples-service.pending.json'),
			JSON.stringify({
				units: ['service.pending'],
				tests: [
					{
						cwd: 'packages/reports',
						target: 'bun ../../test/verification-output.ts vitest test/examples/pkg.test.ts'
					}
				]
			})
		);
		const hGit = new GitAdapter(f.harness);
		await hGit.run(['add', '.']);
		await hGit.run(['commit', '-qm', 'feat: add package example']);
		await new ModuleTaskRepository(f.harness).update((data) => {
			data.tasks[1].title = 'Touch queue later without changing completed task';
		});
		const [harness] = (
			await new ModuleStatusService({
				harness: { root: f.harness, queues: f.queues },
				harbor: { root: f.harbor }
			}).read(statusTime)
		).projects;
		expect(harness.modules?.landed).toBe(3);
		expect(harness.lastHour).toEqual([{ device: 'mb2', built: 1 }]);
	} finally {
		await f.dispose();
	}
});

test('reads planRef when main lacks a plan and preserves main without queue errors on bad planRef', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'harness-module-edge-'));
	try {
		const noMainHarbor = join(dir, 'harbor-empty-main');
		const hbGit = await initRepo(noMainHarbor, { 'README.md': '# Harbor\n' });
		const hbMain = await hbGit.run(['rev-parse', 'HEAD']);
		await hbGit.run(['switch', '--quiet', '--create', 'plan-branch']);
		const planFiles: [string, string][] = [
			['specification/harbor/MODULES.md', '| 1 | engine-demo |\n'],
			['specification/harbor/units/engine-demo/index.md', '| `service.one` | written |\n'],
			[
				'specification/harbor/units/engine-demo/service.one.md',
				'# One\n\n**Verified:** opus 2026-11-29 pass (Fable section) · ready\n'
			]
		];
		for (const [p, c] of planFiles) {
			await mkdir(dirname(join(noMainHarbor, p)), { recursive: true });
			await writeFile(join(noMainHarbor, p), c);
		}
		await hbGit.run(['add', '.']);
		await hbGit.run(['commit', '-qm', 'feat: plan on branch']);
		const [harbor] = (
			await new ModuleStatusService({
				harbor: { root: noMainHarbor, planRef: 'plan-branch' }
			}).read(statusTime)
		).projects.slice(1);
		expect(harbor).toMatchObject({
			main: hbMain,
			total: 1,
			contracts: { written: 1, reviewed: 1, missing: 0, exempt: 0 },
			modules: { landed: 0 }
		});
		const badPlan = (
			await new ModuleStatusService({
				harbor: { root: noMainHarbor, planRef: 'missing-plan-ref' }
			}).read(statusTime)
		).projects[1];
		expect(badPlan).toMatchObject({ main: hbMain, total: null, queuesUnavailable: 0 });
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test.each([
	['opus 2026-11-29 pass · neon pending', true],
	[
		'opus 2026-11-29 pass (covers the Fable follow-on section only) · review complete, ready for kits',
		true
	],
	['opus 2026-11-29 fail · neon 2026-11-29 pass', true],
	['opus sample review · neon pending', false],
	['opus 2026-11-29 pass-pending', false],
	['sonnet 2026-11-29 pass', false],
	[{ reviewer: 'neon', date: '2026-11-29', verdict: 'fail' }, false],
	[{ reviewer: 'opus', date: 'invalid', verdict: 'pass' }, false]
])('requires a dated passing verdict by Opus or Neon for %j', (value, expected) => {
	expect(passedContractReview(value)).toBe(expected);
});
