// @harness-uid u_6shfrcvyqy
import { z } from 'zod';
import { videoManifestSchema } from '../../utils/verification-evidence/videoClipSchema';
import { compositionSchema } from './composition';
import { sourceContractSchema } from './contractSchemas';

import {
	dependencyVias,
	runtimeKinds,
	performanceMetrics,
	performanceTolerance,
	uidPattern,
	unitIdPattern
} from './unitRegistryValues';
export * from './unitRegistryValues';

const identifier = z
	.string()
	.regex(unitIdPattern, 'must be a lowercase dotted or dashed identifier');
const text = z.string().trim().min(1, 'must not be empty');

export const contractItemSchema = z.strictObject({
	name: text,
	type: text,
	/** Whether callers must provide this input; omitted for historical contracts that lack it. */
	required: z.boolean().optional(),
	/** A literal prop default, kept as data so contract viewers can show it exactly. */
	default: z.json().optional(),
	description: z.string().optional(),
	/** Values a person declared as examples of the item; any JSON, kept exactly as written. */
	examples: z.array(z.json()).optional(),
	/** Why a declared boundary intentionally accepts an unknown type; required by strict checks. */
	unknownReason: text.optional()
});

/** Authored usage, distinct from observed verification evidence. */
export const usageExampleSchema = z
	.strictObject({
		name: text.max(160),
		description: z.string().max(500).optional(),
		call: text.max(16_000).optional(),
		input: z.json(),
		output: z.json().optional(),
		error: z.json().optional()
	})
	.refine((example) => Object.hasOwn(example, 'output') !== Object.hasOwn(example, 'error'));

/** Reviewed helper declarations, derived at indexing time and pinned with the source. */
export const helperContractSchema = z.strictObject({
	name: text,
	source: text,
	inputs: z.array(contractItemSchema),
	output: z.string().optional(),
	pure: z.literal(true),
	/** Optional for reading historical manifests; current registry checks require examples. */
	examples: z
		.array(usageExampleSchema.refine((example) => Boolean(example.call)))
		.min(1)
		.max(64)
		.optional(),
	consumers: z.array(z.strictObject({ unit: identifier, symbol: text.optional() })).min(2)
});

export const unitDependencySchema = z.strictObject({
	unit: identifier,
	via: z.enum(dependencyVias),
	origin: z.enum(['derived', 'declared']),
	contract: z.string().optional()
});

export const performanceBudgetSchema = z.strictObject({
	workload: identifier,
	metric: z.enum(performanceMetrics),
	/** Execution target the budget applies to; the unit's default target when omitted. */
	target: z.enum(runtimeKinds).optional(),
	tolerance: z
		.number()
		.min(0)
		.max(performanceTolerance, 'cannot exceed the 5% policy; record a reviewer approval instead')
});

/** One way a unit can be executed. */
export const executionTargetSchema = z.strictObject({
	kind: z.enum(runtimeKinds),
	entry: text,
	environment: z.string().optional(),
	/** Exported function a module target calls with a runtime request; defaults to `invoke`. */
	handler: z.string().optional()
});

