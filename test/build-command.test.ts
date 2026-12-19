import { spawnSync } from 'node:child_process';
import {
	checkSnapshot,
	frameSnapshot,
	hubSnapshot
} from '../src/commands/development-tooling/build-command/designHubSnapshot';
import { cp, mkdir, readdir, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { runHarness } from './support/cli';
import { withTempRepo } from './support/temporary';
import { seedArtboard } from './support/build-plan-fixture';

/** A Tracker that knows no review, so planning never reads the real Tracker of this computer. */
async function offlineTracker(root: string) {
	const dir = join(root, 'fixture-bin');
	await mkdir(dir, { recursive: true });
	await writeFile(join(dir, 'tracker'), '#!/bin/sh\necho "fixture item"\n', { mode: 0o755 });
	return { PATH: dir + ':' + process.env.PATH };
}

async function refusedPlan(root: string, kind: string, name: string, env: Record<string, string>) {
	const result = await runHarness(['plan', kind, name], root, false, env);
	expect(result.exitCode).toBe(1);
	const receipt = JSON.parse(result.stdout);
	expect(receipt).toMatchObject({
		name: 'UIPlanFactory',
		mode: 'live',
		status: 'failed',
		stoppedAt: 'load-and-capture',
		modelCalls: 0,
		paidCalls: 0,
		costUsd: 0
	});
	expect(receipt.steps.find((s: { stepId: string }) => s.stepId === 'load-and-capture')).toEqual(
		expect.objectContaining({
			status: 'failed',
			errorCode: 'INVALID_INPUT',
			error: 'approved page or module design manifest is missing'
		})
	);
}

test(
	'page planning requires its exact approved design even when a similarly named canvas exists',
	() =>
		withTempRepo(async ({ root, git }) => {
			await seedArtboard(root);
			git('add', '.');
			git('commit', '-qm', 'artboard without approval');
			const refs = git('show-ref');
			const env = await offlineTracker(root);
			await refusedPlan(root, 'page', 'ExamplePage', env);
			await refusedPlan(root, 'component', 'NewCard', env);
			expect(git('show-ref')).toBe(refs);
		}),
	30000
);

test(
	'pinned Hub snapshots admit both current pages as offline design frames',
	() =>
		withTempRepo(async ({ root, git }) => {
			// Harness verifies a Git-free export. Stage its real Hub inputs at a full revision.
			for (const source of ['packages/hub/src/built', 'packages/reports/src/lib/styles']) {
				await cp(source, join(root, source), { recursive: true });
			}
			git('add', 'packages');
			git('commit', '-qm', 'Stage current Hub');
			const pin = git('rev-parse', 'HEAD');
			await symlink(join(process.cwd(), 'node_modules'), join(root, 'node_modules'), 'dir');
			const before = await readdir(root);
			const generate = (revision: string) =>
				spawnSync(
					'node',
					['--experimental-strip-types', 'scripts/snapshot-hub-design.ts', root, revision],
					{
						encoding: 'utf8',
						env: { ...process.env, HARNESS_HUB_DESIGN_DIR: join(root, '.cache/harness/hub-design') }
					}
				);
			const wrong = generate('0'.repeat(40));
			expect(wrong.status).not.toBe(0);
			expect(wrong.stderr).toContain('Wrong Hub revision');
			expect(await readdir(root)).toEqual(before);
			const result = generate(pin);
			expect(result.status, result.stderr).toBe(0);
			for (const [slot, page, marker] of [
				['account', 'home', 'aria-label="Overview"'],
				['task-card', 'tasks', 'aria-label="Tasks list"']
			]) {
				const data = hubSnapshot(root, 'HubWidget', { 'hub-slot': slot, 'hub-build': pin });
				if (!data) throw Error('Missing ' + page);
				expect(data).toMatchObject({ page, revision: pin });
				expect(data.frame).toContain(marker);
				expect(data.frame).toContain('aria-label="Open feedback"');
				expect(data.frame).not.toMatch(/DRAFT_SLOT|\shref=/);
				expect(data.tokens).toContain('--hx-color-text:');
				expect(data.css).toContain('.hub-shell');
				const head = '<meta name="artboard-size" content="1440x900">';
				checkSnapshot(data, frameSnapshot(data, head, '<main>Sample</main>', ''));
			}
		}),
	30000
);
