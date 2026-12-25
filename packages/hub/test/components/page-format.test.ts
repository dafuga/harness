import { expect, test, vi } from 'vitest';
import modules from '../../../../designs/page-modules.json';
import {
	checkWorkspaceView,
	workspaceComponents
} from '../../../engine/src/lib/development-tooling/checkWorkspaceView';
import { compose } from '../../../engine/src/lib/development-tooling/compose';
import { pageRunner, pageState } from '../../../engine/src/lib/development-tooling/pageRunner';
import { workspaceView } from '../../../engine/src/lib/development-tooling/workspaceViews';

const base = {
	version: 1,
	host: 'workspace',
	name: 'DeskPage',
	copy: { title: 'Desk', empty: '' },
	local: { open: false },
	forms: { note: { title: '', done: false } },
	queries: {
		notes: {
			operation: 'notes',
			select: { rows: { from: 'notes', rows: { id: 'id', title: 'title', tags: 'tags' } } }
		}
	},
	values: { ready: { if: { all: ['form.note.title', { not: 'page.busy' }] } } },
	actions: {
		edit: { local: 'open', to: { literal: true } },
		close: { local: 'open', to: { literal: false }, then: ['clear'] },
		clear: { reset: 'note' },
		type: { form: 'note.title' },
		save: {
			operation: 'saveNote',
			when: 'values.ready',
			body: { title: 'form.note.title', id: 'args.id', kind: { literal: 'desk' } },
			refresh: ['notes'],
			then: ['close']
		}
	},
	layout: [
		{
			component: 'ListRow',
			each: { from: 'data.notes.rows', key: 'id', as: 'note' },
			props: { title: 'note.title', open: { action: 'save', with: { id: 'note.id' } } },
			slots: {
				actions: [
					{
						component: 'Tag',
						each: { from: 'note.tags', key: 'id', as: 'tag' },
						props: { text: { text: '{note.title}: {tag.name}' } }
					}
				]
			}
		}
	]
};
const rules = {
	grants: { read: [], queries: ['notes'], write: ['saveNote'] },
	operations: {
		notes: { method: 'GET', path: '/api/notes', query: ['kind'] },
		saveNote: { method: 'POST', path: '/api/notes', query: [] },
		oneNote: { method: 'GET', path: '/api/notes/:id', query: [] }
	},
	modules: modules.modules,
	pages: ['desk']
};
type Change = Record<string, unknown>;
const page = (change: Change = {}) => workspaceView.parse({ ...base, ...change });
const refused =
	(change: Change, grants = rules.grants) =>
	() =>
		checkWorkspaceView(page(change), { ...rules, grants });
const layout = (props: Change, each?: object) => ({
	layout: [{ component: 'Tag', props, ...(each && { each }) }]
});
const actions = (extra: Change) => ({ actions: { ...base.actions, ...extra } });

test('a complete page passes and lists its components', () => {
	expect(refused({})).not.toThrow();
	expect(workspaceComponents(page())).toEqual(['ListRow', 'Tag']);
});

test.each<[string, Change, RegExp]>([
	['a query without its grant', { queries: { x: { operation: 'oneNote', select: {} } } }, /fixed/],
	['an unknown copy key', layout({ text: 'copy.none' }), /Unknown page source/],
	['a row name outside its row', layout({ text: 'note.title' }), /Unknown page source/],
	[
		'a row that hides a page source',
		layout({}, { from: 'data.notes.rows', key: 'id', as: 'data' }),
		/already in use/
	],
	['a missing argument', layout({ press: 'actions.save' }), /Missing argument id/],
	['a module it did not name', layout({ text: 'modules.push.device' }), /Unknown page source/],
	['a module that needs more than the page has', { modules: ['push'] }, /Missing page grant/],
	[
		'a value that reads a later value',
		{ values: { a: 'values.ready', ready: { literal: 1 } } },
		/Unknown page source/
	],
	[
		'local state in a request',
		actions({ leak: { operation: 'saveNote', body: { title: 'local.open' } } }),
		/Invalid binding/
	],
	[
		'copy in a request',
		actions({ leak: { operation: 'saveNote', body: { title: 'copy.title' } } }),
		/Invalid binding/
	],
	['actions that repeat', actions({ clear: { reset: 'note', then: ['close'] } }), /repeat/],
	['an unknown destination', actions({ go: { navigate: 'nowhere' } }), /Unknown page/],
	[
		'an unknown query argument',
		{ queries: { notes: { ...base.queries.notes, args: { q: '1' } } } },
		/query argument/
	]
])('planning refuses %s', (_name, change, message) => {
	expect(refused(change)).toThrow(message);
});

