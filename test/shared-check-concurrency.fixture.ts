import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkClientSource, initResourceQueue } from './shared-check-result.fixture';
import { git } from './shared-checks.fixture';
import type { ConcurrencyFixture } from './shared-check-concurrency.fixture.types';

function writeRepoFile(repo: string, path: string, content: string): void {
	const file = join(repo, path);
	mkdirSync(join(file, '..'), { recursive: true });
	writeFileSync(file, content);
}

function commitVariant(repo: string, base: string, name: string): string {
	git(repo, 'switch', '-qc', name, base);
	writeRepoFile(repo, 'src/utils/values.js', `export const variant = ${JSON.stringify(name)};\n`);
	git(repo, 'add', '.');
	git(repo, 'commit', '-qm', name);
	return git(repo, 'rev-parse', 'HEAD');
}

function traceTestSource(traceDir: string, holdFile: string): string {
	return `
import { appendFileSync, existsSync, mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { variant } from '../src/utils/values.js';
const traceDir = ${JSON.stringify(traceDir)};
const holdFile = ${JSON.stringify(holdFile)};
mkdirSync(traceDir, { recursive: true });
const activeFile = join(traceDir, 'active-' + variant);
writeFileSync(activeFile, String(process.pid));
appendFileSync(join(traceDir, 'events.log'), 'start:' + variant + '\\n');
try {
	if (variant === 'c1' || variant === 'c2') {
		const deadline = Date.now() + 25_000;
		while (existsSync(holdFile) && Date.now() < deadline) await Bun.sleep(40);
	} else {
		await Bun.sleep(350);
	}
} finally {
	appendFileSync(join(traceDir, 'events.log'), 'end:' + variant + '\\n');
	unlinkSync(activeFile);
}
`;
}

export function concurrencyFixture(): ConcurrencyFixture {
	const folder = mkdtempSync(join(tmpdir(), 'harness-shared-check-cap-'));
	const repo = join(folder, 'repo');
	const home = join(folder, 'host');
	const notes = join(folder, 'tracker-notes');
	const client = join(folder, 'check-client.ts');
	const traceDir = join(folder, 'trace');
	const holdFile = join(traceDir, 'hold');
	mkdirSync(traceDir, { recursive: true });
	writeFileSync(holdFile, 'hold');
	writeFileSync(client, checkClientSource(notes));
	writeRepoFile(folder, '.config/harness/tracker.json', '{"node":"harbor-mbp-2"}');
	initResourceQueue(join(home, 'resources'));
	mkdirSync(repo);
	git(repo, 'init', '-q', '-b', 'main');
	git(repo, 'config', 'user.name', 'Check proof');
	git(repo, 'config', 'user.email', 'check-proof@example.invalid');
	writeRepoFile(
		repo,
		'harness.verify.json',
		JSON.stringify({
			schemaVersion: 1,
			setup: [],
			link: [],
			runners: { vitest: 'bun {target}' },
			timeouts: { test: 20_000 }
		})
	);
	writeRepoFile(
		repo,
		'package.json',
		JSON.stringify({ scripts: { check: `bun ${JSON.stringify(client)}` } })
	);
	writeRepoFile(repo, 'src/utils/values.js', 'export const variant = "base";\n');
	writeRepoFile(repo, 'test/affected.test.ts', traceTestSource(traceDir, holdFile));
	writeRepoFile(repo, 'eslint.config.mjs', 'export default [{}];\n');
	git(repo, 'add', '.');
	git(repo, 'commit', '-qm', 'Baseline');
	const base = git(repo, 'rev-parse', 'HEAD');
	const commits = ['c1', 'c2', 'c3', 'c4', 'c5'].map((name) => commitVariant(repo, base, name));
	git(repo, 'switch', '-q', 'main');
	return {
		folder,
		repo,
		home,
		first: commits[0],
		second: commits[1],
		failing: commits[2],
		notes,
		started: join(folder, 'combined-started'),
		traceDir,
		holdFile,
		commits
	};
}