export const componentManifestSchema = z.strictObject({
	schemaVersion: z.literal(1),
	id: identifier,
	/** Stable identity written in the unit's source files; paths and ids may change around it. */
	uid: z.string().regex(uidPattern, 'must be u_ and ten base32 letters').optional(),
	kind: identifier,
	title: text,
	responsibility: text,
	/** `derived` marks the generated placeholder; `declared` marks a statement a person wrote. */
	responsibilityOrigin: z.enum(['derived', 'declared']),
	status: z.enum(['active', 'retired']),
	/** Source-declared atomic composition; absent on older revisions. */
	composition: compositionSchema.optional(),
	/** Committed usage documentation, read from the same source tree as this manifest. */
	documentation: z
		.string()
		.regex(/^(?!\/)(?!.*(?:^|\/)\.{1,2}(?:\/|$))[a-zA-Z0-9_./-]+\.md$/)
		.optional(),
	/** Internal implementation units stay addressable as dependencies but out of public catalogs. */
	catalog: z.strictObject({ visibility: z.enum(['public', 'internal']) }).optional(),
	/** Reviewed controls people intentionally change; other exports are implementation details. */
	configControls: z
		.array(
			z.strictObject({
				source: text,
				name: text,
				audience: z.enum(['user', 'developer', 'operator']),
				purpose: text
			})
		)
		.min(1)
		.optional(),
	retired: z.strictObject({ reason: text, at: text }).optional(),
	/** Retired identities this unit continues; their baselines and history carry over. */
	lineage: z.strictObject({ predecessors: z.array(identifier).min(1) }).optional(),
	owns: z.strictObject({ source: z.array(text), symbols: z.array(text) }),
	contract: sourceContractSchema(contractItemSchema),
	dependencies: z.array(unitDependencySchema),
	helperContracts: z.array(helperContractSchema).optional(),
	/** `kind` and `entry` name the default execution target; `targets` lists every applicable one. */
	runtime: executionTargetSchema.extend({ targets: z.array(executionTargetSchema).min(1) }),
	scenarios: z.array(identifier),
	/** The one recorded state used to preview a visual unit; never a planning design. */
	preview: z
		.strictObject({ scenario: identifier, state: identifier, viewport: identifier })
		.optional(),
	budgets: z.strictObject({
		size: z.literal('frozen'),
		complexity: z.literal('frozen'),
		performance: z.array(performanceBudgetSchema)
	})
});

export const scenarioManifestSchema = z.strictObject({
	video: videoManifestSchema.optional(),
	schemaVersion: z.literal(1),
	id: identifier,
	title: text,
	kind: z.enum(['ui', 'headless', 'audio']),
	units: z.array(identifier).min(1),
	states: z
		.array(
			z.strictObject({
				id: identifier,
				title: text,
				coverage: z.enum(['required', 'missing', 'inapplicable']),
				/** Required only when the scenario explicitly enrolls video. */
				motion: z.enum(['required', 'none']).optional(),
				motionReason: text.optional(),
				reason: z.string().optional(),
				/** Units shown by this state; omission retains historical scenario attribution. */
				units: z.array(identifier).min(1).optional()
			})
		)
		.min(1),
	viewports: z.array(
		z.strictObject({
			id: identifier,
			width: z.number().int().positive(),
			height: z.number().int().positive(),
			/** Device pixel ratio of the capture; pixel dimensions are multiplied by it. */
			scale: z.number().positive().optional()
		})
	),
	tests: z
		.array(
			z.strictObject({
				id: identifier,
				kind: z.enum(['unit', 'integration', 'e2e']),
				runner: z.enum(['vitest', 'playwright', 'command', 'godot']),
				fullOnly: z.literal(true).optional(),
				target: text,
				/** Existing repository-relative browser test for focused checks. */
				focusedTarget: z
					.string()
					.regex(/^(?:[\w-]+\/)+[\w.-]+\.spec\.[cm]?[jt]sx?$/)
					.optional(),
				cwd: z.string().optional(),
				/** Hard limit for this check; the configured default applies when omitted. */
				timeoutMs: z.number().int().positive().optional(),
				/** Memory the check reserves, so nested work it starts (a task CLI) fits its lease. */
				memoryMiB: z.number().int().positive().max(65536).optional()
			})
		)
		.min(1),
	/**
	 * The declared builds this scenario's checks use; an empty list means they use none; when present
	 * it replaces the inference from evidence.
	 */
	builds: z.array(identifier).optional(),
	evidence: z.array(
		z.strictObject({
			id: identifier,
			kind: z.enum(['screenshot', 'video', 'audio', 'output', 'assertions', 'trace', 'benchmark']),
			states: z.array(identifier),
			viewports: z.array(identifier),
			provenance: z.enum(['fixture', 'actual-capture']).optional(),
			/** The declared build whose server must have produced these captures. */
			build: identifier.optional(),
			/** A screenshot shows the viewport, full page, or explicitly bounded element. */
			capture: z.enum(['viewport', 'full-page', 'element']).optional(),
			required: z.boolean()
		})
	)
});

export type {
	ContractItem,
	UnitDependency,
	ComponentManifest,
	ScenarioManifest,
	RuntimeKind,
	ExecutionTarget
} from './unitTypes.types';
