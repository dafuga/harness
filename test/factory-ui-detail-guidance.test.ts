import { it, expect } from 'vitest';
import { designPrompt } from '../src/commands/development-tooling/factory-command/factoryRunCodeFacts';
const root = 'packages/hub/src/';
it.each([
	[
		'4236cdbc7f1327aee91a57f163f9a90fba5f5c74f0ec8c0ae02850b503f5bd97',
		'Vault',
		'VaultRequests',
		'<button type="button" disabled>'
	],
	[
		'750ee6571e1538e2bcb6163b9fc566e21eae1ea9a2b055ad0ef0592d9b559bd8',
		'NeedsYouAnswer',
		'NeedsYouChoice',
		'data-choice-id'
	],
	[
		'86822544045c51d1cf0843b99603be9fc310775d8c30f3e154f20c3eaf2e5448',
		'TaskDetail',
		'TaskDetailStatus',
		'data-task-id'
	]
])('binds only reviewed %s detail controls', (sha, page, tile, key) => {
	const paths =
		page === 'Vault'
			? ['VaultRequests', 'VaultView', 'VaultChief'].map(
					(name) => root + 'components/projects-sessions/' + name + '.svelte'
				)
			: [
					root + 'built/pages/Hub' + page + 'Page.svelte',
					root + 'components/projects-sessions/' + tile + '.svelte'
				];
	if (page === 'NeedsYouAnswer')
		paths.push(root + 'components/projects-sessions/NeedsYouPrompt.svelte');
	const prompt = (planSha256: string, files: string[]) =>
		designPrompt({
			'approved design': { planSha256 },
			'new target contracts': files.map((path) => ({ path, props: [] }))
		});
	expect(prompt(sha, paths)).toContain(key);
	expect(prompt(sha, paths)).toContain('no imports, callbacks, actions, links');
	expect(prompt('a'.repeat(64), paths)).not.toContain(key);
	expect(prompt(sha, paths.slice(1))).not.toContain(key);
});
const field = (name: string, type: string) => ({ name, type, optional: false });
const plan = 'a'.repeat(64);
it.each([
	[
		'34bc2c7b3eda31f92a0ab378c99b715caa9bb3f192d59b232ce3aa3e11529a18',
		'plan',
		'HubPlansPage',
		'PlanProgressTile'
	],
	[
		'22a598de72a44fe52fd074bb1eeb5791d79b003f1469e38981bb902a6add95a5',
		'setting',
		'HubSettingsPage',
		'SettingsAccessTile'
	],
	[
		'db71689a1abc983e53ae5f047a5d6b70830bec6923bb8eb03d85349ad4b34188',
		'agent',
		'HubAgentsPage',
		'AgentStatusTile'
	],
	[
		'bd867c73d275adcd0c30b61761242b910949176f93911769300d3825dc913e96',
		'run',
		'HubScheduledPage',
		'ScheduledRunTile'
	],
	[
		'33e963686bbffc72f169cc976fb18ec2da862f89840757f7369729a347738012',
		'task',
		'HubTasksPage',
		'WorkTaskTile'
	],
	[
		'fbacc5307f50a5cbb0179ba32330a07334f7b3d9fdd6c8fdd7d55a5ec2faca6e',
		'project',
		'HubProjectsPage',
		'ProjectSummaryTile'
	]
])(
	'describes only the pinned delegated selection control for %s',
	(planSha256, item, page, tile) => {
		const targets = [
			{
				path: 'packages/hub/src/built/pages/' + page + '.svelte',
				componentName: page,
				props: [field(item + 's', '{ id: string; title: string }[]')]
			},
			{
				path: 'packages/hub/src/components/projects-sessions/' + tile + '.svelte',
				componentName: tile,
				props: [field('id', 'string')]
			}
		];
		const prompt = (sha: string, rows = targets) =>
			designPrompt({
				'approved design': { planSha256: sha },
				'new target contracts': rows
			});
		expect(prompt(planSha256)).toContain('max-width: 320px');
		if (item === 'run') expect(prompt(planSha256)).toContain('aria-pressed');
		if (item === 'setting')
			expect(prompt(planSha256)).toContain('gold-to-white background gradient');
		if (item === 'plan') {
			expect(prompt(planSha256)).toContain('Open steps');
			expect(prompt(planSha256)).toContain('openStepsLabel');
			expect(prompt(planSha256)).toContain('PlanProgressTile');
			expect(prompt(planSha256)).toContain('one progress bar per card');
		} else if (item === 'setting') expect(prompt(planSha256)).toContain('actionLabel');
		else
			expect(prompt(planSha256)).toContain(
				'Open ' + (['agent', 'run'].includes(item) ? 'chat' : item)
			);
		expect(prompt(planSha256)).toContain('inline SVG arrow');
		expect(prompt(planSha256).includes('checkerboard')).toBe(item === 'project');
		expect(prompt(planSha256).includes('iconKind')).toBe(
			['task', 'agent', 'setting', 'plan'].includes(item)
		);
		expect(prompt(planSha256)).toContain('data-' + item + '-id');
		expect(prompt(planSha256)).toContain('no imports, callbacks, actions, links');
		expect(prompt(plan)).not.toContain('data-' + item + '-id');
		expect(prompt(planSha256, targets.slice(1))).not.toContain('data-' + item + '-id');
	}
);
