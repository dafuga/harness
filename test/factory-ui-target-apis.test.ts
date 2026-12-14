import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, test } from 'vitest';
import { withTempRepo } from './support/temporary';
import type { TemporaryRepo } from './support/temporary.types';
import {
	readUiTargetApis as read,
	assertUiTargetApis as check
} from '../src/commands/development-tooling/factory-command/factoryRunUiTargetApis';

const path = 'packages/example/src/shared/Frame.svelte';
const row = {
	part: 'card',
	path,
	target: path,
	componentName: 'Frame',
	content: 'design only',
	sharedDependencies: [],
	planSha256: 'c'.repeat(64)
};
const script = (fields: string, keys = 'heading, count, rows') =>
	'<script lang="ts">let { ' + keys + ' }: { ' + fields + ' } = $props();</script>';
const fields =
	'heading:string; count:string; rows:{title:string; dueLabel:string; sourceLabel:string}[]';
const source = `<!-- <script>export let decoy</script> -->
<script module lang="ts">export const example={token:'NO_MODULE_VALUES'};</script>
<script lang="ts">
 throw new Error('NEVER_EXECUTE');
 let {heading,count,rows=[]}: {heading:string; count: /* NO_COMMENT */ string; rows:{title:string; dueLabel:string; sourceLabel:string}[] }=$props();
</script><section>NO_MARKUP</section>`;
function pin({ root, git }: TemporaryRepo, html = source) {
	mkdirSync(dirname(join(root, path)), { recursive: true });
	writeFileSync(join(root, path), html);
	git('add', '--', path);
	git('commit', '-qm', 'pin');
	return git('rev-parse', 'HEAD');
}
const code = (content: string) => JSON.stringify({ files: [{ path, content }] });
test('readUiTargetApis binds declared props to the pinned blob and ignores changed HEAD, worktree and examples', () =>
	withTempRepo((repo) => {
		const commit = pin(repo);
		const blob = repo.git('rev-parse', commit + ':' + path);
		pin(repo, '<main>changed HEAD</main>');
		writeFileSync(join(repo.root, path), 'not a component');
		const facts = read(repo.root, commit, [row, { ...row, part: 'summary' }]);
		expect(facts).toMatchObject([
			{
				path,
				componentName: 'Frame',
				blob,
				declaration: expect.stringContaining('$props()'),
				props: [
					{ name: 'heading', type: 'string', optional: false },
					{ name: 'count', type: 'string', optional: false },
					{
						name: 'rows',
						type: '{ title: string; dueLabel: string; sourceLabel: string }[]',
						optional: false
					}
				]
			}
		]);
	}));
test('allows standalone fallback values, optional additions and reordered bindings', () =>
	withTempRepo((repo) => {
		const commit = pin(repo);
		const next = script(
			'count:string; ' + fields.replace('count:string;', '') + '; hint?:string',
			"count='3', heading='', rows=[], hint"
		);
		expect(() => check(repo.root, commit, [row], code(next))).not.toThrow();
	}));
test('rejects removed, weakened, unbound, renamed and structurally incompatible declarations', () =>
	withTempRepo((repo) => {
		const commit = pin(repo);
		for (const content of [
			'<p>lost API</p>',
			script(fields.replace('count:string', 'count:number')),
			script(fields.replace('heading:', 'heading?:')),
			script(fields.replace('dueLabel', 'due')),
			script(fields, 'heading, rows'),
			script(fields + ';more:string', 'heading,count,rows,more'),
			script(fields.replace('string', 'any')),
			script(fields.replace('rows:', 'items:'), 'heading,count,items')
		])
			expect(() => check(repo.root, commit, [row], code(content))).toThrow();
		for (const files of [
			[],
			[{ path: 'src/Other.svelte', content: source }],
			[
				{ path, content: source },
				{ path, content: source }
			]
		])
			expect(() => check(repo.root, commit, [row], JSON.stringify({ files }))).toThrow();
	}));
