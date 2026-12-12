import { execFileSync } from 'node:child_process';
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { readUiStyleCatalog } from '../src/commands/development-tooling/factory-command/factoryUiStyleCatalog';

const stylesheet = 'packages/reports/src/lib/styles/app-tokens.css';
const config = 'packages/reports/src/configs/shared-primitives/appStyleTokensConfig.ts';
const canonical = readFileSync(config, 'utf8');
const css = `:root {
	/* --hx-breakpoint-fake: 600px; */
	--hx-color-a: var(--hx-reference-only);
	--hx-breakpoint-phone: 560px;
	--hx-breakpoint-short: 560px;
}`;
const roots: string[] = [];

afterEach(() => {
	vi.unstubAllEnvs();
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function repository(source = css, settings = canonical) {
	const root = mkdtempSync(join(tmpdir(), 'factory-styles-'));
	roots.push(root);
	const git = (...args: string[]) =>
		execFileSync('git', args, {
			cwd: root,
			encoding: 'utf8',
			env: { PATH: process.env.PATH }
		}).trim();
	git('init', '-q');
	function save(path: string, contents: string) {
		mkdirSync(dirname(join(root, path)), { recursive: true });
		writeFileSync(join(root, path), contents);
	}
	function commit() {
		git('add', '.');
		git('-c', 'user.name=Test', '-c', 'user.email=test@example.org', 'commit', '-qm', 'catalog');
		return git('rev-parse', 'HEAD');
	}
	save(stylesheet, source);
	save(config, settings);
	return { root, git, save, commit, oid: commit() };
}

test('reads the real shared catalog and only approved widths from committed sources', () => {
	const { root, oid } = repository(readFileSync(stylesheet, 'utf8'));
	const { tokens, breakpoints } = readUiStyleCatalog(root, oid);
	expect(tokens).toEqual(
		expect.arrayContaining([
			'--hx-color-primary',
			'--hx-color-surface',
			'--hx-color-text-muted',
			'--hx-space-inline',
			'--hx-space-control',
			'--hx-radius-control',
			'--hx-breakpoint-phone'
		])
	);
	expect(tokens.every((name) => name.startsWith('--hx-'))).toBe(true);
	expect(breakpoints).toEqual(expect.arrayContaining([360, 480, 560, 720, 900, 1420, 1800]));
	expect(breakpoints).not.toContain(600);
});

test('ignores later commits, replacements, dirty files and ambient repository overrides', () => {
	const { root, oid, git, save, commit } = repository();
	save(stylesheet, css.replace('color-a', 'color-b').replaceAll('560', '640'));
	const later = commit();
	save(stylesheet, 'broken');
	save(config, 'broken');
	git('replace', oid, later);
	const foreign = repository('broken');
	vi.stubEnv('GIT_DIR', join(foreign.root, '.git'));
	vi.stubEnv('GIT_OBJECT_DIRECTORY', join(foreign.root, '.git/objects'));
	const originalPath = process.env.PATH;
	const old = join(root, 'old');
	mkdirSync(old);
	writeFileSync(
		join(old, 'git'),
		`#!/bin/sh
case " $* " in
	*" --no-lazy-fetch "*) exit 129 ;;
	*) echo unsafe > unsafe-read; exit 1 ;;
esac
`,
		{ mode: 0o755 }
	);
	vi.stubEnv('PATH', old);
	expect(() => readUiStyleCatalog(root, oid)).toThrow();
	expect(existsSync(join(root, 'unsafe-read'))).toBe(false);
	vi.stubEnv('PATH', [old, originalPath].join(delimiter));
	const first = readUiStyleCatalog(root, oid);
	expect(first.tokens.sort()).toEqual([
		'--hx-breakpoint-phone',
		'--hx-breakpoint-short',
		'--hx-color-a'
	]);
	expect(first.breakpoints).toEqual([560]);
	expect(readUiStyleCatalog(root, later).breakpoints).toEqual([640]);
});

test('requires a full local commit object even for names resolving to commits', () => {
	const { root, oid, git } = repository();
	const tree = git('rev-parse', 'HEAD^{tree}');
	const blob = git('rev-parse', 'HEAD:' + stylesheet);
	const otherWidth = 'a'.repeat(64);
	git('branch', otherWidth);
	for (const ref of ['HEAD', oid.slice(0, 12), oid + '^{}', otherWidth, tree, '0'.repeat(40)]) {
		expect(() => readUiStyleCatalog(root, ref)).toThrow();
	}
	git('config', 'remote.origin.url', 'file://' + root);
	git('config', 'remote.origin.promisor', 'true');
	git('config', 'remote.origin.uploadpack', 'touch fetch-attempt && false');
	rmSync(join(root, '.git/objects', blob.slice(0, 2), blob.slice(2)));
	expect(() => readUiStyleCatalog(root, oid)).toThrow();
	expect(existsSync(join(root, 'fetch-attempt'))).toBe(false);
});

test.each([stylesheet, config])('rejects missing and symlinked %s as catalog inputs', (path) => {
	const { root, commit } = repository();
	rmSync(join(root, path));
	const missing = commit();
	symlinkSync(path === stylesheet ? css : 'real-config.ts', join(root, path));
	const linked = commit();
	for (const oid of [missing, linked]) expect(() => readUiStyleCatalog(root, oid)).toThrow();
});

test.each([
	'',
	':root {}',
	':root { --hx-color-a: red; }',
	css.replace(':root', 'body'),
	css.replace('560px', '56em'),
	css.replace('560px', '0px'),
	css.replace('560px', '560px junk'),
	css.replace('color-a', 'breakpoint-phone'),
	css.replace('var(--hx-reference-only)', ''),
	css.slice(0, -1),
	'@import "other.css";' + css,
	css.replace('var(', 'url('),
	css.replace('color-a', 'bad name'),
	css.replace('color-a', 'color-a: red; --hx-color-a')
])('refuses malformed or unsafe CSS case %#', (source) => {
	const { root, oid } = repository(source);
	expect(() => readUiStyleCatalog(root, oid)).toThrow();
});

test.each([
	'',
	canonical.replace(stylesheet, '../other.css'),
	canonical + '\nthrow new Error("untrusted");',
	canonical.replace('tokenFile:', 'tokenFile: "elsewhere", tokenFile:'),
	canonical.replace('tokenFile:', 'tokenFile: getPath(), ignored:'),
	canonical.replace('^--hx-breakpoint-', '^--hx-other-'),
	canonical.slice(0, -20)
])('rejects invalid or executable config case %#', (settings) => {
	const { root, oid } = repository(css, settings);
	expect(() => readUiStyleCatalog(root, oid)).toThrow();
});
