// @harness-uid u_uj66nraogk
import { ModuleRelayError } from './module-relay/ModuleRelayError';
import { GitAdapter } from '../src/adapters/git-source-history/GitAdapter';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { readJson, saveJson } from './module-relay/bundles';
import { collectCheckpoint, fetchAssignment } from './module-relay/exchange';
import { assignmentSchema } from './module-relay/protocol';
import { issueAssignment, receivedAssignment } from './module-relay/queue';
import { transferAssignment, transferCheckpoint } from './module-relay/transfer';
import {
	nucWorkerEnvironment,
	requireNucAccount,
	runAssignment,
	startAssignment
} from './module-relay/worker';

const usage = [
	'issue ROOT OWNER/REPO TASK DISPATCH_UUID MANIFEST',
	'send ROOT MANIFEST NUC_ROOT NUC_SCRIPT',
	'receive ROOT MANIFEST NUC_ROOT NUC_SCRIPT',
	'start NUC_ROOT TASK',
	'Use bun scripts/module-relay.ts <operation> <arguments>.'
].join('\n');

export async function runModuleRelay(args: string[]) {
	const [operation, root, identity, ...options] = args;
	if (!operation || operation === '--help') return usage;
	if (!root || !identity) throw new ModuleRelayError(usage);
	const git = new GitAdapter(resolve(root));
	switch (operation) {
		case 'issue':
			return issue(git, identity, options);
		case 'send':
		case 'receive':
			return transfer(operation, git, identity, options);
		case 'ingest':
		case 'collect':
		case 'start':
		case 'run-reserved':
			return nuc(operation, git, identity, options[0]);
		default:
			throw new ModuleRelayError(usage);
	}
}

async function issue(git: GitAdapter, repository: string, [id, attempt, manifest]: string[]) {
	if (!id || !attempt || !manifest) throw new ModuleRelayError(usage);
	const assignment = await issueAssignment(git, repository, id, attempt);
	await saveJson(manifest, assignment);
	return 'Assignment pinned.';
}

async function transfer(
	operation: 'send' | 'receive',
	git: GitAdapter,
	manifest: string,
	options: string[]
) {
	const [remoteRoot, remoteScript] = options;
	if (!remoteRoot?.startsWith('/') || !remoteScript?.startsWith('/'))
		throw new ModuleRelayError(usage);
	const assignment = assignmentSchema.parse(await readJson(manifest));
	const target = { git, assignment, remoteRoot, remoteScript };
	if (operation === 'send') {
		await transferAssignment(target);
		return 'Assignment delivered.';
	}
	return (await transferCheckpoint(target))
		? 'Reviewed checkpoint received.'
		: 'Receipt already stored.';
}

async function nuc(
	operation: 'ingest' | 'collect' | 'start' | 'run-reserved',
	git: GitAdapter,
	identity: string,
	staging?: string
) {
	requireNucAccount();
	if (operation === 'start') return startAssignment(git, identity, fileURLToPath(import.meta.url));
	if (operation === 'run-reserved') {
		Object.assign(process.env, nucWorkerEnvironment());
		if (!(await runAssignment(git, await receivedAssignment(git, identity)))) process.exitCode = 10;
		return;
	}
	if (!staging) throw new ModuleRelayError(usage);
	const assignment = assignmentSchema.parse(
		JSON.parse(Buffer.from(identity, 'base64url').toString())
	);
	if (operation === 'collect') {
		await collectCheckpoint(git, assignment, staging);
		return 'Reviewed checkpoint ready.';
	}
	await fetchAssignment(git, assignment, staging);
	return 'Assignment staged.';
}

if (import.meta.main)
	runModuleRelay(process.argv.slice(2)).then(console.log, (error: unknown) => {
		console.error(error instanceof Error ? error.message : 'Module relay failed.');
		process.exitCode = 1;
	});
