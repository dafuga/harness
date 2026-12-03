import { setTimeout as delay } from 'node:timers/promises';
import { z } from 'zod';
import type {
	TrackerBuildJob,
	TrackerBuildJobExchange,
	TrackerBuildJobRunner
} from './trackerBuildJobs.types';
import { trackerBuildJob, trackerBuildJobLeaseMs } from './trackerBuildJobWire';

const claimed = z.object({ job: trackerBuildJob.nullable() });
const receipt = z.object({ accepted: z.boolean() });

/** A host runs one leased command at a time, independently of its model session dispatcher. */
export function trackerBuildJobWorker(
	exchange: TrackerBuildJobExchange,
	runner: TrackerBuildJobRunner
) {
	let current: Promise<void> | undefined;
	return {
		tick(signal: AbortSignal): Promise<void> {
			return (current ??= tickJob(exchange, runner, signal).finally(() => {
				current = undefined;
			}));
		}
	};
}

async function tickJob(
	exchange: TrackerBuildJobExchange,
	runner: TrackerBuildJobRunner,
	signal: AbortSignal
) {
	signal.throwIfAborted();
	const { job } = claimed.parse(await exchange({ action: 'claim' }, signal));
	if (!job) return;
	const lease = new AbortController();
	const lifetime = AbortSignal.any([signal, lease.signal]);
	const heartbeats = renewWhileRunning(exchange, job.token, lifetime).catch((error) =>
		lease.abort(error)
	);
	try {
		const outcome = await runJob(job, runner, lifetime);
		lifetime.throwIfAborted();
		receipt.parse(await exchange({ action: 'finish', token: job.token, outcome }, signal));
	} finally {
		lease.abort();
		await heartbeats;
	}
}

async function renewWhileRunning(
	exchange: TrackerBuildJobExchange,
	token: string,
	signal: AbortSignal
) {
	while (!signal.aborted) {
		await delay(trackerBuildJobLeaseMs / 3, undefined, { signal });
		const renewed = receipt.parse(await exchange({ action: 'renew', token }, signal));
		if (!renewed.accepted) throw new Error('Tracker job lease expired');
	}
}

async function runJob(job: TrackerBuildJob, runner: TrackerBuildJobRunner, signal: AbortSignal) {
	const checkout = await runner.prepare(job, signal).catch(() => undefined);
	signal.throwIfAborted();
	if (!checkout) return { error: 'the project folder is unavailable' } as const;
	const { cwd } = checkout;
	try {
		if (!(await runner.signedIn(cwd, signal)))
			return { error: 'provider sign-in is required' } as const;
		const command = argv(job, checkout.resume === true);
		if (!command || (runner.available && !(await runner.available(job, cwd, signal))))
			return { error: 'step not available on this CLI' } as const;
		signal.throwIfAborted();
		const output = await runner.run(command, cwd, signal);
		signal.throwIfAborted();
		return { artifact: await runner.publish(job, output, cwd, signal) };
	} catch {
		signal.throwIfAborted();
		return { error: 'the command failed' } as const;
	} finally {
		await checkout.close?.();
	}
}

function argv(job: TrackerBuildJob, resume: boolean): string[] | undefined {
	switch (job.kind) {
		case 'plan':
			return ['plan', 'page', job.page, '--json'];
		case 'build':
			return resume
				? ['build', 'continue', job.item]
				: ['build', 'page', job.page, '--from', job.item, '--json'];
		case 'design-change':
			return job.feedback
				? ['design', 'page', job.page, '--change', job.feedback, '--json']
				: undefined;
	}
}
