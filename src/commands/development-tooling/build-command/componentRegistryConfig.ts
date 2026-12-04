// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import type { RegistryConfig, RegistrySwitches } from './componentRegistry.types';

const settings = z.object({
	registry: z
		.object({
			remote: z.string().min(1).default('origin'),
			branch: z.string().min(1),
			file: z.string().min(1).default('harness.build.registry.json'),
			refs: z.string().min(1).default('refs/harness/components'),
			publish: z.boolean().default(false),
			publishTries: z.number().int().positive().default(4),
			also: z.array(z.string().min(1)).optional(),
			package: z.string().min(1).optional()
		})
		.optional()
});

/**
 * Pure: the shared-component list a project names under `registry` in `harness.build.json`, with
 * what this run overrides. A project that names none has no list: plans mark nothing and builds
 * run as they did.
 */
export function registryConfig(
	text: string | undefined,
	switches: RegistrySwitches = {}
): RegistryConfig | undefined {
	if (text === undefined || switches.off) return undefined;
	const named = settings.parse(JSON.parse(text)).registry;
	return named && { ...named, publish: switches.publish ?? named.publish };
}
