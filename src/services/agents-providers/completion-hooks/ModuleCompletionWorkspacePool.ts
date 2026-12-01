// @harness-uid u_xghv2ih7cg
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import type { ModuleScratchSlot, ModuleScratchLease } from './moduleCompletion.types';

import { ModuleScratchWorkspaceError } from './ModuleScratchWorkspaceError';

export class ModuleCompletionWorkspacePool {
	private readonly slots: ModuleScratchSlot[] = [];
	private closed = false;

	async acquire(owner: GitAdapter, revision: string): Promise<ModuleScratchLease> {
		if (this.closed)
			throw new ModuleScratchWorkspaceError('Module completion workspace pool is closed.');
		const idle = this.slots.find((slot) => !slot.busy && slot.owner.root === owner.root);
		const slot = idle ?? (await openSlot(owner, revision));
		if (this.closed) {
			await removeSlot(slot);
			throw new ModuleScratchWorkspaceError(
				'Module completion workspace pool closed while opening a slot.'
			);
		}
		slot.busy = true;
		if (!idle) this.slots.push(slot);
		try {
			if (idle) await resetSlot(slot, revision);
		} catch (error) {
			this.slots.splice(this.slots.indexOf(slot), 1);
			await removeSlot(slot);
			throw error;
		}
		return {
			scratch: slot.scratch,
			async release() {
				slot.busy = false;
			}
		};
	}

	async close(): Promise<void> {
		if (this.slots.some((slot) => slot.busy))
			throw new ModuleScratchWorkspaceError(
				'Wait for active module completion workspaces before closing the pool.'
			);
		this.closed = true;
		await Promise.all(this.slots.splice(0).map(removeSlot));
	}
}

async function openSlot(owner: GitAdapter, revision: string): Promise<ModuleScratchSlot> {
	const directory = await realpath(
		await mkdtemp(join(tmpdir(), 'harness-module-completion-slot-'))
	);
	const scratch = new GitAdapter(join(directory, 'worktree'));
	let added = false;
	try {
		await owner.run([
			'-c',
			'core.hooksPath=/dev/null',
			'worktree',
			'add',
			'--detach',
			scratch.root,
			revision
		]);
		added = true;
		return {
			directory,
			owner,
			scratch,
			busy: true,
			gitDirectory: await scratch.run(['rev-parse', '--absolute-git-dir'])
		};
	} catch (error) {
		if (added) await owner.attempt(['worktree', 'remove', '--force', scratch.root]);
		await rm(directory, { recursive: true, force: true });
		throw error;
	}
}

async function resetSlot(slot: ModuleScratchSlot, revision: string): Promise<void> {
	const { scratch, gitDirectory } = slot;
	if (
		(await realpath(scratch.root)) !== scratch.root ||
		(await scratch.run(['rev-parse', '--show-toplevel'])) !== scratch.root ||
		(await scratch.run(['rev-parse', '--absolute-git-dir'])) !== gitDirectory
	)
		throw new ModuleScratchWorkspaceError('The isolated module completion workspace was replaced.');
	await slot.scratch.run(['-c', 'core.hooksPath=/dev/null', 'reset', '--hard', revision]);
	await slot.scratch.run(['clean', '-ffdx']);
}

async function removeSlot(slot: ModuleScratchSlot): Promise<void> {
	await slot.owner.run(['worktree', 'remove', '--force', slot.scratch.root]);
	await rm(slot.directory, { recursive: true, force: true });
}

export async function openCompletionCandidate(
	owner: GitAdapter,
	base: string,
	directory: string
): Promise<ModuleScratchLease> {
	const scratch = new GitAdapter(join(await realpath(directory), 'worktree'));
	await owner.run([
		'-c',
		'core.hooksPath=/dev/null',
		'worktree',
		'add',
		'--detach',
		scratch.root,
		base
	]);
	return {
		scratch,
		release: () => owner.run(['worktree', 'remove', '--force', scratch.root]).then(() => undefined)
	};
}
