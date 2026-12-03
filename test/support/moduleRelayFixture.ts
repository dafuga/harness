import { cp, mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { GitAdapter } from '../../src/adapters/git-source-history/GitAdapter';
import { ModuleTaskService } from '../../src/services/agents-providers/ModuleTaskService';
import type { RemoteRelay } from '../../scripts/module-relay.types';
import { collectCheckpoint, fetchAssignment } from '../../scripts/module-relay/exchange';
import { runModuleRelay } from '../../scripts/module-relay';
import { assignmentSchema } from '../../scripts/module-relay/protocol';
import { moduleTaskFixture } from './moduleTaskFixture';
import { verifiedTaskBaseline } from './moduleTaskEvidence';

export const repo = 'fixture/harness';
export const id = 'orders-validation';
export const attempt = '154ea4bb-e23e-487a-9763-b65744444444';
const origin = 'https://github.com/fixture/harness.git';

export async function relayFixture(scratch: Array<() => Promise<void>>, verified: boolean) {
	const primary = await moduleTaskFixture();
	scratch.push(primary.dispose);
	if (verified) await verifiedTaskBaseline(primary);
	await primary.git.run(['remote', 'add', 'origin', origin]);
	const service = new ModuleTaskService(primary.root);
	await service.feature({ id: 'checkout', goal: 'Validate orders', tldr: 'Reject empty orders' });
	await service.add(JSON.parse(await readFile(await primary.input({ assignee: id }), 'utf8')));
	const manifest = join(primary.root, 'assignment.json');
	await runModuleRelay(['issue', primary.root, repo, id, attempt, manifest]);
	const assignment = assignmentSchema.parse(JSON.parse(await readFile(manifest, 'utf8')));
	const nuc = join(primary.root, 'nuc');
	await primary.git.run(['clone', '--local', '--no-hardlinks', primary.root, nuc]);
	const git = new GitAdapter(nuc);
	await git.run(['remote', 'set-url', 'origin', origin]);
	if (verified)
		await cp(join(primary.root, '.cache', 'harness'), join(nuc, '.cache', 'harness'), {
			recursive: true
		});
	await git.run(['config', 'user.name', 'NUC fixture']);
	await git.run(['config', 'user.email', 'nuc@example.invalid']);
	const out = join(primary.root, 'out');
	const intake = join(primary.root, 'intake');
	await Promise.all([mkdir(intake), mkdir(out)]);
	return { primary, git, assignment, intake, out };
}

export function fakeRelay(f: Awaited<ReturnType<typeof relayFixture>>): RemoteRelay {
	return {
		command: async (argv) => {
			const [program] = argv;
			const operation = argv.at(-4);
			if (program === 'mktemp') return '/tmp/harness-module-relay.Mock0001';
			if (operation === 'ingest') await fetchAssignment(f.git, f.assignment, f.intake);
			if (operation === 'collect') await collectCheckpoint(f.git, f.assignment, f.out);
			return '';
		},
		put: (from, to) => cp(from, join(f.intake, to.split('/').at(-1)!)),
		get: (from, to) => cp(join(f.out, from.split('/').at(-1)!), to)
	};
}
