import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** A real committed API, independent of the generated candidate under review. */
export function pinUiPartTestRepo(root: string) {
	const git = (...args: string[]) =>
		execFileSync('git', args, {
			cwd: root,
			encoding: 'utf8',
			env: {
				PATH: process.env.PATH,
				GIT_CONFIG_GLOBAL: '/dev/null',
				GIT_CONFIG_NOSYSTEM: '1',
				GIT_ALLOW_PROTOCOL: ''
			}
		}).trim();
	git('init', '-q');
	mkdirSync(join(root, 'src'));
	writeFileSync(
		join(root, 'src/Footer.svelte'),
		'<script lang="ts">let {label}:{label:string}=$props();</script>'
	);
	git('add', '--', 'src/Footer.svelte');
	git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'pin');
	return git('rev-parse', 'HEAD');
}

export function configureTestProfile(root: string) {
	const profile = join(root, 'profile', '.config', 'harness');
	mkdirSync(profile, { recursive: true });
	writeFileSync(
		join(profile, 'tracker.json'),
		JSON.stringify({ node: 'test-render-worker', role: 'spoke', uiRenderHost: 'test-render-worker' })
	);
}
