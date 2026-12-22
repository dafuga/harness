import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import {
	refineCommitStyles,
	refineReadStyles,
	refineRestoreStyles
} from '../src/commands/development-tooling/factory-command/UIRefineFactory/refineFiles';

const contract = 'packages/reports/src/lib/projects-sessions/hub-home/hubContracts.json';
const folder = 'packages/reports/src/components/projects-sessions/hub-home/';
const card = folder + 'DemoCard.svelte';
const tokenFile = 'packages/reports/src/lib/styles/app-tokens.css';
const css = folder + 'demo.css';
const source = `<script lang="ts">
	import './demo.css';
	const label = '<b class="x">A</b>';
</script>
<b class="x">A</b>
<p>Same</p><p>Same</p>
<style>
	.x { gap: 4px; color: red; }
</style>
`;
let root = '';
const git = (...args: string[]) =>
	execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const read = (file: string) => readFileSync(join(root, file), 'utf8');

function write(file: string, text: string) {
	mkdirSync(dirname(join(root, file)), { recursive: true });
	writeFileSync(join(root, file), text);
}

beforeEach(() => {
	root = realpathSync(mkdtempSync(join(tmpdir(), 'refine-files-')));
	write(contract, JSON.stringify({ pages: {}, contracts: { a: { id: 'DemoCard' } } }));
	write(card, source);
	write(tokenFile, ':root { --hx-space-8: 8px; --hx-gold: red; }\n');
	write(css, '.y { padding: 8px; }\n');
	git('init', '-q');
	git('config', 'user.name', 'Test');
	git('config', 'user.email', 'test@example.test');
	git('add', '-A');
	git('commit', '-qm', 'start');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const tablet = '@media (min-width: 761px) and (max-width: 1000px)';
const gap = (after: string) => ({
	file: card,
	condition: '',
	selector: '.x',
	property: 'gap',
	before: '4px',
	after
});
const save = (edits: Record<string, unknown>) =>
	refineCommitStyles('', { worktree: root, files: [card, css], message: 'fix: round 1', ...edits });

test('reading lists rules of the part and its stylesheet, and markup without code', async () => {
	const { parts, tokens } = await refineReadStyles('', { worktree: root, parts: ['DemoCard'] });
	expect(tokens).toEqual([{ name: '--hx-space-8', value: '8px' }]);
	expect(parts).toHaveLength(1);
	expect(parts[0]).toMatchObject({ part: 'DemoCard', files: [card] });
	expect(parts[0].selectors).toEqual([
		{ file: card, condition: '', selector: '.x' },
		{ file: card, condition: '@media (max-width: 760px)', selector: '.x' },
		{ file: card, condition: tablet, selector: '.x' },
		{ file: css, condition: '', selector: '.y' }
	]);
	expect(parts[0].declarations).toContainEqual({
		file: css,
		condition: '',
		selector: '.y',
		property: 'padding',
		before: '8px'
	});
	expect(parts[0].markup[0].text).toMatch(/^<b class="x">A<\/b>/);
});

test('usable edits become one commit and the rest are reported', async () => {
	const start = git('rev-parse', 'HEAD');
	const result = await save({
		styles: [
			gap('6px'),
			{ ...gap('9px'), selector: '.missing' },
			{ ...gap('url(x)'), before: '6px' }
		],
		markup: [
			{ file: card, before: '<b class="x">A</b>', after: '<b class="x y">A</b>' },
			{ file: card, before: '<p>Same</p>', after: '<p>Other</p>' },
			{ file: card, before: "import './demo.css'", after: '' },
			{ file: card, before: '<p>Same</p><p>', after: '<p onclick={x}>' },
			{ file: 'packages/hub/src/other.svelte', before: 'a', after: 'b' }
		]
	});
	expect(result).toMatchObject({ commit: git('rev-parse', 'HEAD'), files: [card] });
	expect(result.skipped).toHaveLength(6);
	expect(git('rev-parse', 'HEAD^')).toBe(start);
	expect(read(card)).toContain('gap: 6px');
	expect(read(card)).toContain('<b class="x y">A</b>\n<p>Same</p><p>Same</p>');
	expect(read(card)).toContain(`const label = '<b class="x">A</b>'`);
});

test('no usable edit makes no commit', async () => {
	const start = git('rev-parse', 'HEAD');
	expect(await save({ styles: [{ ...gap('9px'), before: '5px' }] })).toMatchObject({
		commit: null,
		files: []
	});
	expect(git('rev-parse', 'HEAD')).toBe(start);
	expect(git('status', '--porcelain')).toBe('');
});

test('a refused commit leaves the files as they were', async () => {
	write('.git/hooks/pre-commit', '#!/bin/sh\nexit 1\n');
	execFileSync('chmod', ['+x', join(root, '.git/hooks/pre-commit')]);
	await expect(save({ styles: [gap('6px')] })).rejects.toThrow();
	expect(git('status', '--porcelain')).toBe('');
	expect(read(card)).toBe(source);
});

test('restoring drops only the last refine commit', async () => {
	const best = git('rev-parse', 'HEAD');
	const restore = (commit: string) => refineRestoreStyles('', { worktree: root, commit });
	await save({ styles: [gap('6px')] });
	write('notes.txt', 'mine');
	await expect(restore(best)).rejects.toThrow('other changes');
	rmSync(join(root, 'notes.txt'));
	expect(await restore(best)).toEqual({ commit: best });
	expect(read(card)).toBe(source);
	expect(await restore(best)).toEqual({ commit: best });
	await save({ styles: [gap('6px')] });
	await save({ styles: [{ ...gap('7px'), before: '6px' }] });
	await expect(restore(best)).rejects.toThrow('Only the last');
	expect(read(card)).toContain('gap: 7px');
});

test('a rule for tablet alone is written when the part had none', async () => {
	const edit = { ...gap('8px'), condition: tablet, before: '' };
	expect((await save({ styles: [{ ...edit, before: '4px' }] })).commit).toBeNull();
	expect((await save({ styles: [{ ...edit, condition: '@media print' }] })).commit).toBeNull();
	const { skipped } = await save({ styles: [edit, { ...edit, property: 'color', after: 'blue' }] });
	expect(skipped).toEqual([]);
	expect(read(card)).toContain('.x { gap: 4px; color: red; }');
	expect(read(card).replace(/\s+/g, ' ')).toMatch(
		/@media \(min-width: 761px\) and \(max-width: 1000px\) \{ \.x \{ gap: 8px; color: blue;? ?\}/
	);
	const { parts } = await refineReadStyles('', { worktree: root, parts: ['DemoCard'] });
	expect(parts[0].selectors.filter((row) => row.condition === tablet)).toHaveLength(1);
});
