import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { withTempDir } from './temporary';
import { runLanding } from './trackerLandingCliRun';
import {
	fixtureConfig,
	fixtureTrackerJson,
	freeTrackerPorts,
	loopback,
	startTrackerFixture,
	trackerFixtureFiles,
	writeTrackerFixture
} from './trackerNodeProcess';

// Records the checkout, argv and requested exit code handed off by `tracker land` (5cd33bb44b).
const handoffFixture = `import { writeFileSync } from 'node:fs';
const record = { cwd: process.cwd(), argv: process.argv.slice(2) };
writeFileSync(process.env.FIXTURE_REPO + '/handoff.json', JSON.stringify(record));
process.exit(Number(process.env.FIXTURE_EXIT ?? '0'));
`;

function prepare(root: string) {
	const cwd = join(root, 'author');
	const bin = join(root, 'bin');
	mkdirSync(join(cwd, 'src/cli'), { recursive: true });
	mkdirSync(bin);
	execFileSync('/usr/bin/git', ['-C', cwd, 'init', '-q', '--initial-branch=dev']);
	writeFileSync(join(cwd, 'src/cli/index.ts'), handoffFixture);
	// Only remote URL discovery is substituted; `git rev-parse --show-toplevel` uses the real git.
	writeFileSync(
		join(bin, 'git'),
		'#!/bin/sh\nif test "$1" = remote && test "$2" = get-url; then echo https://github.com/fixture/project; else exec /usr/bin/git "$@"; fi\n',
		{ mode: 0o700 }
	);
	return { cwd, bin };
}

function assertHandoff(
	spoke: Parameters<typeof runLanding>[0],
	root: string,
	checkout: ReturnType<typeof prepare>,
	id: string
) {
	const handoff = () => JSON.parse(readFileSync(join(root, 'handoff.json'), 'utf8'));
	const ok = runLanding(spoke, { root, checkout, id, isDraft: false, base: 'dev' }, [
		'--reconcile'
	]);
	expect(ok.status).toBe(0);
	expect(handoff()).toEqual({
		cwd: checkout.cwd,
		argv: ['land', '7', '--reconcile', '--item', id]
	});
	const failed = runLanding(
		spoke,
		{ root, checkout, id, isDraft: false, base: 'dev' },
		['--direct'],
		7
	);
	expect(failed.status).toBe(7);
	expect(handoff()).toEqual({ cwd: checkout.cwd, argv: ['land', '7', '--direct', '--item', id] });
}

export async function proveTrackerLandingCli() {
	await withTempDir('hnt-landing-', async (temporary) => {
		const root = realpathSync(temporary);
		trackerFixtureFiles(root);
		const [api, sync, spokeApi] = await freeTrackerPorts(3);
		const hub = writeTrackerFixture(root, {
			...fixtureConfig(root, 'synthetic-hub', api),
			role: 'hub',
			syncPort: sync
		});
		const checkout = prepare(root);
		const spoke = writeTrackerFixture(root, {
			...fixtureConfig(root, 'synthetic-spoke', spokeApi),
			role: 'spoke',
			upstream: { url: loopback(sync) }
		});
		const server = await startTrackerFixture(hub);
		let remote: Awaited<ReturnType<typeof startTrackerFixture>> | undefined;
		try {
			const { id } = await fixtureTrackerJson(hub, [
				'add',
				'Synthetic isolated landing',
				'--later'
			]);
			remote = await startTrackerFixture(spoke);
			await expect
				.poll(
					async () =>
						(await fixtureTrackerJson(spoke, ['list'])).map((item: { id: string }) => item.id),
					{ timeout: 8000 }
				)
				.toContain(id);
			assertHandoff(spoke, root, checkout, id);
		} finally {
			await remote?.stop();
			await server.stop();
		}
	});
}
