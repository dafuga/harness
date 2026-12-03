import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, onTestFinished, test, vi } from 'vitest';
import { BoundedCommandAdapter } from '../../../src/adapters/execution-runtimes/BoundedCommandAdapter';
import { publishTrackerBuildJob } from '../../../src/adapters/projects-sessions/tracker-build-job-runner/publishTrackerBuildJob';
import { trackerBuildJob } from '../../../src/services/projects-sessions/tracker-build-jobs/trackerBuildJobWire';

const approved = 'a'.repeat(40);
const published = 'b'.repeat(40);
const signal = new AbortController().signal;
const job = trackerBuildJob.parse({
	item: 'build00001',
	project: 'project',
	page: 'ExamplePage',
	question: 'Review the design (123456789abc)?',
	design: { repo: 'example/project', commit: approved, name: 'existing' },
	input: { pages: [{ name: 'ExamplePage' }] },
	kind: 'design-change',
	feedback: 'Keep the title.',
	token: 'c1a8d78e-6182-4bb7-a546-c0497cadac30',
	attempt: 1
});

async function publisherFixture(base: string) {
	const cwd = await mkdtemp(join(tmpdir(), 'tracker-build-receipt-fixture-'));
	onTestFinished(() => rm(cwd, { recursive: true, force: true }));
	const view = 'designs/revised/view.png';
	const comparison = 'designs/revised/compare.png';
	await mkdir(join(cwd, dirname(view)), { recursive: true });
	await Promise.all([view, comparison].map((file) => writeFile(join(cwd, file), 'MOCK')));
	const git = vi
		.spyOn(BoundedCommandAdapter.prototype, 'run')
		.mockImplementation(async (exe, argv) => {
			if (exe !== 'git') throw new Error('MOCK publication does not run provider commands');
			return {
				code: 0,
				stdout: Buffer.from(argv[0] === 'rev-parse' ? published : ''),
				stderr: Buffer.alloc(0)
			};
		});
	onTestFinished(() => git.mockRestore());
	const receipt = {
		mode: 'design',
		operation: 'change',
		status: 'review',
		page: job.page,
		canvas: 'revised',
		base: { revision: base, approvalItem: job.item },
		pictures: [view],
		diffs: [comparison]
	};
	return { cwd, git, receipt, comparison };
}

test('MOCK publishes revision-pinned comparison pictures alongside the revised canvas', async () => {
	const f = await publisherFixture(approved);
	const output = await publishTrackerBuildJob(job, f.receipt, f.cwd, signal);
	expect(output.links).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				url: `https://github.com/example/project/tree/${published}/designs/revised`
			}),
			expect.objectContaining({
				kind: 'image',
				url: `https://github.com/example/project/blob/${published}/${f.comparison}`
			})
		])
	);
	expect(f.git).toHaveBeenCalledWith(
		'git',
		[
			'push',
			'origin',
			`${published}:refs/heads/tracker-build/${job.item}/design-change-123456789abc`
		],
		expect.objectContaining({ cwd: f.cwd, signal })
	);
});

test('MOCK rejects a revised-design receipt for a different approved revision before Git', async () => {
	const f = await publisherFixture('c'.repeat(40));
	await expect(publishTrackerBuildJob(job, f.receipt, f.cwd, signal)).rejects.toThrow(
		'approved design revision'
	);
	expect(f.git).not.toHaveBeenCalled();
});
