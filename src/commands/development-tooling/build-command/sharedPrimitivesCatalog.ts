// @harness-uid u_kw7hf3onif
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { readAppSettings } from './buildAppSettings';

const topLevelComponent = /^[A-Z][A-Za-z0-9]+\.svelte$/;

/** Lists top-level shared-primitives component names already implemented in the target app package. */
export async function listSharedPrimitives(root: string): Promise<string[]> {
	const pkg = readAppSettings(root).package ?? 'packages/hub';
	const folder = join(root, pkg, 'src/components/shared-primitives');
	const entries = await readdir(folder).catch(() => [] as string[]);
	return entries
		.filter((name) => topLevelComponent.test(name) && !name.endsWith('Styles.svelte'))
		.map((name) => name.replace(/\.svelte$/, ''))
		.sort();
}
