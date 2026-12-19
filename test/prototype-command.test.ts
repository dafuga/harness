import { Command } from 'commander';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { createPrototype } from '../src/commands/planning-collaboration/design-command/prototypeRun';
import { prototypeHtml } from '../src/commands/planning-collaboration/design-command/prototypeView';
import { reviewDesign } from '../src/commands/planning-collaboration/design-command/prototypeSchema';

const call = vi.hoisted(() => vi.fn());
vi.mock(
	'../src/commands/development-tooling/factory-command/factoryRunModel',
	async (importOriginal) => ({
		...(await importOriginal<object>()),
		liveModelCaller: () => call
	})
);
const part = {
	name: 'TaskCard',
	responsibility: 'Show tasks',
	inputs: 'tasks',
	outputs: 'select',
	errors: 'Retry',
	reads: 'tasks',
	writes: 'none',
	recommendation: 'Reuse',
	sources: []
};
const plan = {
	components: [part],
	app: [{ ...part, name: 'TasksFactory' }],
	server: [{ ...part, name: 'TasksServerFactory' }]
};
function page(id: string) {
	return {
		id,
		title: id,
		subtitle: 'Sample work',
		layout: 'board' as const,
		sections: [
			{
				title: 'Open',
				records: [
					{ title: 'Fix form', project: 'Hub', meta: 'Open', detail: 'Add a label', action: 'Done' }
				]
			}
		]
	};
}
function replies(id: string, response: typeof plan & { reuse?: string[] } = plan) {
	call
		.mockResolvedValueOnce({
			model: 'muse-ember-1.1',
			costUsd: 0,
			data: { title: 'Hub', pages: [page(id)] }
		})
		.mockResolvedValueOnce({
			model: 'muse-ember-1.1',
			costUsd: 0,
			data: { needs: 'Work', plan: response }
		});
}

it('runs new and extend through built steps and plans only the changed page', async () => {
	replies('tasks');
	const first = await createPrototype(process.cwd(), 'Tasks');
	replies('projects', { ...plan, components: [], reuse: ['TaskCard'] });
	const next = await createPrototype(process.cwd(), 'Add Projects', first);
	expect(call.mock.calls[3][0].prompt).toContain('shared detail dialog');
	expect(call.mock.calls[3][0].prompt).toContain('"responsibility":"Show tasks"');
	expect(next.changedPageIds).toEqual(['projects']);
	expect(next.plans.tasks).toEqual(first.plans.tasks);
	expect(next.parent).toBe(first.revision);
	expect(next.plans.projects).toEqual({ ...plan, evidence: [] });
	expect(call.mock.calls.map(([r]) => r.stepId)).toEqual([
		'draw-pages',
		'infer-data',
		'draw-pages',
		'infer-data'
	]);
	expect(call.mock.calls[0][0].model).toBe('gpt-6.1-terra');
	expect(call.mock.calls[2][0].model).toBe('muse-ember-1.1');
	expect(prototypeHtml(next)).toContain('TasksServerFactory');
});
it('refuses lost, duplicate and unchanged pages', () => {
	const design = { title: 'Hub', pages: [page('tasks')] };
	expect(() => reviewDesign(design, design)).toThrow('No page changed');
	expect(() => reviewDesign({ ...design, pages: [page('new')] }, design)).toThrow('missing');
	expect(() => reviewDesign({ ...design, pages: [page('tasks'), page('tasks')] })).toThrow(
		'Duplicate'
	);
});

