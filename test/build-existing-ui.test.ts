import { expect, test } from 'vitest';
import {
	applyStyles,
	editableSelectors
} from '../src/commands/development-tooling/factory-command/UIRefineFactory/existingUiStyles';
import { applyUsableStyles } from '../src/commands/development-tooling/factory-command/UIRefineFactory/existingUiUsableStyles';
const css = '.task { gap: 8px; color: #fff; }';
test('refinement only alters existing presentation values, never source or wiring', () => {
	const files = new Map([['tasks.css', css]]);
	const edit = {
		file: 'tasks.css',
		condition: '',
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
			{
				file: 'Box.svelte',
				condition: '',
				selector: '.box',
				property: 'padding',
				before: '24px',
				after: '16px'
			}
		]).get('Box.svelte')
	).toBe(svelte.replace('24px', '16px'));
});
test('one unusable edit does not discard the rest of the answer', () => {
	const source = '.task { gap: 8px; }\n.btn { color: red; }\n.btn { color: blue; }';
	const files = new Map([['tasks.css', source]]);
	const good = {
		file: 'tasks.css',
		condition: '',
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

test('an edit changes only the rule under its own condition', () => {
	const phone = '@media (max-width: 760px)';
	const source = `.a { gap: 8px; }
${phone} { .a { gap: 8px; } @supports (gap: 1px) { .a { gap: 8px; } } }
@keyframes in { from { opacity: 0; } }
.a:hover { color: red; .b { color: red; } }`;
	const files = new Map([['a.css', source]]);
	const nested = phone + ' / @supports (gap: 1px)';
	expect(editableSelectors('a.css', source)).toEqual([
		{ file: 'a.css', condition: '', selector: '.a' },
		{ file: 'a.css', condition: phone, selector: '.a' },
		{ file: 'a.css', condition: nested, selector: '.a' },
		{ file: 'a.css', condition: '', selector: '.a:hover' }
	]);
	const edit = { file: 'a.css', selector: '.a', property: 'gap', before: '8px', after: '4px' };
	expect(applyStyles(files, [{ ...edit, condition: phone }]).get('a.css')).toBe(
		source.replace(phone + ' { .a { gap: 8px', phone + ' { .a { gap: 4px')
	);
	expect(applyStyles(files, [{ ...edit, condition: nested }]).get('a.css')).toBe(
		source.replace('1px) { .a { gap: 8px', '1px) { .a { gap: 4px')
	);
	const { changes, skipped } = applyUsableStyles(files, [
		edit,
		{ ...edit, condition: '@media print' },
		{ ...edit, condition: '', before: '' }
	]);
	expect(changes).toEqual([]);
	expect(skipped).toHaveLength(3);
});
