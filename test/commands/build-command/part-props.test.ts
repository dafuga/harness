import { expect, test } from 'vitest';
import { declaredProps } from '../../../src/commands/development-tooling/build-command/partProps';
import { partSourceFixture } from './buildTaskFixture';

test('a built part is quoted by its script, never by its markup', () => {
	const quoted = declaredProps(partSourceFixture('Pill.svelte'));
	expect(quoted).toContain('its script as built:\n    let { label, tone');
	expect(quoted).not.toContain('<span');
	expect(quoted).not.toContain('export const example');
});

test('a part whose example block comes first is still quoted by its props', () => {
	const instance = '<script lang="ts">\n\tlet { done }: { done: boolean } = $props();\n</script>';
	const example = '<script module lang="ts">\n\texport const example = { done: true };\n</script>';
	const legacy = '<script context="module">\n\texport const example = { done: true };\n</script>';
	for (const source of [
		`${example}\n\n${instance}`,
		`${instance}\n\n${example}`,
		`${legacy}\n${instance}`
	]) {
		expect(declaredProps(source)).toBe(
			'its script as built:\n    let { done }: { done: boolean } = $props();'
		);
	}
	expect(declaredProps(example)).toBe('none; it takes no props');
});

test('a part without props, a missing part and a long script each say so', () => {
	expect(declaredProps('<button>Add</button>')).toBe('none; it takes no props');
	expect(declaredProps('<script>const fixed = 1;</script>')).toBe('none; it takes no props');
	expect(declaredProps(undefined)).toBe('not found on the build branch');
	const long = `<script>let { a } = $props();\n${'// filler\n'.repeat(400)}</script>`;
	const started = performance.now();
	const quoted = declaredProps(long);
	expect(performance.now() - started).toBeLessThan(100);
	expect(quoted.endsWith('… (cut)')).toBe(true);
	expect(quoted.length).toBeLessThan(2400);
});
