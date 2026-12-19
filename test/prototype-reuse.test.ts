import { expect, it } from 'vitest';
import {
	pagePlanSchema,
	resolveComponents,
	sharedCandidates
} from '../src/commands/planning-collaboration/design-command/prototypeReuse';
const part = {
	name: 'TaskCard',
	responsibility: 'Display a task',
	inputs: 'task',
	outputs: 'select',
	errors: 'retry',
	reads: 'task',
	writes: 'none',
	recommendation: 'NEW',
	sources: []
};
const plan = { components: [part], app: [part], server: [part] };
it('excludes self and ambiguous contracts and refuses invented or conflicting references', () => {
	const conflict = { ...part, writes: 'persist' };
	const bad = { ...plan, components: [conflict] };
	const pool = sharedCandidates({ tasks: plan, home: plan, projects: bad }, 'projects');
	const editor = { ...conflict, name: 'Editor' };
	expect(pool.get('TaskCard')?.pages).toEqual(['tasks', 'home']);
	expect(sharedCandidates({ tasks: plan, projects: bad }, 'home').size).toBe(0);
	expect(() => pagePlanSchema(pool).parse({ ...plan, reuse: ['TaskScopeBar'] })).toThrow();
	expect(() => resolveComponents({ ...bad, reuse: ['TaskCard'] }, pool)).toThrow('Conflicting');
	const draft = { ...plan, components: [editor], reuse: ['TaskCard'] };
	expect(resolveComponents(draft, pool).components).toEqual([part, editor]);
});

it('keeps distinct source bindings separate and does not offer a library item as a planned part', () => {
	const pool = sharedCandidates({ tasks: plan }, 'projects');
	expect(() => pagePlanSchema(new Map()).parse({ ...plan, reuse: ['TaskCard'] })).toThrow();
	const alternative = { ...part, name: 'SourceCard', sources: ['TaskListSection'] };
	const result = resolveComponents(
		{ ...plan, components: [alternative], reuse: ['TaskCard'] },
		pool
	);
	expect(result.components).toEqual([part, alternative]);
});
