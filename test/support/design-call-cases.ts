import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { expect } from 'vitest';
import { ResourceQueueRepository } from '../../src/services/execution-runtimes/resource-queue-service/ResourceQueueRepository';
import { runHarness } from './cli';
import { referenceProviders, seedReferences } from './design-reference-fixture';
import { draw, tried } from './design-reference-run';
import { job } from './resourceFixture';
import { createTempDirectory } from './temporary';
import type { TemporaryRepo } from './temporary.types';

/** The limit of one model call in these runs, in place of eight minutes. */
const limitMs = 6000;

/**
 * Run a command against a resource queue of its own in which one reservation leaves no room, so
 * its first model call waits to be admitted as it does on a busy host. That call is then either
 * admitted after it has waited longer than a call may take, or dropped from the queue while the
 * reservation stays.
 */
async function held<T>(
	end: 'admit late' | 'drop',
	run: (env: Record<string, string>) => Promise<T>
) {
	const home = await createTempDirectory('design-queue-');
	const queue = new ResourceQueueRepository(home);
	const hold = job({ state: 'running', cpus: 4096 });
	queue.add(hold);
	const call = () => queue.all().find((j) => j.state === 'queued' && j.label === 'Module task CLI');
	let over = false;
	const until = async (done: () => boolean) => {
		while (!over && !done()) {
			queue.patch(hold.id, { heartbeatAt: Date.now() });
			await delay(200);
		}
	};
	const steer = (async () => {
		await until(() => call() !== undefined);
		const late = Date.now() + limitMs + 1500;
		if (end === 'drop') queue.remove(call()?.id ?? '');
		await until(() => end === 'admit late' && Date.now() > late);
		queue.remove(hold.id);
	})();
	try {
		return await run({
			HARNESS_RESOURCES_HOME: home,
			HARNESS_RESOURCE_LEASE: '',
			HARNESS_DESIGN_CALL_MS: String(limitMs)
		});
	} finally {
		over = true;
		await steer;
		queue.close();
		await rm(home, { recursive: true, force: true });
	}
}

/** Time in the queue is not time the model had; once started, a call still ends at its limit. */
async function queuedCall({ root }: TemporaryRepo) {
	const { result } = await held('admit late', (env) =>
		draw(root, ['--model', 'haiku'], 'SlowSpillPage', env)
	);
	const [first, slow] = result.attempts;
	expect(first.reason).toBeUndefined();
	expect(first.queuedMinutes * 60000).toBeGreaterThan(limitMs);
	expect(tried(result)).toEqual([
		'desktop haiku passed',
		'phone haiku call failed, call failed',
		'phone sonnet check failed, check failed',
		'phone opus passed'
	]);
	expect(slow.reason).toContain('ran past the call limit');
	expect(slow.queuedMinutes * 60000).toBeLessThan(limitMs);
	// The limit stops the model's whole process group: the model and the child it started.
	const stopped = await readFile(join(root, 'fixture-bin/slow.pids'), 'utf8');
	for (const pid of stopped.split(' ')) expect(() => process.kill(Number(pid), 0)).toThrow();
}

/** `harness design page ExamplePage` when its first model call is dropped from the queue. */
async function dropped(root: string, extra: string[] = []) {
	const refs = await seedReferences(root, ['ExampleDesktop.png', 'ExamplePhone.png']);
	const args = ['design', 'page', 'ExamplePage', ...extra];
	for (const ref of refs) args.push('--reference', ref);
	const fake = await referenceProviders(root);
	return held('drop', (env) => runHarness(args, root, false, { ...fake, ...env }));
}

/** A call that never started says nothing about its model, so no dearer model is tried. */
async function neverStarted({ root }: TemporaryRepo) {
	const run = await dropped(root);
	expect(run.stderr).toContain('desktop artboard: the model call never started');
	expect(run.stderr).toContain('Resource request disappeared');
	expect(run.stderr.match(/^Design model: /gm)).toHaveLength(1);
	expect(run.exitCode).toBe(1);
	await expect(readFile(join(root, 'fixture-bin/calls.log'))).rejects.toThrow();
}

/** A run that ends without a drawing still prints its receipt: why it stopped and what it tried. */
async function blockedReceipt({ root }: TemporaryRepo) {
	const run = await dropped(root, ['--json']);
	const receipt = JSON.parse(run.stdout);
	expect(receipt).toMatchObject({ mode: 'design', status: 'blocked', page: 'ExamplePage' });
	expect(receipt.reason).toContain('desktop artboard: the model call never started');
	expect(tried(receipt)).toEqual(['desktop sonnet not started']);
	expect(receipt.costUsd).toBe(0);
	const kept = await readFile(join(root, receipt.run, 'run.json'), 'utf8');
	expect(JSON.parse(kept)).toEqual(receipt);
	expect(run.exitCode).toBe(1);
}

/** What a model call goes through on a busy host, each as a title and its run in a fresh repo. */
export const designCallCases = [
	['counts a call limit from when the model starts, not while the call is queued', queuedCall],
	['tries no dearer model when a call never starts', neverStarted],
	['prints a blocked receipt as JSON when no drawing is made', blockedReceipt]
] as const;
