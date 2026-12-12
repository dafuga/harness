import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { withTempRepo } from './support/temporary';
import {
	assertUiTargetApis,
	readUiTargetApis
} from '../src/commands/development-tooling/factory-command/factoryRunUiTargetApis';

const path = 'src/Panel.svelte';
const prepared = [
	{
		part: 'panel',
		componentName: 'Panel',
		target: path,
		path,
		content: 'instructions',
		sharedDependencies: [],
		planSha256: 'c'.repeat(64)
	}
];
const props = 'scope:PanelScope;tiles:PanelTile[];label:string;slot?:Snippet';
const defaults = "scope='all',tiles=[],label='Status',slot";
const script = (binding: string, fields = props) => `<script lang="ts">
import type {Snippet} from 'svelte';
import type {PanelScope,PanelTile} from './panel.types';
let {${binding}}: {${fields}} = $props();
</script>`;
function exercise(run: (check: (source: string) => void) => void) {
	return withTempRepo(({ root, git }) => {
		mkdirSync(join(root, 'src'));
		writeFileSync(join(root, path), script('scope,tiles,label,slot'));
		writeFileSync(
			join(root, 'src/panel.types.ts'),
			"export type PanelScope='all'|'mine'; export interface PanelTile {id:string;label:string}"
		);
		git('add', path, 'src/panel.types.ts');
		git('commit', '-qm', 'declared target');
		const commit = git('rev-parse', 'HEAD');
		expect(readUiTargetApis(root, commit, prepared)).toMatchObject([
			{
				props: [
					{ name: 'scope', type: 'PanelScope', optional: false },
					{ name: 'tiles', type: 'PanelTile[]', optional: false },
					{ name: 'label', type: 'string', optional: false },
					{ name: 'slot', type: 'Snippet', optional: true }
				]
			}
		]);
		run((content) =>
			assertUiTargetApis(root, commit, prepared, JSON.stringify({ files: [{ path, content }] }))
		);
	});
}
test('allows static standalone values without weakening declared types', () =>
	exercise((check) => {
		expect(() => check(script(defaults))).not.toThrow();
		expect(() =>
			check(script(defaults.replace('=[]', "=[{id:'one',label:'Status'}]")))
		).not.toThrow();
	}));
test('rejects optionality changes in both directions and substitutions for named types', () =>
	exercise((check) => {
		for (const replacement of [
			props.replace('slot?', 'slot'),
			props.replace('label:', 'label?:'),
			props.replace('PanelScope', 'string'),
			props.replace('PanelTile', 'OtherTile'),
			props.replace('Snippet', 'unknown')
		])
			expect(() => check(script(defaults, replacement))).toThrow();
	}));
test('requires safe static defaults for the isolated no-props mount', () =>
	exercise((check) => {
		for (const binding of [
			'scope,tiles,label,slot',
			defaults.replace('=[]', ''),
			defaults.replace('=[]', '=load()'),
			defaults.replace('=[]', '=[...other]'),
			defaults.replace('=[]', '=null'),
			defaults.replace('=[]', '=[{get id(){throw Error()}}]'),
			defaults.replace("'Status'", 'eval("unsafe")'),
			defaults.replace("'Status'", '123'),
			defaults.replace('slot', 'slot=run()')
		])
			expect(() => check(script(binding))).toThrow();
	}));
