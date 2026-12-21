import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { afterEach, expect, test } from 'vitest';

const roots: string[] = [];
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

// Only SvelteKit writes the settings file the preview build reads.
const fakeBun = `#!/bin/sh
case "$*" in
	*"svelte-kit sync"*) mkdir -p .svelte-kit && echo '{}' > .svelte-kit/tsconfig.json ;;
	*preview.config.ts*) test -f .svelte-kit/tsconfig.json || { echo 'missing tsconfig' >&2; exit 1; } ;;
esac
`;

function freshCheckout() {
	const root = mkdtempSync(join(tmpdir(), 'hub-build-'));
	roots.push(root);
	mkdirSync(join(root, 'packages/hub'), { recursive: true });
	mkdirSync(join(root, 'bin'));
	writeFileSync(join(root, 'bin/bun'), fakeBun);
	chmodSync(join(root, 'bin/bun'), 0o755);
	const git = (...args: string[]) => execFileSync('git', args, { cwd: root, stdio: 'pipe' });
	git('init', '-q');
	git(
		'-c',
		'user.name=t',
		'-c',
		'user.email=t@example.test',
		'commit',
		'-q',
		'--allow-empty',
		'-m',
		'x'
	);
	return root;
}

function build(root: string, calls: string) {
	const bun = execFileSync('which', ['bun'], { encoding: 'utf8' }).trim();
	const from = (file: string) => JSON.stringify(resolve('scripts/shared-checks', file));
	return spawnSync(
		bun,
		[
			'-e',
			`const { buildHub, buildPreview } = await import(${from('checkUnitBuild.ts')}); const root = ${JSON.stringify(root)}; ${calls}`
		],
		{
			cwd: root,
			encoding: 'utf8',
			env: { ...process.env, PATH: join(root, 'bin') + delimiter + process.env.PATH }
		}
	);
}

test.each([
	['the full build', 'await buildHub(root);'],
	['the live preview', 'await buildPreview(root);']
])('%s works in a checkout SvelteKit has never prepared', (_name, calls) => {
	const root = freshCheckout();
	const result = build(root, calls);
	expect(result.stderr).not.toContain('missing tsconfig');
	expect(result.status).toBe(0);
	expect(existsSync(join(root, 'packages/hub/.svelte-kit/tsconfig.json'))).toBe(true);
});
