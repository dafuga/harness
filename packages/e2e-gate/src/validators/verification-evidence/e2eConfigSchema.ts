import { z } from 'zod';
import { isLoopbackHost, validateTargetUrl } from './e2eTargetAllowlist';

const DIGEST_PATTERN = /@sha256:[0-9a-f]{64}$/;
const SEMVER_TAG_PATTERN = /:v?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const ENV_NAME_PATTERN = /^[A-Z][A-Z0-9_]*$/;

/** Return true when an OCI image reference carries an immutable sha256 digest. */
export function isDigestPinnedImage(ref: string): boolean {
	return DIGEST_PATTERN.test(ref.trim());
}

/** Return true when an OCI image reference is pinned (semver or digest, never :latest). */
export function isPinnedImageReference(ref: string): boolean {
	const trimmed = ref.trim();
	if (!trimmed || trimmed.includes(' ') || trimmed.endsWith(':latest')) return false;
	if (trimmed.includes(':latest@')) return false;
	return DIGEST_PATTERN.test(trimmed) || SEMVER_TAG_PATTERN.test(trimmed);
}

const browserSchema = z.enum(['chromium', 'webkit', 'firefox']);
const runtimeSchema = z.enum(['container', 'macos-vm', 'macos-host']);
const profileSchema = z.enum(['good-lte', 'bad-lte', '3g', 'flaky', 'offline', 'dead-zone']);
const budgetModeSchema = z.enum(['warn', 'fail']);
const targetNameSchema = z.enum(['local', 'dev', 'staging']);

const pinnedImageSchema = z.string().min(1).refine(isPinnedImageReference, {
	message: 'Image reference must be pinned with a semver tag or @sha256 digest (never :latest).'
});

const resourcesSchema = z
	.object({
		cpus: z.number().min(1).max(16).default(2),
		memoryMiB: z.number().int().min(512).max(32768).default(4096),
		shmMiB: z.number().int().min(64).max(8192).default(1024),
		timeoutMs: z.number().int().min(10000).max(3600000).default(900000)
	})
	.strict();

const allowedTargetsSchema = z
	.object({
		local: z.string().min(1).optional(),
		dev: z.string().min(1).optional(),
		staging: z.string().min(1).optional()
	})
	.strict()
	.superRefine((allowed, ctx) => {
		const entries = Object.entries(allowed) as Array<['local' | 'dev' | 'staging', string]>;
		if (entries.length === 0) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				message: 'targets.allowed must define at least one target (local, dev, or staging).'
			});
			return;
		}
		for (const [name, url] of entries) {
			const result = validateTargetUrl(name, url);
			if (!result.ok) {
				ctx.addIssue({ code: z.ZodIssueCode.custom, path: [name], message: result.reason });
			}
		}
	});

const serverSchema = z
	.object({
		command: z.array(z.string().min(1)).min(1),
		readyUrl: z.string().url(),
		readyTimeoutMs: z.number().int().min(1000).max(300000).default(60000),
		env: z.record(z.string(), z.string()).optional()
	})
	.strict()
	.superRefine((server, ctx) => {
		const parsed = new URL(server.readyUrl);
		if (!isLoopbackHost(parsed.hostname)) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				path: ['readyUrl'],
				message: 'server.readyUrl must point to a loopback address.'
			});
		}
	});

const suiteSchema = z
	.object({
		runtime: runtimeSchema,
		fallbackRuntime: z.literal('macos-host').optional(),
		command: z.array(z.string().min(1)).min(1),
		profile: profileSchema.optional(),
		browsers: z.array(browserSchema).min(1).optional(),
		target: targetNameSchema.optional(),
		budgetGate: z.boolean().optional(),
		timeoutMs: z.number().int().min(10000).max(3600000).optional()
	})
	.strict()
	.superRefine((suite, ctx) => {
		if (suite.fallbackRuntime && suite.runtime !== 'macos-vm') {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				path: ['fallbackRuntime'],
				message: 'fallbackRuntime is only supported when runtime is "macos-vm".'
			});
		}
	});

const credentialsSchema = z
	.object({
		envFromVault: z
			.array(
				z.string().regex(ENV_NAME_PATTERN, {
					message: 'envFromVault entries must be uppercase env var names (no values).'
				})
			)
			.default([])
	})
	.strict();

export const e2eConfigSchema = z
	.object({
		$schema: z.string().optional(),
		version: z.literal(1),
		image: pinnedImageSchema,
		macosImage: pinnedImageSchema.optional(),
		browsers: z.array(browserSchema).min(1).default(['chromium']),
		resources: resourcesSchema.default({
			cpus: 2,
			memoryMiB: 4096,
			shmMiB: 1024,
			timeoutMs: 900000
		}),
		targets: z.object({ allowed: allowedTargetsSchema }).strict(),
		setup: z
			.object({
				install: z.array(z.string().min(1)).min(1).optional(),
				build: z.array(z.string().min(1)).min(1).optional()
			})
			.strict()
			.optional(),
		server: serverSchema.optional(),
		gate: z
			.object({
				defaultProfile: profileSchema.default('good-lte'),
				defaultSeed: z.number().int().min(1).max(2147483647).default(1),
				faultOrigin: z.boolean().default(true)
			})
			.strict()
			.default({ defaultProfile: 'good-lte', defaultSeed: 1, faultOrigin: true }),
		budgets: z
			.object({
				file: z.string().min(1),
				prMode: budgetModeSchema.default('warn'),
				releaseMode: budgetModeSchema.default('fail')
			})
			.strict()
			.optional(),
		suites: z.record(z.string().min(1), suiteSchema),
		credentials: credentialsSchema.optional()
	})
	.strict()
	.superRefine((config, ctx) => {
		const suiteEntries = Object.entries(config.suites);
		if (suiteEntries.length === 0) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				path: ['suites'],
				message: 'suites must declare at least one suite.'
			});
		}
		for (const [name, suite] of suiteEntries) {
			if (suite.target && !config.targets.allowed[suite.target]) {
				ctx.addIssue({
					code: z.ZodIssueCode.custom,
					path: ['suites', name, 'target'],
					message: `Suite "${name}" references undeclared target "${suite.target}".`
				});
			}
		}
	});
