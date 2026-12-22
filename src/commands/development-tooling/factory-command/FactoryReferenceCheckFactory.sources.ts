import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
	HubPackage,
	HubSources
} from '../../../audit/development-tooling/hubArchitecture.types';
import { SourceFiles } from './FactoryReferenceCheckFactory.lazyFiles';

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
	const folders = ['--', 'packages', 'src', 'scripts'];
	const listed = git(root, ['ls-files', '--cached', '--others', '--exclude-standard', ...folders]);
	const gone = new Set(git(root, ['ls-files', '--deleted', ...folders]).split('\n'));
	const paths = listed.split('\n').filter((path) => SOURCE.test(path) && !gone.has(path));
	const factories = join(root, 'designs/factories');
	return {
		files: new SourceFiles(root, paths),
		packages: workspacePackages(root),
		factoryNames: existsSync(factories) ? readdirSync(factories) : []
	};
}
