// @harness-uid u_h2cj5iwl23
import { z } from 'zod';
import { nullWhenEmpty, rowDataFields, type RowDataField } from './rowDataFormats';
import { rowFixture } from './stepFixture';
import { unitIdPattern } from '../../src/core/development-tooling/unitTypes';
import { wantedContractSchema } from '../../src/repositories/agents-providers/module-task-repository/taskSchemas';

const text = z.string().trim().min(1).max(400);
const id = z.string().regex(unitIdPattern).max(150);
const name = z.string().trim().min(1).max(100);

export const moduleMapSchema = z.strictObject({
	modules: z
		.array(
			z.strictObject({
				id,
				responsibility: text,
				dependencies: z.array(z.strictObject({ owner: id, interface: name, need: text }))
			})
		)
		.min(1)
});

const field = z.strictObject({ name, type: text });
const shape = z.strictObject({
	name,
	parameters: z.array(field).max(16),
	returns: text,
	events: z.array(field).max(16)
});
const connection = z.strictObject({ owner: id, shape });

export const ownerShapesSchema = z.strictObject({ shapes: z.array(shape) });
export const ownerBatchSchema = z.strictObject({
	owners: z
		.array(z.strictObject({ id, shapes: z.array(shape) }))
		.min(2)
		.max(13)
});
export const changeRequestSchema = z.strictObject({ owner: id, shape, reason: text });

const evidenceSchema = z.strictObject({
	lane: z.enum(['node', 'browser']),
	values: z.array(z.union([z.string(), z.number(), z.boolean(), z.null()])).max(20),
	throws: z.strictObject({ className: text, message: z.string() }).nullable()
});

const writtenRow = z.strictObject({
	evidence: evidenceSchema.optional(),
	fixture: rowFixture.nullable().optional(),
	title: text,
	state: id,
	arrange: text,
	assert: text,
	caseId: id.optional(),
	call: text.optional(),
	kind: z.enum(['state', 'error', 'default']).optional(),
	subject: text.optional()
});
/**
 * The data fields a later stage adds to a row (see rowDataFormats.ts). The shared tester owns
 * their formats and checks them, so here they are any JSON, and never required.
 */
const laterData = z.unknown().nullable().optional();
const rowData = Object.fromEntries(
	rowDataFields.filter((field) => field !== nullWhenEmpty).map((field) => [field, laterData])
) as Record<Exclude<RowDataField, typeof nullWhenEmpty>, typeof laterData>;
const assertionRow = writtenRow.extend(rowData);
export const contractDraftSchema = z.strictObject({
	contract: wantedContractSchema,
	sourceBindings: z.strictObject({ uses: z.array(text), provides: z.array(text) }).optional(),
	behavior: z
		.strictObject({
			errors: text,
			defaults: text,
			normalization: text,
			deduplication: text,
			dependencies: text
		})
		.optional(),
	provides: z.array(shape),
	uses: z.array(connection),
	states: z
		.array(z.strictObject({ id, description: text }))
		.min(1)
		.max(20),
	rules: z.array(text).min(1).max(20),
	exampleTests: z.array(assertionRow).min(1).max(30),
	requests: z.array(changeRequestSchema)
});

export const draftBatchSchema = z.strictObject({
	drafts: z
		.array(z.strictObject({ id, draft: contractDraftSchema }))
		.min(2)
		.max(13)
});
export const arbitrationSchema = z.strictObject({
	decisions: z.array(
		z.strictObject({ request: z.number().int().nonnegative(), approved: z.boolean(), reason: text })
	)
});

export const draftChangesSchema = z.strictObject({
	changes: z.array(z.strictObject({ id, draft: contractDraftSchema })).max(13)
});

export const completeAssertionRow = writtenRow.required().extend(rowData);
const benchmarkDraft = contractDraftSchema.extend({
	behavior: contractDraftSchema.shape.behavior.unwrap(),
	sourceBindings: contractDraftSchema.shape.sourceBindings.unwrap(),
	exampleTests: z.array(completeAssertionRow).min(1).max(30)
});
/** One contract check as the outline call lists it: what must be proven, not yet how. */
export const outlineRow = z.strictObject({
	caseId: id,
	state: id,
	kind: z.enum(['state', 'error', 'default']),
	subject: text,
	title: text,
	lane: z.enum(['node', 'browser'])
});
export const outlineChangesSchema = z.strictObject({
	changes: z
		.array(
			z.strictObject({
				id,
				draft: benchmarkDraft.extend({ exampleTests: z.array(outlineRow).min(1).max(30) })
			})
		)
		.max(1)
});

export const benchmarkDraftChangesSchema = z.strictObject({
	changes: z.array(z.strictObject({ id, draft: benchmarkDraft })).max(13)
});

export const compactPlanSchema = z.strictObject({
	roles: z
		.array(
			z.strictObject({
				ordinal: z.number().int().min(0).max(99),
				responsibility: z.string().trim().min(1).max(180)
			})
		)
		.min(1)
		.max(100)
});