test('planning refuses an operation the page was not granted', () => {
	expect(refused({}, { read: [], queries: [], write: ['saveNote'] })).toThrow('grant notes');
	expect(refused({}, { read: [], queries: ['notes'], write: [] })).toThrow('grant saveNote');
});

test.each([
	{ copy: 'x', run: 'alert(1)' },
	layout({ text: { code: 'alert(1)' } }),
	layout({ text: { text: '{alert(1)}' } }),
	layout({ text: 'copy.constructor' }),
	layout({ text: { text: '{copy.title' } })
])('a page file cannot carry code %#', (change) => {
	expect(workspaceView.safeParse({ ...base, ...change }).success).toBe(false);
});

test('rules reach the generated view as data, with every enclosing row in scope', () => {
	const part = (source: string, props: string[]) => ({ source, props, slots: ['actions'] });
	const source = compose(
		{ ListRow: part('ListRow.svelte', ['title', 'open']), Tag: part('Tag.svelte', ['text']) },
		page().layout,
		{ rules: true, styles: ['$reports/lib/styles/desk.css'] }
	);
	expect(source).toContain('import "$reports/lib/styles/desk.css";');
	expect(source).toContain('{#each vm.rows("note.tags", { note: row0 }) as row1 (row1.id)}');
	expect(source).toContain(
		'vm.read({"text":"{note.title}: {tag.name}"}, { note: row0, tag: row1 })'
	);
	const risky = page(layout({ text: { literal: '</script><script>' } })).layout;
	expect(compose({ Tag: part('Tag.svelte', ['text']) }, risky, { rules: true })).not.toContain(
		'"</script>'
	);
});

test('a dialog form opens, sends only named values, refreshes, closes and clears', async () => {
	const io = vi.fn(async (_query: Record<string, string>, body?: object) =>
		body ? { ok: true } : { notes: [{ id: 'a', title: 'First', tags: [], secret: 'no' }] }
	);
	const plan = page();
	const state = pageState(plan);
	const { vm, start, stop } = pageRunner({ page: 'desk', plan, io, modules: {}, state });
	await start();
	expect(state.data.notes).toEqual({ rows: [{ id: 'a', title: 'First', tags: [] }] });
	const act = (name: string, event?: unknown, args?: object) =>
		(vm.read('actions.' + name) as (event: unknown, args?: object) => Promise<void>)(event, args);
	await act('edit');
	expect(state.local.open).toBe(true);
	expect(vm.read('actions.save')).toBeUndefined();
	await act('type', 'Buy tea');
	const save = vm.read({ action: 'save', with: { id: 'note.id' } }, { note: { id: 'a' } });
	await (save as () => Promise<void>)();
	expect(io).toHaveBeenCalledWith(
		{ page: 'desk', operation: 'saveNote' },
		{ title: 'Buy tea', id: 'a', kind: 'desk' }
	);
	expect(io).toHaveBeenCalledTimes(3);
	expect(state.local.open).toBe(false);
	expect(state.form.note).toEqual({ title: '', done: false });
	await act('type', 'Kept');
	io.mockRejectedValueOnce(Error('offline'));
	await act('save', undefined, { id: 'a' });
	expect(state.form.note!.title).toBe('Kept');
	expect(state.page.failure).toBe('Could not confirm this change. Reload to check.');
	stop();
});

test('an object can never be sent in place of a value', async () => {
	const io = vi.fn(async () => ({}));
	const plan = page();
	const state = pageState(plan);
	state.form.note!.title = 'x';
	const { vm } = pageRunner({ page: 'desk', plan, io, modules: {}, state });
	const save = vm.read('actions.save') as (event: unknown, args: object) => Promise<void>;
	await save(undefined, { id: { unexpected: true } });
	expect(io).not.toHaveBeenCalled();
	expect(state.page.failure).not.toBe('');
});
