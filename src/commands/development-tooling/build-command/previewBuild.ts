// @harness-uid u_kw7hf3onif
import { buildEstimate, buildRequest } from './buildStages';
import { buildInventory } from './buildInventory';
import type { BuildKind, BuildOptions } from './buildStages.types';

export async function previewBuild(kind: BuildKind, name: string, options: BuildOptions) {
	const request = buildRequest(kind, name, options, options.from ?? '(new tracker item)');
	return {
		...request,
		mode: 'dry-run',
		estimatedUsd: buildEstimate(kind),
		inventory: await buildInventory(kind, name)
	};
}
