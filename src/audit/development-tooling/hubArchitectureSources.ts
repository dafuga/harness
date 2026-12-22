import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkHubArchitecture, HUB_ALLOW_LIST } from './hubArchitectureCheck';
import type { HubAllowList } from './hubArchitecture.types';
import type { AuditFinding } from './types';
import { readHubSources } from '../../commands/development-tooling/factory-command/FactoryReferenceCheckFactory.sources';

export { readHubSources };

function git(root: string, args: string[]): string {
	return execFileSync('git', args, {
		cwd: root,
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'ignore'],
		maxBuffer: 64 * 1024 * 1024
	});
}

function allowListAt(root: string, ref: string): HubAllowList | undefined {
	try {
		return JSON.parse(git(root, ['show', `${ref}:${HUB_ALLOW_LIST}`]));
	} catch {
		return undefined;
	}
}

/** Audit findings for a repository that has opted in by committing the allow-list. */
export function auditHubArchitecture(root: string): AuditFinding[] {
	const listPath = join(root, HUB_ALLOW_LIST);
	if (!existsSync(listPath)) return [];
	const allowed = JSON.parse(readFileSync(listPath, 'utf8')) as HubAllowList;
	const base = allowListAt(root, 'origin/main');
	// Main has no list until the first batch lands, so coverage is held to the batch branch.
	const previous = base ?? allowListAt(root, 'origin/hub-finish-batch');
	return checkHubArchitecture(readHubSources(root), allowed, base, previous).findings;
}
