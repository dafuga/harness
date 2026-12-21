// @harness-uid u_kw7hf3onif
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import type {
	DesignSourcesSnapshot,
	RepoSnapshotPayload,
	SnapshotOptions
} from './factoryReferenceSnapshot.types';

export { collectRepoSnapshot } from './factoryReferenceSnapshotRepo';
export type { DesignSourcesSnapshot, RepoSnapshotPayload, SnapshotOptions };

const HUB_CONTRACTS_PATH = 'packages/reports/src/lib/projects-sessions/hub-home/hubContracts.json';

function isDir(path: string): boolean {
	return existsSync(path) && statSync(path).isDirectory();
}

function safeRead(path: string): string | undefined {
	try {
		return existsSync(path) && statSync(path).isFile() ? readFileSync(path, 'utf8') : undefined;
	} catch {
		return undefined;
	}
}

function isSafeRel(path: string): boolean {
	return !path.startsWith('/') && !path.includes('..') && !path.includes('\\');
}

function readPrototypeEntry(
	root: string,
	rawPath: string
): { source: string; kind: 'html' | 'json'; content: string } | undefined {
	const full = resolve(root, rawPath);
	if (!existsSync(full)) return undefined;
	let target = full;
	if (isDir(full)) {
		const bundle = join(full, 'prototype.json');
		target = existsSync(bundle) ? bundle : join(full, 'index.html');
	}
	const content = safeRead(target);
	if (content === undefined) return undefined;
	return {
		source: relative(root, target).replaceAll('\\', '/'),
		kind: target.endsWith('.json') ? 'json' : 'html',
		content
	};
}

function findStoredSnapshot(dir: string): string | undefined {
	const planText = safeRead(join(dir, 'plan.json'));
	if (planText) {
		try {
			const parsed = JSON.parse(planText) as { snapshotPath?: unknown };
			if (typeof parsed.snapshotPath === 'string' && isSafeRel(parsed.snapshotPath.trim())) {
				const candidate = join(dir, parsed.snapshotPath.trim());
				if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
			}
		} catch {
			// Fall through to standard candidate filenames.
		}
	}
	for (const file of [
		'prototype-snapshot.json',
		'prototype-snapshot.html',
		'prototype.json',
		'index.html'
	]) {
		const candidate = join(dir, file);
		if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
	}
	return undefined;
}

function collectDesignFolder(root: string, folder: string) {
	const dir = join(root, folder);
	if (!isDir(dir)) return [];
	return readdirSync(dir)
		.sort()
		.filter((name) => name.endsWith('.json'))
		.flatMap((name) => {
			const full = join(dir, name);
			const content = safeRead(full);
			return content === undefined
				? []
				: [{ source: relative(root, full).replaceAll('\\', '/'), content }];
		});
}

function collectStoredSnapshots(root: string) {
	const out: Array<{ source: string; kind: 'html' | 'json'; content: string }> = [];
	for (const folder of ['output/build-plans/prototypes', 'output/prototypes']) {
		const base = join(root, folder);
		if (!isDir(base)) continue;
		for (const entry of readdirSync(base).sort()) {
			const dir = join(base, entry);
			if (!isDir(dir)) continue;
			const snap = findStoredSnapshot(dir);
			if (!snap) continue;
			const hit = readPrototypeEntry(root, relative(root, snap));
			if (hit) out.push(hit);
		}
	}
	return out;
}

/** Collects raw design/prototype snapshot files from disk for FactoryReferenceCheckFactory. */
export function collectDesignSourcesSnapshot(options: SnapshotOptions): DesignSourcesSnapshot {
	const { root } = options;
	const prototypeFiles: DesignSourcesSnapshot['prototypeFiles'] = [];
	for (const p of [options.prototypePath, options.manifestPath, ...(options.designPaths ?? [])]) {
		if (!p) continue;
		const hit = readPrototypeEntry(root, p);
		if (hit) prototypeFiles.push(hit);
	}
	const hasExplicit = Boolean(options.prototypePath ?? options.designPaths?.length);
	let hubContracts: DesignSourcesSnapshot['hubContracts'];
	if (!hasExplicit) {
		prototypeFiles.push(...collectStoredSnapshots(root));
		const text = safeRead(join(root, HUB_CONTRACTS_PATH));
		if (text !== undefined) hubContracts = { source: HUB_CONTRACTS_PATH, content: text };
	}
	const designSheets = [
		...collectDesignFolder(root, 'designs/pages'),
		...collectDesignFolder(root, 'designs/components')
	];
	return { prototypeFiles, ...(hubContracts ? { hubContracts } : {}), designSheets };
}
