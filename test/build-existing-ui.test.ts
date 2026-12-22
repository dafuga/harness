import { expect, test } from 'vitest';
import { applyStyles } from '../src/commands/development-tooling/build-command/existingUiStyles';
import { applyUsableStyles } from '../src/commands/development-tooling/build-command/UIBuildFactory/existingUiUsableStyles';
const css = '.task { gap: 8px; color: #fff; }';
test('refinement only alters existing presentation values, never source or wiring', () => {
	const files = new Map([['tasks.css', css]]);
	const edit = {
		file: 'tasks.css',
		selector: '.task',
		property: 'gap',
		before: '8px',
		after: '10px'
	};
	expect(applyStyles(files, [edit]).get('tasks.css')).toBe(css.replace('8px', '10px'));
	for (const patch of [
		{ file: 'other.css' },
		{ selector: 'body' },
		{ property: 'display' },
		{ after: '0;display:none' },
		{ after: 'url(https://invalid)' },
		{ before: '7px' }
	]) {
		expect(() => applyStyles(files, [{ ...edit, ...patch }])).toThrow();
	}
	const svelte =
		'<script>const x = 1;</script>\n<div class="box">{x}</div>\n<style>\n.box { padding: 24px; }\n</style>\n';
	const svelteMap = new Map([['Box.svelte', svelte]]);
	expect(
		applyStyles(svelteMap, [
			{ file: 'Box.svelte', selector: '.box', property: 'padding', before: '24px', after: '16px' }
		]).get('Box.svelte')
	).toBe(svelte.replace('24px', '16px'));
});
test('one unusable edit does not discard the rest of the answer', () => {
	const source = '.task { gap: 8px; }\n.btn { color: red; }\n.btn { color: blue; }';
	const files = new Map([['tasks.css', source]]);
	const good = {
		file: 'tasks.css',
		selector: '.task',
		property: 'gap',
		before: '8px',
		after: '10px'
	};
	const repeated = { ...good, selector: '.btn', property: 'padding', before: '', after: '4px' };
	const hidden = { ...good, property: 'display', before: '', after: 'none' };
	const { changes, skipped } = applyUsableStyles(files, [repeated, good, hidden]);
	expect(changes).toEqual([['tasks.css', source.replace('8px', '10px')]]);
	expect(skipped).toHaveLength(2);
	expect(skipped[0]).toContain('ambiguous selector: .btn');
	expect(files.get('tasks.css')).toBe(source);
	expect(applyUsableStyles(files, [repeated]).changes).toEqual([]);
});