it('binds an offline review comment to the exact revision and rejects stale feedback', async () => {
	const { registerPrototype, registerPrototypePlan } =
		await import('../src/commands/planning-collaboration/design-command/prototypeCommand');
	const root = mkdtempSync(join(tmpdir(), 'prototype-cli-'));
	const run = (...args: string[]) => {
		const program = new Command().option('--root <dir>', 'Root', root);
		registerPrototype(program);
		return program.parseAsync(['prototype', ...args], { from: 'user' });
	};
	try {
		replies('tasks');
		await run('--new', 'Tasks', '--out', 'first');
		const file = 'first/prototype.json';
		const first = JSON.parse(readFileSync(join(root, file), 'utf8'));
		const save = (revision: string) =>
			writeFileSync(
				join(root, 'comment.json'),
				JSON.stringify({ revision, page: 'tasks', text: 'Rename section' })
			);
		save('old');
		const args = ['--from', file, '--comment', 'comment.json', '--out', 'second'];
		await expect(run(...args)).rejects.toThrow('Stale comment');
		save(first.revision);
		call
			.mockResolvedValueOnce({
				model: 'muse-ember-1.1',
				costUsd: 0,
				data: { title: 'Hub', pages: [{ ...page('tasks'), title: 'My tasks' }] }
			})
			.mockResolvedValueOnce({
				model: 'muse-ember-1.1',
				costUsd: 0,
				data: { needs: 'Work', plan }
			});
		await run(...args);
		expect(readFileSync(join(root, 'second/index.html'), 'utf8')).toContain('My tasks');
		expect(call.mock.calls.at(-2)?.[0].prompt).toContain('Rename section');
		replies('projects', { ...plan, components: [], reuse: ['TaskCard'] });
		await run('--from', file, 'Add projects', '--out', 'both');
		const program = new Command();
		registerPrototypePlan(program);
		call.mockResolvedValueOnce({
			data: { needs: 'Work', plan: { ...plan, components: [], reuse: ['TaskCard'] } }
		});
		await program.parseAsync(['prototype', join(root, 'both/prototype.json'), 'projects'], {
			from: 'user'
		});
		const prompt = call.mock.calls.at(-1)?.[0].prompt;
		expect(prompt).toContain('"pages":["tasks"]');
		expect(prompt).toContain('A mandatory board/list switch is incompatible with a gallery');
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

it('grounds suggestions in the actual scope control without sending its example or script', async () => {
	const { prototypeInventory } =
		await import('../src/commands/planning-collaboration/design-command/prototypeSources');
	const scope = prototypeInventory(process.cwd()).components.find((c) => c.name === 'TaskScopeBar');
	expect(scope?.choices).toEqual(['work=Work', 'personal=Personal', 'all=Both']);
	expect(scope?.props).toEqual([
		'scope: DuetTaskScope',
		'onChange: (scope: DuetTaskScope) => void'
	]);
	expect(JSON.stringify(scope)).not.toMatch(/search|layout|example|<script/i);
});

it('preserves separate section layouts and card previews through the built factory', async () => {
	const dashboard = {
		...page('overview'),
		layout: 'split',
		sections: ['metrics', 'timeline'].map((view) => ({ ...page('a').sections[0], view }))
	};
	dashboard.sections[0].records = dashboard.sections[0].records.map((r) => ({
		...r,
		preview: { view: 'calendar', items: ['Monday'] }
	}));
	call
		.mockResolvedValueOnce({
			model: 'muse-ember-1.1',
			costUsd: 0,
			data: { title: 'Hub', pages: [dashboard] }
		})
		.mockResolvedValueOnce({ model: 'muse-ember-1.1', costUsd: 0, data: { needs: 'Work', plan } });
	const output = await createPrototype(process.cwd(), 'Dashboard');
	expect(output.design.pages[0]).toEqual(dashboard);
	expect(call.mock.calls.at(-1)?.[0].prompt).toContain('work=Work');
});

it('shares in order within a new design and drops all stale changed contracts before redrawing', async () => {
	const draw = (subtitle: string) => {
		const pages = ['tasks', 'projects'].map((id) => ({ ...page(id), subtitle }));
		call.mockResolvedValueOnce({
			model: 'muse-ember-1.1',
			costUsd: 0,
			data: { title: 'Hub', pages }
		});
	};
	const answer = (name: string) => {
		const result = { model: 'muse-ember-1.1', costUsd: 0 };
		call
			.mockResolvedValueOnce({
				...result,
				data: { needs: 'Work', plan: { ...plan, components: [{ ...part, name }] } }
			})
			.mockResolvedValueOnce({
				...result,
				data: {
					needs: 'Work',
					plan: { ...plan, components: [{ ...part, name: 'CompactRow' }], reuse: [name] }
				}
			});
	};
	draw('first');
	answer('RecordCard');
	const first = await createPrototype(process.cwd(), 'Both');
	expect(first.plans.projects.components).toEqual(first.plans.tasks.components);
	draw('second');
	answer('WorkCard');
	const second = await createPrototype(process.cwd(), 'Revise both', first);
	expect(call.mock.calls.at(-2)?.[0].prompt).toContain('"otherPages":[]');
	expect(call.mock.calls.at(-1)?.[0].prompt).not.toContain('RecordCard');
	expect(second.plans.projects.components).toEqual([{ ...part, name: 'WorkCard' }]);
});
