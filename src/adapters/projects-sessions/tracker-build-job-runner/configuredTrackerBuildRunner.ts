// @harness-uid u_6uifiiir33
import { readFile } from 'node:fs/promises';
import { delimiter, dirname, join } from 'node:path';
import { z } from 'zod';
import { BoundedCommandAdapter } from '../../execution-runtimes/BoundedCommandAdapter';
import type { TrackerHostEffects } from '../../../services/projects-sessions/tracker-native-runtime-service/nativeTrackerHostEffects.types';
import type {
	TrackerBuildJob,
	TrackerBuildJobRunner
} from '../../../services/projects-sessions/tracker-build-jobs/trackerBuildJobs.types';
import { prepareTrackerBuildCheckout, publishedPlanCommit } from './prepareTrackerBuildCheckout';
import { checkpointTrackerBuildJob, publishTrackerBuildJob } from './publishTrackerBuildJob';

const signedInState = z.object({ loggedIn: z.literal(true) });
const manifest = z.object({
	page: z.string(),
	revision: z.string(),
	decision: z.literal('approved')
});
const cliSupport = {
	'design-change': { step: 'design', flag: '--change' },
	plan: { step: 'plan', flag: '--json' },
	build: { step: 'build', flag: '--concurrency' }
};

/** Installed worker. Test workers supply their own runner without reaching this adapter. */
export function configuredTrackerBuildRunner(
	effects: TrackerHostEffects | undefined
): TrackerBuildJobRunner | undefined {
	const config = effects?.launch;
	if (!config) return undefined;
	const command = new BoundedCommandAdapter();
	const claude = 'managed' in config ? (config.managed.native?.claude ?? 'claude') : 'claude';
	const env = {
		PATH: [
			...('managed' in config ? [config.managed.trackerBinDirectory] : []),
			...(claude.includes('/') ? [dirname(claude)] : []),
			process.env.PATH ?? '/usr/bin:/bin'
		].join(delimiter)
	};
	return {
		async prepare(job, signal) {
			const root = Object.hasOwn(config.repositories, job.project)
				? config.repositories[job.project].repo
				: undefined;
			if (!root) throw new Error('The project folder is unavailable');
			return prepareTrackerBuildCheckout(job, root, signal);
		},
		signedIn: (cwd, signal) => providerSignedIn(claude, cwd, signal, env),
		available: (job, cwd, signal) => compatibleCli(job, cwd, signal, env),
		checkpoint: checkpointTrackerBuildJob,
		async run(argv, cwd, signal) {
			const output = await command.run('harness', [...argv], {
				cwd,
				signal,
				env,
				timeoutMs: 3_600_000
			});
			const value = JSON.parse(output.stdout.toString());
			const blocked = argv[0] === 'build' && value?.status === 'build-blocked';
			if (output.code && !blocked) throw new Error('The Harness command failed');
			return value;
		},
		publish: publishTrackerBuildJob
	};
}

async function providerSignedIn(
	claude: string,
	cwd: string,
	signal: AbortSignal,
	env: { PATH: string }
) {
	try {
		const result = await new BoundedCommandAdapter().run(claude, ['auth', 'status'], {
			cwd,
			env,
			signal,
			timeoutMs: 10_000,
			maxBuffer: 16_384
		});
		return (
			result.code === 0 && signedInState.safeParse(JSON.parse(result.stdout.toString())).success
		);
	} catch {
		signal.throwIfAborted();
		return false;
	}
}

async function compatibleCli(
	job: TrackerBuildJob,
	cwd: string,
	signal: AbortSignal,
	env: { PATH: string }
) {
	const { step, flag } = cliSupport[job.kind];
	const result = await new BoundedCommandAdapter()
		.run('harness', [step, 'page', '--help'], { cwd, env, signal, timeoutMs: 10_000 })
		.catch(() => undefined);
	signal.throwIfAborted();
	if (result?.code !== 0 || !result.stdout.toString().includes(flag)) return false;
	if (job.kind === 'design-change') return true;
	if (job.kind === 'build' && !publishedPlanCommit(job)) return false;
	return hasApprovedManifest(job, cwd);
}

async function hasApprovedManifest(job: TrackerBuildJob, cwd: string) {
	const file = join(cwd, 'designs', 'pages', encodeURIComponent(job.page) + '.json');
	const approved = await readFile(file, 'utf8')
		.then((text) => manifest.parse(JSON.parse(text)))
		.catch(() => undefined);
	return approved?.page === job.page && approved.revision === job.design.commit;
}
