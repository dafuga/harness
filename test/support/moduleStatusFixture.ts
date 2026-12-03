import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { GitAdapter } from '../../src/adapters/git-source-history/GitAdapter';
import { ModuleTaskRepository } from '../../src/repositories/agents-providers/ModuleTaskRepository';
import type { ModuleTask } from '../../src/repositories/agents-providers/ModuleTaskRepository.types';

export const statusTime = Date.parse('2026-11-29T22:00:00Z');
const reviewDate = '2026-11-29';
const finishedAt = '2026-11-29T21:45:00.000Z';
const unitIds = ['existing', 'new', 'pending', 'exempt', 'missing'].map((id) => 'service.' + id);

export async function moduleStatusFixture() {
	const path = await mkdtemp(join(tmpdir(), 'harness-module-status-'));
	const dispose = () => rm(path, { recursive: true, force: true });
	try {
		const harness = join(path, 'harness');
		const harbor = join(path, 'harbor');
		const copies = join(path, 'replica');
		const [harnessMain, harborMain] = await Promise.all([
			commitFiles(harness, harnessFiles()),
			commitFiles(harbor, harborFiles())
		]);
		const task = completedTask(harnessMain);
		const queue = await new ModuleTaskRepository(harness).update((data) => {
			data.tasks.push(task, {
				...task,
				id: 'pending',
				module: { ...task.module, id: 'service.pending' },
				status: 'queued',
				result: undefined,
				reviews: []
			});
		});
		const replica = new GitAdapter(path);
		await replica.run(['clone', '--quiet', harness, copies]);
		await new GitAdapter(copies).run([
			'fetch',
			'--quiet',
			harness,
			'refs/harness/tasks:refs/harness/tasks'
		]);
		const harborGit = new GitAdapter(harbor);
		await harborGit.run(['switch', '--quiet', '--create', 'review-plan']);
		await writeFile(
			join(harbor, 'specification/harbor/units/engine-demo/service.next.md'),
			'# Next\n\n**Verified:** opus 2026-11-29 fail · neon 2026-11-29 pass\n\n## Coverage\n\ncovered.\n'
		);
		await harborGit.run(['add', '.']);
		await harborGit.run(['commit', '-qm', 'feat: add reviewed Harbor contract']);
		const queues = [`mb2=${copies}`];
		return {
			harness,
			harbor,
			harnessMain,
			harborMain,
			queues,
			queueRevision: queue.commit,
			dispose
		};
	} catch (error) {
		await dispose();
		throw error;
	}
}

async function commitFiles(root: string, files: Record<string, string>) {
	await mkdir(root);
	const git = new GitAdapter(root);
	await git.run(['init', '-qb', 'main']);
	await git.run(['config', 'user.name', 'Module status fixture']);
	await git.run(['config', 'user.email', 'fixture@example.invalid']);
	for (const [path, content] of Object.entries(files)) {
		const destination = join(root, path);
		await mkdir(dirname(destination), { recursive: true });
		await writeFile(destination, content);
	}
	await git.run(['add', '.']);
	await git.run(['commit', '-qm', 'feat: fixture main']);
	return git.run(['rev-parse', 'HEAD']);
}

function harnessFiles() {
	const units = Object.fromEntries(
		unitIds.map((id) => [
			`specification/units/${id}.json`,
			JSON.stringify({
				id,
				status: 'active',
				contract: { origin: id === 'service.existing' ? 'declared' : 'inferred' }
			})
		])
	);
	return {
		...units,
		'specification/loops/fine-grained-module-contracts/wave-1.json': JSON.stringify({
			contracts: [
				{
					unit: 'service.new',
					verified_by: [{ reviewer: 'opus', verdict: 'pass', reviewed_at: reviewDate }]
				},
				{
					unit: 'service.existing',
					review: { reviewer: 'opus', date: reviewDate, verdict: 'pass' }
				},
				{
					unit: 'service.pending',
					review: { reviewer: 'opus', date: reviewDate, verdict: 'fail' }
				}
			],
			skipped: [{ unit: 'service.exempt' }]
		}),
		'specification/scenarios/examples-service.existing.json': JSON.stringify({
			units: ['service.existing'],
			tests: [{ target: 'bun vitest test/examples/service.existing.test.ts' }]
		}),
		'test/examples/service.existing.test.ts': '// Local fixture\n'
	};
}

function harborFiles() {
	return {
		'specification/harbor/MODULES.md': '| 1 | engine-demo |\n| 2 | another-engine |\n',
		'specification/harbor/units/engine-demo/index.md':
			'# Demo\n\n| `service.first` | written |\n| `service.next` | todo |\n',
		'specification/harbor/units/engine-demo/service.first.md':
			'# First\n\n**Verified:** opus pending\n\n## Coverage\n\ncovered.\n'
	};
}

function completedTask(commit: string): ModuleTask {
	const attempt = '0816f45a-c416-4e4b-b1fb-b0f140813a71';
	return {
		id: 'fresh-module',
		title: 'Build a new module',
		feature: { id: 'sample', goal: 'Exercise module status', tldr: 'Deterministic queue' },
		module: { id: 'service.new', goal: 'Return a value', files: ['src/new.ts'] },
		model: 'auto',
		instructions: 'Use the module fixture.',
		wantedContract: {
			responsibility: 'Return a value',
			inputs: [],
			outputs: [{ name: 'value', type: 'number' }],
			errors: []
		},
		contractHash: '9'.repeat(64),
		status: 'accepted',
		sourceCommit: commit,
		createdAt: '2026-11-29T20:00:00.000Z',
		claimHistory: [],
		attempts: [],
		reviews: [
			{
				attempt,
				reviewer: 'coordinator',
				verdict: 'accepted',
				feedback: '',
				evidence: { commit, record: 'fixture', scope: 'entity', checks: 1 },
				at: finishedAt,
				provider: 'codex',
				model: 'luna',
				intelligence: 'medium',
				reportedModel: null
			}
		],
		result: {
			provider: 'codex',
			model: 'luna',
			intelligence: 'medium',
			reportedModel: null,
			text: '',
			worktree: 'private-worktree',
			changedFiles: ['src/new.ts'],
			fallback: false,
			finishedAt,
			executions: []
		}
	};
}