test('refuses arbitrary paths, bad pins and ambiguous identities without following symlinks', () =>
	withTempRepo((repo) => {
		const commit = pin(repo);
		for (const ref of [
			'HEAD',
			commit.slice(0, 12),
			repo.git('rev-parse', commit + '^{tree}'),
			'0'.repeat(40)
		])
			expect(() => read(repo.root, ref, [row])).toThrow();
		for (const p of [
			'../Frame.svelte',
			'src/../Frame.svelte',
			'/src/Frame.svelte',
			'src/:*/Frame.svelte',
			'src/Frame.ts',
			'private/Frame.svelte',
			'src/Other.svelte'
		])
			expect(() => read(repo.root, commit, [{ ...row, path: p, target: p }])).toThrow();
		expect(() => read(repo.root, commit, [{ ...row, target: 'src/Other.svelte' }])).toThrow();
		expect(() => read(repo.root, commit, [row, row])).toThrow();
		expect(() =>
			read(repo.root, commit, [row, { ...row, part: 'B', planSha256: 'f'.repeat(64) }])
		).toThrow();
		const alias = 'src/Frame.svelte';
		mkdirSync(join(repo.root, 'src'));
		symlinkSync('../' + path, join(repo.root, alias));
		symlinkSync('../packages', join(repo.root, 'src/link'));
		repo.git('add', 'src');
		repo.git('commit', '-qm', 'link');
		for (const p of [alias, 'src/link/Frame.svelte'])
			expect(() =>
				read(repo.root, repo.git('rev-parse', 'HEAD'), [{ ...row, path: p, target: p }])
			).toThrow();
	}));
const siblingPath = 'packages/example/src/shared/Frame.svelte';
const siblingRow = {
	part: 'card',
	path: siblingPath,
	target: siblingPath,
	componentName: 'Frame',
	content: 'design only',
	sharedDependencies: [],
	planSha256: 'c'.repeat(64)
};
const rowsTypes =
	'export interface FrameRow {\n\ttitle: string;\n\tdueLabel?: string;\n\tonDone?(event: MouseEvent): void;\n}';
const frameTypes =
	"import type { Snippet } from 'svelte';\nimport type { FrameRow } from './rows.types';\nexport type { FrameRow };\nexport type Mode = 'list' | 'grid';\nexport interface FrameProps {\n\theading: string;\n\trows: FrameRow[];\n\tmode: Mode;\n\tcount?: string | number;\n\tonOpen?: () => void;\n\tchildren?: Snippet;\n}";
function pinSibling({ root, git }: TemporaryRepo, rows = rowsTypes) {
	mkdirSync(dirname(join(root, siblingPath)), { recursive: true });
	writeFileSync(
		join(root, siblingPath),
		'<script lang="ts">\nimport type { FrameProps } from \'./Frame.types\';\nlet { heading, rows, mode, count, onOpen, children }: FrameProps = $props();\n</script>'
	);
	writeFileSync(join(root, 'packages/example/src/shared/Frame.types.ts'), frameTypes);
	writeFileSync(join(root, 'packages/example/src/shared/rows.types.ts'), rows);
	git('add', '--', 'packages/example');
	git('commit', '-qm', 'pin sibling');
	return git('rev-parse', 'HEAD');
}
test('resolves sibling .types contracts, transitive named deps, functions and unions on the pinned blob', () =>
	withTempRepo((repo) => {
		const commit = pinSibling(repo);
		const facts = read(repo.root, commit, [siblingRow]);
		expect(facts).toMatchObject([
			{
				path: siblingPath,
				props: [
					{ name: 'heading', type: 'string', optional: false },
					{
						name: 'rows',
						type: '{ title: string; dueLabel?: string; onDone?: (MouseEvent) => void }[]',
						optional: false
					},
					{ name: 'mode', type: '"grid" | "list"', optional: false },
					{ name: 'count', type: 'number | string', optional: true },
					{ name: 'onOpen', type: '() => void', optional: true },
					{ name: 'children', type: 'Snippet', optional: true }
				]
			}
		]);
		// A changed sibling declaration at a new pin is read from that pin, never the worktree.
		pinSibling(repo, rowsTypes.replace('dueLabel?:', 'dueLabel:'));
		const changed = read(repo.root, repo.git('rev-parse', 'HEAD'), [siblingRow]);
		expect(JSON.stringify(changed)).toContain('dueLabel: string');
		expect(JSON.stringify(changed)).not.toContain('dueLabel?:');
	}));
test('new files add no API facts and imported type names never trigger reads', () =>
	withTempRepo((repo) => {
		const commit = pin(
			repo,
			`<script lang="ts">
 import type { Snippet } from 'svelte';
 import type { Tile } from './DO_NOT_READ';
 let {tiles,children}: {tiles: Tile[]; children?:Snippet}=$props();
 </script>`
		);
		const fresh = 'src/New.svelte';
		expect(
			read(repo.root, commit, [{ ...row, path: fresh, target: fresh, componentName: 'New' }])
		).toEqual([]);
		const result = read(repo.root, commit, [row]);
		expect(result).toMatchObject([
			{
				props: [
					{ name: 'tiles', type: 'Tile[]', optional: false },
					{ name: 'children', type: 'Snippet', optional: true }
				]
			}
		]);
		expect(JSON.stringify(result.map((r) => r.props))).not.toContain('DO_NOT_READ');
	}));
