import { createHash } from 'node:crypto';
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

export function configureTestProfile(root: string, node = 'harbor-mbp-2') {
	const profile = join(root, 'profile', '.config', 'harness');
	mkdirSync(profile, { recursive: true });
	writeFileSync(join(profile, 'tracker.json'), JSON.stringify({ node }));
}

const target = 'packages/reports/src/Header.svelte';
const planSha256 = 'a'.repeat(64);
const section = { part: 'Header', componentName: 'Header', content: 'Show account actions' };
const header = { ...section, target, path: target, sharedDependencies: [], planSha256 };
const path = 'src/Footer.svelte';
const footer = { ...header, part: 'Footer', componentName: 'Footer', target: path, path };
const markup = '<footer data-part="Footer">Help</footer>';
const footerMarkup =
	`<script lang="ts">let {label='Help'}:{label:string}=$props();</script>` + markup;
const files = [
	{ path, content: footerMarkup },
	{ path: target, content: '<header data-part="Header">My account</header>' }
];

export const partFixture = {
	target,
	header,
	footer,
	path,
	files,
	planSha256,
	section,
	markup,
	footerMarkup
};

export const digest = (text: string | Buffer) => createHash('sha256').update(text).digest('hex');
export function partRequest(
	code = JSON.stringify({ files }, null, 2),
	prepared = [header, footer]
) {
	return {
		part: header.part,
		target,
		planSha256,
		'prepared-targets': prepared,
		'judge-rows': prepared.map((row) => ({ ...row, status: 'pending-review' })),
		'ui-part-code': code,
		'module-test-result': { ok: true, passed: true, codeSha256: digest(code) }
	};
}
