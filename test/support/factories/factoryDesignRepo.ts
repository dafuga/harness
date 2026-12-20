import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FactoryDesignModelRequest } from '../../../src/commands/planning-collaboration/design-command/factoryDesign.types';
import {
	createFakeAskNotifier,
	runFactoryDesign
} from '../../../src/commands/planning-collaboration/design-command/factoryDesignRunner';
import { loadDoorLockFixture } from './doorLockFixture';
import type { Reply } from './factoryDesignRepo.types';

export type { Reply } from './factoryDesignRepo.types';

/** Five-line DoorLock brief: the smallest brief `harness design factory` accepts. */
export const DOOR_LOCK_BRIEF = [
	'A toy door lock that unlocks with a PIN.',
	'It reads the door id, the PIN and the requested state.',
	'A model decides whether the PIN unlocks the door.',
	'The lock actuator is the only outside call.',
	'Every decision is written to the audit log.'
].join('\n');

export function git(cwd: string, ...args: string[]): string {
	return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

/** Temporary git repositories with an initial commit; call `cleanup()` in afterEach. */
export function factoryRepos() {
	const dirs: string[] = [];
	return {
		make(prefix = 'factory-design-'): string {
			const dir = mkdtempSync(join(tmpdir(), prefix));
			dirs.push(dir);
			git(dir, 'init', '--quiet');
			git(dir, 'config', 'user.name', 'Test');
			git(dir, 'config', 'user.email', 'test@example.test');
			git(dir, 'config', 'commit.gpgsign', 'false');
			git(dir, 'commit', '--quiet', '--allow-empty', '-m', 'chore: start');
			return dir;
		},
		cleanup(): void {
			while (dirs.length > 0) rmSync(dirs.pop()!, { recursive: true, force: true });
		}
	};
}

/** Fake model caller that replays `replies` in order (the last one repeats) and logs requests. */
export function scriptedCaller(replies: Reply[]) {
	const calls: FactoryDesignModelRequest[] = [];
	const caller = async (request: FactoryDesignModelRequest) => {
		calls.push(request);
		const reply = replies[Math.min(calls.length - 1, replies.length - 1)];
		if (reply instanceof Error) throw reply;
		return { model: request.model, costUsd: reply.costUsd ?? 0.02, data: reply.data };
	};
	return { calls, caller };
}

/** DoorLock draft whose outside call has no failure row. */
export function brokenDraft() {
	const broken = loadDoorLockFixture();
	broken.failures = [];
	return broken;
}

/** Run DoorLock in a repo with a scripted fake model and a fake tracker (no PNG render). */
export function runScripted(root: string, replies: Reply[], budgetUsd = 1) {
	const scripted = scriptedCaller(replies);
	const run = runFactoryDesign('DoorLock', {
		root,
		goal: DOOR_LOCK_BRIEF,
		budgetUsd,
		maxModel: 'muse-ember-1.1',
		item: 'it-1',
		notifier: createFakeAskNotifier(),
		skipPngRender: true,
		modelCaller: scripted.caller
	});
	return { run, root, calls: scripted.calls };
}
