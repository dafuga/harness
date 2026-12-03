import { describe, expect, test } from 'vitest';
import { propBreaks } from '../../../src/commands/development-tooling/build-command/change-check/propCompat';

const pill = (props: string, type: string) =>
	`<script lang="ts">\n\tlet { ${props} }: { ${type} } = $props();\n</script>\n\n<span>{label}</span>\n`;
const before = pill("label, tone = 'ok'", "label: string; tone?: 'ok' | 'late'");

describe('props of a shared part after an edit', () => {
	test('an added optional prop is compatible, with a default or marked optional', () => {
		const withDefault = pill(
			"label, tone = 'ok', count = 0",
			'label: string; tone?: string; count?: number'
		);
		const marked = pill(
			"label, tone = 'ok', count",
			'label: string; tone?: string; count?: number'
		);
		expect(propBreaks(before, withDefault)).toEqual([]);
		expect(propBreaks(before, marked)).toEqual([]);
		expect(propBreaks(before, before)).toEqual([]);
	});

	test('a renamed or removed prop breaks every user that passes it', () => {
		const renamed = pill("text, tone = 'ok'", 'text: string; tone?: string');
		expect(propBreaks(before, renamed)).toEqual([
			'prop "label" was removed or renamed',
			'new prop "text" is required; it must be optional'
		]);
	});

	test('a changed default and a new required prop break users that pass neither', () => {
		const changed = pill(
			"label, tone = 'late', count",
			'label: string; tone?: string; count: number'
		);
		expect(propBreaks(before, changed)).toEqual([
			"the default of prop \"tone\" changed from 'ok' to 'late'",
			'new prop "count" is required; it must be optional'
		]);
		const required = pill('label, tone', 'label: string; tone: string');
		expect(propBreaks(before, required)).toContain(
			'the default of prop "tone" changed from \'ok\' to none'
		);
	});
});

describe('props a shared part reads in other ways', () => {
	test('defaults holding objects, calls and commas are read whole; a named type marks optional props', () => {
		const rich = (extra: string) =>
			`<script lang="ts">\n\tinterface Props { rows?: string[]; at?: { x: number }; label: string; count?: number }\n\tlet { rows = ['a, b'], at = { x: 1, y: f(2, 3) }, label${extra}, ...rest }: Props = $props();\n</script>`;
		expect(propBreaks(rich(''), rich(', count'))).toEqual([]);
		expect(propBreaks(rich(''), rich('').replace('x: 1', 'x: 2'))).toEqual([
			'the default of prop "at" changed from { x: 1, y: f(2, 3) } to { x: 2, y: f(2, 3) }'
		]);
	});

	test('a part with no props may gain only optional ones; props read another way are left to the tests', () => {
		expect(propBreaks('<p>Hi</p>', pill('count = 0', 'count?: number'))).toEqual([]);
		expect(propBreaks('<p>Hi</p>', pill('label', 'label: string'))).toEqual([
			'new prop "label" is required; it must be optional'
		]);
		expect(propBreaks('<script>const props = $props();</script>', before)).toEqual([]);
	});
});
