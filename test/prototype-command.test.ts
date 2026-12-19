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
function replies(id: string) {
	call
		.mockResolvedValueOnce({
			model: 'muse-ember-1.1',
			costUsd: 0,
			data: { title: 'Hub', pages: [page(id)] }
		})
		.mockResolvedValueOnce({ model: 'muse-ember-1.1', costUsd: 0, data: { needs: 'Work', plan } });
}

it('runs new and extend through built steps and plans only the changed page', async () => {
	replies('tasks');
	const first = await createPrototype(process.cwd(), 'Tasks');
	replies('projects');
	const next = await createPrototype(process.cwd(), 'Add Projects', first);
	expect(next.changedPageIds).toEqual(['projects']);
	expect(next.plans.tasks).toEqual(first.plans.tasks);
	expect(next.parent).toBe(first.revision);
	expect(next.plans.projects).toEqual(plan);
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
	const { Command } = await import('commander');
	const { registerPrototype } =
		await import('../src/commands/planning-collaboration/design-command/prototypeCommand');
	const { mkdtempSync, readFileSync, writeFileSync, rmSync } = await import('node:fs');
	const { tmpdir } = await import('node:os');
	const { join } = await import('node:path');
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
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});
