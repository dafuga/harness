import { describe, expect, it } from 'vitest';
import { auditWireOnly } from '../src/audit/development-tooling/wire-only/auditWireOnly';

const target = 'packages/hub/src/components/Example.svelte';
const catalog = [
	{ source: 'packages/reports/src/components/Card.svelte', import: '$shared/Card.svelte' },
	{ source: 'packages/hub/src/components/Local.svelte', import: '' },
	{ source: 'packages/hub/src/lib/atoms/HtmlDiv.svelte', import: '', atom: 'hx-div' }
];
const script = `<!-- @harness-tier molecule -->
<!-- @harness-atoms ../lib/atoms -->
<script lang="ts">
	import Card from '$shared/Card.svelte';
	import Local from './Local.svelte';
</script>`;

const rules = (source: string) =>
	auditWireOnly({ target, source, catalog }).map((finding) => finding.rule);

describe('wire-only composition', () => {
	it('accepts catalog components and atoms with scoped token-based layout', () => {
		expect(
			rules(`${script}
			<hx-div class="stack"><Card><Local /></Card></hx-div>
			<style>.stack { display: grid; gap: var(--hx-space-3); width: 100%; }</style>
		`)
		).toEqual([]);
	});

	it.each([
		['<div />', 'wire-native-element'],
		['<svelte:element this={"div"} />', 'wire-native-element'],
		['<custom-element />', 'wire-native-element'],
		['<hx-button />', 'wire-catalog-atom'],
		['<hx-div style="color: red" />', 'wire-inline-style'],
		['<Card style:color={"red"} />', 'wire-inline-style'],
		['<hx-div {...attributes} />', 'wire-inline-style'],
		['{@html value}', 'wire-native-element'],
		['<Unknown />', 'wire-catalog-component'],
		['<svelte:component this={Unknown} />', 'wire-catalog-component'],
		['<style>.stack { color: var(--hx-ink); }</style>', 'wire-style'],
		['<style>.stack { gap: 12px; }</style>', 'wire-style'],
		['<style>.stack { gap: var(--hx-space-3, 12px); }</style>', 'wire-style'],
		['<style>:global(body) { display: grid; }</style>', 'wire-style'],
		['<style>@import "./theme.css";</style>', 'wire-style']
	])('rejects %s', (markup, rule) => {
		expect(rules(`${script}${markup}`)).toContain(rule);
	});

	it('rejects unknown static, dynamic and module-script loads', () => {
		const findings = rules(`
			<script module>export { default as Other } from './Other.svelte';</script>
			<script>
				import Hidden from './Hidden.svelte';
				const late = import('./Late.svelte');
				const required = require('./Required.svelte');
			</script>
			<Hidden />
		`);
		expect(findings.filter((rule) => rule === 'wire-catalog-import')).toHaveLength(4);
	});

	it('rejects a dynamic import in a template expression', () => {
		expect(
			rules(`${script}{#await import('./Unlisted.svelte')}{:then _module}<Card />{/await}`)
		).toContain('wire-catalog-import');
	});

	it('does not recognize an approved atom with a different library path', () => {
		expect(rules(`${script.replace('../lib/atoms', './other-atoms')}<hx-div />`)).toContain(
			'wire-catalog-atom'
		);
	});

	it('fails closed on malformed Svelte', () => {
		expect(rules('<div')).toEqual(['wire-syntax']);
	});
});
