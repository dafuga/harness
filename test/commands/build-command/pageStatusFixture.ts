// A repository whose bare origin holds build receipts of every kind the status view reports.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { newTaskBuild } from '../../../src/commands/development-tooling/build-command/buildTaskOrder';
import type {
	BuildCause,
	BuildPart
} from '../../../src/commands/development-tooling/build-command/buildTask.types';
import {
	planMarksDigest,
	planReviewQuestion
} from '../../../src/commands/development-tooling/build-command/planReviewRecord';
import { publishedBuildPlan } from '../../../src/commands/development-tooling/build-command/publishedBuildPlan';
import { createTempDirectory } from '../../support/temporary';
import { seedPlan } from './planApprovalFixture';
import type { Built, Outcome, StatusRepo } from './pageStatusFixture.types';

export type { Outcome, StatusRepo } from './pageStatusFixture.types';

/** The coder row's cause of a failed tester row, by how a part ends. */
const causes: Partial<Record<Outcome, BuildCause>> = { fail: 'code', infra: 'infra' };

/** `tracker show <id>` answers with `bin/<id>.json`; anything else fails. */
const tracker = `#!/usr/bin/env node
const [action, id] = process.argv.slice(2);
if (action !== 'show') process.exit(2);
console.log(require('node:fs').readFileSync(__dirname + '/' + id + '.json', 'utf8'));
`;

export const target = (page: string) => `src/routes/${page}.svelte`;

export async function statusRepo() {
	const root = await createTempDirectory('build-page-status-');
	const origin = await createTempDirectory('build-page-origin-');
	const git = (...args: string[]) =>
		execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
	const write = (path: string, text: string) => {
		mkdirSync(dirname(join(root, path)), { recursive: true });
		writeFileSync(join(root, path), text);
	};
	git('init', '-q', '-b', 'main');
	git('config', 'user.name', 'Harness Fixture');
	git('config', 'user.email', 'harness-fixture@example.invalid');
	mkdirSync(join(root, 'bin'));
	writeFileSync(join(root, 'bin/tracker'), tracker, { mode: 0o755 });
	execFileSync('git', ['init', '-q', '--bare', origin]);
	git('remote', 'add', 'origin', origin);
	return { root, origin, git, write };
}

/** A published plan for `page`; `answer` posts its review and Daniel's answer to it. */
export async function plannedPage(repo: StatusRepo, page: string, answer?: string) {
	const commit = await seedPlan(repo.root, repo.git, page);
	const plan = (await publishedBuildPlan(repo.root, page))!;
	if (answer) {
		const item = 'rev' + page.toLowerCase();
		const marks = await planMarksDigest(repo.root, plan.folder);
		const question = planReviewQuestion(commit, marks);
		const review = { schemaVersion: 1, item, question, commit, marks };
		repo.write(`${plan.folder}/review.json`, JSON.stringify(review));
		const record = { id: item, project: 'harness', resolved: true, needs_daniel: false };
		const answered = { ...record, answered_by: 'Daniel', answer, question };
		repo.write(`bin/${item}.json`, JSON.stringify(answered));
	}
	repo.git('add', 'output', 'designs');
	repo.git('commit', '-qm', 'chore: review plan', '--allow-empty');
	return plan;
}

function settle(part: BuildPart, outcome: Outcome, landed?: string): BuildPart {
	const row = { actor: 'fixture', detail: outcome, minutes: 1, costUsd: 0 };
	if (outcome === 'reused') return { ...part, reused: true, stages: [] };
	if (outcome === 'none') return { ...part, stages: [] };
	const result = outcome === 'pass' ? ('pass' as const) : ('fail' as const);
	const cause = causes[outcome];
	const code = { ...row, stage: 'code' as const, result: 'pass' as const, turns: 1 };
	const tester = { ...row, stage: 'tester' as const, result, ...(cause ? { cause } : {}) };
	return { ...part, ...(landed ? { landed } : {}), stages: [code, tester] };
}

/** The receipt of one build of `plan`: each named part ends as asked, the others not started. */
export function receipt(repo: StatusRepo, item: string, { plan, outcomes, landed }: Built) {
	const coder = { codeModel: 'claude-haiku-5-5', intelligence: 'medium' as const };
	const build = newTaskBuild(item, plan, target(plan.name), { ...coder, exists: () => false });
	build.parts = build.parts.map((part) =>
		settle(part, outcomes[part.name] ?? 'none', part.name === plan.name ? landed : undefined)
	);
	const none = { specification: null, components: [], canvases: [] };
	const inventory = { baseCommit: repo.git('rev-parse', 'HEAD'), operation: 'create' };
	return {
		...{ schemaVersion: 1, mode: 'live', item, kind: 'page', name: plan.name },
		...{ goal: 'Build ' + plan.name, budgetUsd: 5, costUsd: 0, inventoryMinutes: 0 },
		...{ status: 'build-blocked', stages: ['inventory', 'code', 'tester'] },
		inventory: { ...inventory, target: null, ...none },
		taskBuild: build
	};
}

/** Commit `files` on top of HEAD without moving the checkout, as `branch` of the repository. */
export function branchCommit(repo: StatusRepo, branch: string, files: Record<string, string>) {
	const before = repo.git('rev-parse', '--abbrev-ref', 'HEAD');
	repo.git('checkout', '-q', '--detach');
	for (const [path, text] of Object.entries(files)) repo.write(path, text);
	repo.git('add', ...Object.keys(files));
	repo.git('commit', '-qm', 'chore: ' + branch, '--allow-empty');
	const commit = repo.git('rev-parse', 'HEAD');
	repo.git('update-ref', 'refs/heads/' + branch, commit);
	repo.git('checkout', '-q', before);
	return commit;
}

/** Put one receipt on origin's `build/<branch>`, leaving no local branch behind. */
export function publish(repo: StatusRepo, item: string, content: unknown) {
	const branch = 'build/' + item;
	const text = typeof content === 'string' ? content : JSON.stringify(content);
	branchCommit(repo, branch, { 'build.json': text });
	repo.git('push', '-q', 'origin', `${branch}:refs/heads/${branch}`);
	repo.git('branch', '-q', '-D', branch);
}
