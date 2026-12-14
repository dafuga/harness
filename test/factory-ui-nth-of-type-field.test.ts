import { expect, test } from 'vitest';
import { parse } from 'svelte/compiler';
import { checkBoundFieldLiterals } from '../src/commands/development-tooling/factory-command/uiWiringShellRules';

const PATH = 'packages/reports/src/built/pages/HubSettingsPage.svelte';
const BINDINGS = [
	{ kind: 'field', selector: 'section.card > div.row:nth-of-type(1)', component: PATH, prop: 'session' },
	{ kind: 'field', selector: 'section.card > div.row:nth-of-type(2)', component: PATH, prop: 'devices' },
	{ kind: 'field', selector: 'section.card > div.row:nth-of-type(3)', component: PATH, prop: 'computers' }
];

test('row 3 with dynamic {computers} passes :nth-of-type(3) literal check without false alarm on row 1', () => {
	const src = `<script lang="ts">let { session = {}, devices = [], computers = [] } = $props();</script>
<section class="card">
  <div class="row"><h2>Account</h2><p>{session.actor}</p></div>
  <div class="row"><h2>Devices</h2>{#each devices as d (d.id)}<span>{d.name}</span>{/each}</div>
  <div class="row"><h2>Computers</h2>{#each computers as c (c.id)}<span>{c.name}</span>{/each}</div>
</section>`;
	const doc = parse(src, { modern: true });
	const issues: string[] = [];
	checkBoundFieldLiterals(doc.fragment, BINDINGS, PATH, issues);
	expect(issues).toEqual([]);
});

test('row 3 with static literal text fails :nth-of-type(3) literal check', () => {
	const src = `<script lang="ts">let { session = {}, devices = [], computers = [] } = $props();</script>
<section class="card">
  <div class="row"><h2>Account</h2><p>{session.actor}</p></div>
  <div class="row"><h2>Devices</h2>{#each devices as d (d.id)}<span>{d.name}</span>{/each}</div>
  <div class="row"><h2>Computers</h2><p>MacBook Pro (hardcoded)</p></div>
</section>`;
	const doc = parse(src, { modern: true });
	const issues: string[] = [];
	checkBoundFieldLiterals(doc.fragment, BINDINGS, PATH, issues);
	expect(issues).toHaveLength(1);
	expect(issues[0]).toContain('Bound field "computers"');
	expect(issues[0]).toContain(':nth-of-type(3)');
});
