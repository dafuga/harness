import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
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
		git('add', path);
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
const siblingPath = 'packages/example/src/shared/Frame.svelte';
const siblingRows =
	'export interface FrameRow {\n\ttitle: string;\n\tdueLabel?: string;\n\tonDone?(event: MouseEvent): void;\n}';
const siblingTypes =
	"import type { Snippet } from 'svelte';\nimport type { FrameRow } from './rows.types';\nexport type { FrameRow };\nexport type Mode = 'list' | 'grid';\nexport interface FrameProps {\n\theading: string;\n\trows: FrameRow[];\n\tmode: Mode;\n\tcount?: string | number;\n\tonOpen?: () => void;\n\tchildren?: Snippet;\n}";
const siblingDefaults = "heading='',rows=[],mode='list',count=0,onOpen,children";
const expandedFields =
	'heading:string;rows:{title:string;dueLabel?:string;onDone?:(event:MouseEvent)=>void}[];mode:"grid"|"list";count?:string|number;onOpen?:()=>void;children?:Snippet';
function exerciseSibling(run: (verify: (content: string) => void, commit: string) => void) {
	return withTempRepo(({ root, git }) => {
		mkdirSync(dirname(join(root, siblingPath)), { recursive: true });
		writeFileSync(
			join(root, siblingPath),
			'<script lang="ts">\nimport type { FrameProps } from \'./Frame.types\';\nlet {heading,rows,mode,count,onOpen,children}:FrameProps=$props();\n</script>'
		);
		writeFileSync(join(root, 'packages/example/src/shared/Frame.types.ts'), siblingTypes);
		writeFileSync(join(root, 'packages/example/src/shared/rows.types.ts'), siblingRows);
		git('add', '--', 'packages/example');
		git('commit', '-qm', 'pin sibling');
		const commit = git('rev-parse', 'HEAD');
		const rows = [
			{
				part: 'card',
				path: siblingPath,
				target: siblingPath,
				componentName: 'Frame',
				content: 'x',
				sharedDependencies: [],
				planSha256: 'c'.repeat(64)
			}
		];
		run(
			(content) =>
				assertUiTargetApis(
					root,
					commit,
					rows,
					JSON.stringify({ files: [{ path: siblingPath, content }] })
				),
			commit
		);
	});
}
const siblingScript = (fields?: string) =>
	'<script lang="ts">' +
	(fields
		? 'let {' + siblingDefaults + '}:{' + fields + '}=$props();'
		: "import type { FrameProps } from './Frame.types';let {" +
			siblingDefaults +
			'}:FrameProps=$props();') +
	'</script>';
test('accepts sibling-imported and inline-expanded candidates, rejects drift, optionality and unsafe imports', () =>
	exerciseSibling((verify) => {
		expect(() => verify(siblingScript())).not.toThrow();
		expect(() => verify(siblingScript(expandedFields))).not.toThrow();
		for (const drifted of [
			expandedFields.replace('title:string', 'title:number'),
			expandedFields.replace('dueLabel?:', 'dueLabel:'),
			expandedFields.replace('heading:', 'heading?:'),
			expandedFields.replace('mode:"grid"|"list"', 'mode:"grid"|"board"'),
			expandedFields.replace('(event:MouseEvent)=>void', '(event:MouseEvent)=>number'),
			expandedFields.replace('onOpen?:()=>void', 'onOpen:()=>void')
		])
			expect(() => verify(siblingScript(drifted))).toThrow();
		for (const from of ['../../../outside.types', '/etc/passwd', './Missing.types', 'svelte'])
			expect(() =>
				verify(
					'<script lang="ts">import type {FrameProps} from \'' +
						from +
						"';let {heading,rows,mode,count,onOpen,children}:FrameProps=$props();</script>"
				)
			).toThrow();
	}));
test('expands local named dependencies in candidates and rejects their drift', () =>
	exerciseSibling((verify) => {
		const local = (row: string) =>
			'<script lang="ts">interface Row {' +
			row +
			'}let {' +
			siblingDefaults +
			'}:{heading:string;rows:Row[];mode:"list"|"grid";count?:number|string;onOpen?:()=>void;children?:Snippet}=$props();</script>';
		expect(() =>
			verify(local('title:string;dueLabel?:string;onDone?:(event:MouseEvent)=>void;'))
		).not.toThrow();
		expect(() => verify(local('title:string;due:string;'))).toThrow();
	}));
