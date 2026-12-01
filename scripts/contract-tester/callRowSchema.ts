import { z } from 'zod';

/** The data shape of a row's `invoke` field. README "Call rows" documents every field. */
const name = z.string().regex(/^[A-Za-z_$][\w$]*$/);
const text = z.string().min(1);
const values = z.array(z.json());

/** How to build an error a fake throws: `new Class(message)` or `new Class(...construct)`. */
const scriptedError = z
	.strictObject({
		class: name,
		message: z.string().optional(),
		construct: values.optional(),
		file: text.optional()
	})
	.refine((error) => error.message === undefined || error.construct === undefined, {
		message: 'A scripted error takes message or construct, not both.'
	});

const reply = z.union([
	z.strictObject({ returns: z.json() }),
	z.strictObject({ resolves: z.json() }),
	z.strictObject({ returnsArg: z.int().min(0) }),
	z.strictObject({ throws: scriptedError }),
	z.strictObject({ rejects: scriptedError })
]);

const fake = z
	.strictObject({
		replies: z.array(reply).optional(),
		always: reply.optional(),
		expectCalls: z.array(values).optional()
	})
	.refine((spec) => (spec.replies === undefined) !== (spec.always === undefined), {
		message: 'A fake takes exactly one of replies or always.'
	});

const callShape = {
	file: text,
	export: name,
	construct: values.optional(),
	method: name.optional(),
	args: values.optional(),
	await: z.boolean().optional()
};

/** What is done to the result after the judged call: a method call on it, or a member set on it. */
const step = z.union([
	z.strictObject({ method: name, args: values.optional(), await: z.boolean().optional() }),
	z.strictObject({ set: name, value: z.json() })
]);

const observation = z.strictObject({
	value: z.string().regex(/^(result|error|fakes|steps)(\.[\w$-]+)*$/),
	test: z
		.union([
			z.literal('defined'),
			z.literal('nonEmptyString'),
			z.strictObject({ equalTo: z.json() })
		])
		.optional(),
	equals: z.json()
});

const expectation = z
	.strictObject({
		returns: z.json().optional(),
		throws: z.strictObject({ class: name, message: z.string(), file: text.optional() }).optional(),
		observe: z.array(observation).min(1).optional()
	})
	.refine((expect) => Object.keys(expect).length > 0, {
		message: 'expect needs returns, throws or observe.'
	});

export const invokeSchema = z.strictObject({
	...callShape,
	/** Package folder whose Vite server loads the modules (Svelte runes, aliases, `$app/*`). */
	pkgDir: text.optional(),
	/** Replaced imports; the shape of `ssr.modules`, validated by standInSchema.ts. */
	modules: z.unknown().optional(),
	/** The export is not called: it is the result itself. */
	asValue: z.literal(true).optional(),
	then: z.array(step).min(1).optional(),
	prepare: z.array(z.strictObject({ name, ...callShape })).optional(),
	fakes: z.record(name, fake).optional(),
	expect: expectation,
	timeoutMs: z.int().min(100).max(60_000).optional()
});
