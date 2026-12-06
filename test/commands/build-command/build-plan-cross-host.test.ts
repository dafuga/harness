import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { publishRun } from '../../../src/commands/development-tooling/build-command/designPlanArtboard';
import { checkPlanApproval } from '../../../src/commands/development-tooling/build-command/planApprovalGate';
import { postPlanReview } from '../../../src/commands/development-tooling/build-command/planReviewPost';
import { publishedBuildPlan } from '../../../src/commands/development-tooling/build-command/publishedBuildPlan';
import { withTempDir } from '../../support/temporary';
import {
	answer,
	cropPng,
	fakeTracker,
	folder,
	marks,
	planResult,
	revision
} from './planApprovalFixture';

const gitIn = (cwd: string, ...args: string[]) =>
	execFileSync('git', args, {
		cwd,
		encoding: 'utf8',
		env: {
			...process.env,
			GIT_AUTHOR_NAME: 'Harness Fixture',
			GIT_AUTHOR_EMAIL: 'harness-fixture@example.invalid',
			GIT_COMMITTER_NAME: 'Harness Fixture',
			GIT_COMMITTER_EMAIL: 'harness-fixture@example.invalid'
		}
	}).trim();

async function seedCrossHostPlan(tmp: string, page: string) {
	const origin = join(tmp, 'origin.git');
	const hostA = join(tmp, 'host-a');
	const hostB = join(tmp, 'host-b');
	await mkdir(origin, { recursive: true });
	await mkdir(hostA, { recursive: true });
	gitIn(origin, 'init', '--bare', '-q', '-b', 'main');
	gitIn(hostA, 'init', '-q', '-b', 'main');
	gitIn(hostA, 'remote', 'add', 'origin', origin);
	await writeFile(join(hostA, 'README.md'), 'seed\n');
	gitIn(hostA, 'add', '.');
	gitIn(hostA, 'commit', '-qm', 'chore: seed repo');
	gitIn(hostA, 'push', '-q', 'origin', 'main');

	const run = folder(page);
	await mkdir(join(hostA, run), { recursive: true });
	await mkdir(join(hostA, 'designs/pages'), { recursive: true });
	const design = { decision: 'approved', revision, artboards: [{ path: 'designs/x/a.html' }] };
	await writeFile(join(hostA, 'designs/pages', page + '.json'), JSON.stringify(design));
	const result = planResult(page);
	await writeFile(join(hostA, run, 'run.json'), JSON.stringify({ result }));
	for (const [index, image] of ['artboard-0', 'main-0', 'shared-0', 'shared-1'].entries())
		await writeFile(join(hostA, run, image + '.png'), cropPng(800 + index * 40, 300));
	await publishRun(hostA, join(hostA, run), run);
	const pub = JSON.parse(await readFile(join(hostA, run, 'publication.json'), 'utf8')) as {
		commit: string;
		ref: string;
	};
	await writeFile(join(hostA, run, 'shared-components.json'), JSON.stringify(marks(page)));
	return { origin, hostA, hostB, run, result, pub };
}

async function reviewAndPush(
	hostA: string,
	page: string,
	run: string,
	result: ReturnType<typeof planResult>
) {
	const posted = await postPlanReview(
		hostA,
		{ ...result, folder: run },
		{ call: fakeTracker([]), marks: marks(page) }
	);
	gitIn(hostA, 'add', '.');
	gitIn(hostA, 'commit', '-qm', 'chore: commit reviewed plan');
	gitIn(hostA, 'push', '-q', 'origin', 'main');
	return posted;
}

describe('cross-host plan publication and approval check', () => {
	test('publishRun pushes plan ref to origin and another host fetches it during checkPlanApproval', () =>
		withTempDir('harness-cross-host-plan-', async (tmp) => {
			const page = 'VaultSettingsPage';
			const { origin, hostA, hostB, run, result, pub } = await seedCrossHostPlan(tmp, page);
			expect(gitIn(origin, 'rev-parse', pub.ref)).toBe(pub.commit);
			const posted = await reviewAndPush(hostA, page, run, result);

			gitIn(tmp, 'clone', '--no-local', '-q', origin, hostB);
			expect(() => gitIn(hostB, 'cat-file', '-e', `${pub.commit}^{commit}`)).toThrow();
			const plan = (await publishedBuildPlan(hostB, page))!;
			await expect(
				checkPlanApproval(hostB, plan, async () => answer(posted.question))
			).resolves.toBeUndefined();
			expect(gitIn(hostB, 'rev-parse', pub.ref)).toBe(pub.commit);
		}));

	test('checkPlanApproval still fails clearly when the plan ref is absent on both host and origin', () =>
		withTempDir('harness-cross-host-missing-', async (tmp) => {
			const page = 'VaultSettingsPage';
			const { origin, hostA, hostB, run, result, pub } = await seedCrossHostPlan(tmp, page);
			const posted = await reviewAndPush(hostA, page, run, result);
			gitIn(origin, 'update-ref', '-d', pub.ref);

			gitIn(tmp, 'clone', '--no-local', '-q', origin, hostB);
			const plan = (await publishedBuildPlan(hostB, page))!;
			await expect(
				checkPlanApproval(hostB, plan, async () => answer(posted.question))
			).rejects.toThrow(/is not here\. Fetch refs\/harness\/build-plans\//);
		}));

	test('postPlanReview pushes an unpushed local plan ref so another host can approve it', () =>
		withTempDir('harness-cross-host-repost-', async (tmp) => {
			const page = 'VaultSettingsPage';
			const { origin, hostA, hostB, run, result, pub } = await seedCrossHostPlan(tmp, page);
			gitIn(origin, 'update-ref', '-d', pub.ref);
			expect(() => gitIn(origin, 'rev-parse', pub.ref)).toThrow();

			const posted = await reviewAndPush(hostA, page, run, result);
			expect(gitIn(origin, 'rev-parse', pub.ref)).toBe(pub.commit);

			gitIn(tmp, 'clone', '--no-local', '-q', origin, hostB);
			const plan = (await publishedBuildPlan(hostB, page))!;
			await expect(
				checkPlanApproval(hostB, plan, async () => answer(posted.question))
			).resolves.toBeUndefined();
		}));
});
