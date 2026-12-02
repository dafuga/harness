// @harness-uid u_kw7hf3onif
import { buildRequest } from './buildStages';
import { buildInventory } from './buildInventory';
import type { BuildKind, BuildOptions } from './buildStages.types';

export async function previewBuild(kind: BuildKind, name: string, options: BuildOptions) {
	const request = buildRequest(kind, name, options, options.from ?? '(new tracker item)');
	return {
		...request,
		mode: 'dry-run',
		estimatedUsd: { component: [2, 3], page: [5, 5], feature: [9, 13] }[kind],
		inventory: await buildInventory(kind, name)
	};
}
