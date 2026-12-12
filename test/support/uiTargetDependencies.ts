import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { TemporaryRepo } from './temporary.types';

const appRoot = 'packages/sample/src';
const routePath = appRoot + '/routes/+page.svelte';
const entryPath = appRoot + '/pages/Entry.svelte';
const workspace = 'packages/library/src/Workspace.svelte';
const shell = 'packages/library/src/Shell.svelte';
const config = 'packages/sample/svelte.config.js';
export const chain = ['Entry', 'Workspace', 'Shell'];
export const sources = { routePath, entryPath, workspace, shell, config };
export function write(repo: TemporaryRepo, file: string, value: string) {
	const path = join(repo.root, file);
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, value);
}
export function imported(name: string, path: string) {
	return (
		'<script lang="ts">import ' +
		name +
		' from "' +
		path +
		'"; throw Error("never execute")</script><' +
		name +
		' />'
	);
}
export function example(repo: TemporaryRepo, components: string[], refs: string[][]) {
	write(repo, routePath, imported('Entry', '../pages/Entry.svelte'));
	write(repo, entryPath, imported('Workspace', '$libapp/Workspace.svelte'));
	write(repo, workspace, imported('Shell', './Shell.svelte'));
	write(repo, shell, '<main>Ready</main>');
	write(
		repo,
		config,
		"export default {kit:{alias:{$libapp:'../library/src'}}}; throw Error('do not run');"
	);
	const sections = components.map((componentName, i) => ({
		id: 'part-' + i,
		componentName,
		path: appRoot + '/pages/' + componentName + '.svelte',
		content: 'Render ' + componentName,
		sharedDependencies: refs[i] ?? []
	}));
	const shared = [
		{ name: 'Frame', componentName: 'Frame', path: appRoot + '/Frame.svelte', content: 'Frame' }
	];
	const applicationScope = {
		page: 'Example',
		appRoot,
		routePath,
		entryPath,
		targetPaths: sections.map((s) => s.path),
		mount: 'Entry through Workspace / Shell'
	};
	const integration = {
		entryPath,
		routePath,
		viewPath: sections[0].path,
		mount: applicationScope.mount,
		status: 'pending'
	};
	return {
		item: 'sample',
		name: 'Example',
		schemaVersion: 1,
		parts: [...sections.map((s) => s.id), 'Frame'],
		sections,
		shared,
		applicationScope,
		integration
	};
}
export function pinned(repo: TemporaryRepo, approvedPlan: ReturnType<typeof example>) {
	const planPath = 'plans/plan.json';
	const bytes = JSON.stringify(approvedPlan);
	write(repo, planPath, bytes);
	repo.git('add', '--', 'plans', 'packages');
	repo.git('commit', '-qm', 'pin');
	const planCommit = repo.git('rev-parse', 'HEAD');
	const { name, item, parts } = approvedPlan;
	const plan = { name, item, parts, branch: 'build/' + item, from: planCommit, target: 'page' };
	return {
		planPath,
		planCommit,
		planSha256: createHash('sha256').update(bytes).digest('hex'),
		approvedPlan,
		buildName: name,
		item,
		targets: ['page'],
		plan
	};
}

export const shapes: [string, string[], string[][]][] = [
	['Home', ['Summary'], []],
	['Scheduled', ['Overview', 'RunTile'], []],
	['Tasks', ['TasksPage', 'TaskTile'], [[], ['Frame']]],
	['Projects', ['ProjectsPage', 'ProjectTile'], [['ProjectTile']]],
	['Settings', ['SettingsPage', 'AccessTile'], [[], ['SettingsPage']]],
	['TaskDetail', ['TaskPage', 'Status'], [['Status']]],
	['NeedsYouAnswer', ['AnswerPage', 'Prompt', 'Choice'], [['Prompt', 'Choice']]],
	['Vault', ['View', 'Requests', 'Chief'], [chain]]
];

export const invalidSource = {
	typeOnly: '<script lang="ts">import type Shell from "./Shell.svelte";</script><Shell />',
	duplicateAlias: "export default {kit:{alias:{$libapp:'../other/src',$libapp:'../library/src'}}}"
};
