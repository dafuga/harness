// @harness-uid u_kw7hf3onif
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { FactoryBuildStatusStore } from './factoryBuild.types';

function statusFile(root: string): string {
	return join(root, 'output', 'built-factories', 'status.json');
}

function readStore(root: string): FactoryBuildStatusStore {
	const file = statusFile(root);
	if (!existsSync(file)) return { schemaVersion: 1, factoriesBuilt: [] };
	const parsed = JSON.parse(readFileSync(file, 'utf8')) as Partial<FactoryBuildStatusStore>;
	return { schemaVersion: 1, factoriesBuilt: parsed.factoriesBuilt ?? [] };
}

/** Record a completed factory build so #899's status view includes factories. */
export function recordBuiltFactory(root: string, factoryName: string): number {
	const store = readStore(root);
	if (!store.factoriesBuilt.includes(factoryName)) {
		store.factoriesBuilt.push(factoryName);
		store.factoriesBuilt.sort();
	}
	const file = statusFile(root);
	mkdirSync(dirname(file), { recursive: true });
	writeFileSync(file, `${JSON.stringify(store, null, '\t')}\n`);
	return store.factoriesBuilt.length;
}

/** Read the total number of built factories for #899's build status view. */
export function readBuiltFactoriesCount(root: string): number {
	return readStore(root).factoriesBuilt.length;
}
