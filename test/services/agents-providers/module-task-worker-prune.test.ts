import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'vitest';
import { expect } from '../../verificationExpect';
import { ModuleTaskService } from '../../../src/services/agents-providers/ModuleTaskService';
import { ModuleTaskWorkerService } from '../../../src/services/agents-providers/ModuleTaskWorkerService';
import { moduleTaskFixture } from '../../support/moduleTaskFixture';

test('pruneWorktree removes review worktrees after checkpointing and keeps failed ones', async () => {
	const f = await moduleTaskFixture();
	try {
		const service = new ModuleTaskService(f.root);
		await service.feature({ id: 'checkout', goal: 'Reliable checkout', tldr: 'Build orders.' });
		await service.add(
			JSON.parse(await readFile(await f.input({ id: 'prune-ok', assignee: 'owner' }), 'utf8'))
		);
		await service.add(
			JSON.parse(await readFile(await f.input({ id: 'prune-fail', assignee: 'owner' }), 'utf8'))
		);
		const ok = new ModuleTaskWorkerService(
			f.root,
			{
				async run(i) {
					await writeFile(join(i.cwd, 'src/orders.ts'), 'export const orders = 9;\n');
					return {
						provider: i.provider,
						model: i.model,
						intelligence: i.intelligence,
						reportedModel: i.model,
						text: 'ok'
					};
				}
			},
			undefined,
			{ pruneWorktree: true }
		);
		const rev = await ok.once('owner');
		expect(rev.status).toBe('review');
		if (!('result' in rev)) throw new Error('Expected review result.');
		expect(existsSync(rev.result.worktree)).toBe(false);
		expect(await f.git.run(['show', `${rev.result.checkpointCommit}:src/orders.ts`])).toContain(
			'orders = 9'
		);
		const fail = new ModuleTaskWorkerService(
			f.root,
			{
				async run() {
					throw new Error('boom');
				}
			},
			undefined,
			{ pruneWorktree: true }
		);
		const failed = await fail.once('owner');
		expect(failed.status).toBe('failed');
		if (!('result' in failed)) throw new Error('Expected failed result.');
		expect(existsSync(failed.result.worktree)).toBe(true);
	} finally {
		await f.dispose();
	}
}, 30000);
