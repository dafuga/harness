import { readFile } from 'node:fs/promises';
import type { E2eConfig, E2eConfigInput, E2eConfigValidationResult } from './E2eConfig.types';
import { E2eConfigError } from './E2eConfigError';
import { e2eConfigSchema } from './e2eConfigSchema';

/** Validate a candidate object against the harness.tester.json v1 schema. */
export function validateE2eConfig(input: E2eConfigInput): E2eConfigValidationResult {
	const parsed = e2eConfigSchema.safeParse(input);
	if (parsed.success) {
		return { ok: true, config: parsed.data };
	}
	return {
		ok: false,
		issues: parsed.error.issues.map((issue) => ({
			path: issue.path.join('.') || '$',
			message: issue.message
		}))
	};
}

/** Parse and return a validated E2eConfig, throwing E2eConfigError on failure. */
export function parseE2eConfig(input: E2eConfigInput): E2eConfig {
	const result = validateE2eConfig(input);
	if (result.ok) return result.config;
	const detail = result.issues.map((issue) => `${issue.path}: ${issue.message}`).join('; ');
	throw new E2eConfigError(`Invalid harness.tester.json: ${detail}`);
}

/** Read and validate a harness.tester.json file from disk. */
export async function loadE2eConfigFile(filePath: string): Promise<E2eConfig> {
	const raw = await readFile(filePath, 'utf8');
	let json: E2eConfigInput;
	try {
		json = JSON.parse(raw) as E2eConfigInput;
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		throw new E2eConfigError(`Failed to parse JSON in ${filePath}: ${message}`);
	}
	return parseE2eConfig(json);
}
