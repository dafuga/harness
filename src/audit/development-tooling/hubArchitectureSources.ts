import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkHubArchitecture, HUB_ALLOW_LIST } from './hubArchitectureCheck';
import type { HubAllowList, HubPackage, HubSources } from './hubArchitecture.types';
import type { AuditFinding } from './types';

const SOURCE = /\.(ts|js|svelte)$/;

function git(root: string, args: string[]): string {
	return execFileSync('git', args, {
		cwd: root,
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'ignore'],
		maxBuffer: 64 * 1024 * 1024
	});
}

function exportTargets(exports: unknown): Record<string, string> {
	if (!exports || typeof exports !== 'object') return {};
	return Object.fromEntries(
		Object.entries(exports).flatMap(([key, value]) => {
			const target = typeof value === 'string' ? value : (value?.default ?? value?.types);
			return typeof target === 'string' ? [[key, target]] : [];
		})
	);
}

function workspacePackages(root: string): Map<string, HubPackage> {
	const folders = existsSync(join(root, 'packages')) ? readdirSync(join(root, 'packages')) : [];
	return new Map(
		folders.flatMap((name) => {
			const manifest = join(root, 'packages', name, 'package.json');
			if (!existsSync(manifest)) return [];
			const parsed = JSON.parse(readFileSync(manifest, 'utf8'));
			const entry = { folder: `packages/${name}`, exports: exportTargets(parsed.exports) };
			return [[String(parsed.name), entry] as const];
		})
	);
}

/** Reads the tracked and untracked (not ignored) sources the scanner follows. */
export function readHubSources(root: string): HubSources {
	const listed = git(root, [
		'ls-files',
		'--cached',
		'--others',
		'--exclude-standard',
		'--',
		'packages',
		'src',
		'scripts'
	]);
	const paths = listed.split('\n').filter((path) => SOURCE.test(path));
	const factories = join(root, 'designs/factories');
	return {
		files: new Map(
			paths
				.filter((path) => existsSync(join(root, path)))
				.map((path) => [path, readFileSync(join(root, path), 'utf8')])
		),
		packages: workspacePackages(root),
		factoryNames: existsSync(factories) ? readdirSync(factories) : []
	};
}

function baseAllowList(root: string): HubAllowList | undefined {
	try {
		return JSON.parse(git(root, ['show', `origin/main:${HUB_ALLOW_LIST}`]));
	} catch {
		return undefined;
	}
}

/** Audit findings for a repository that has opted in by committing the allow-list. */
export function auditHubArchitecture(root: string): AuditFinding[] {
	const listPath = join(root, HUB_ALLOW_LIST);
	if (!existsSync(listPath)) return [];
	const allowed = JSON.parse(readFileSync(listPath, 'utf8')) as HubAllowList;
	return checkHubArchitecture(readHubSources(root), allowed, baseAllowList(root)).findings;
}
