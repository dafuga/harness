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

const observation = z.strictObject({
	value: z.string().regex(/^(result|error|fakes)(\.[\w$-]+)*$/),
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
	prepare: z.array(z.strictObject({ name, ...callShape })).optional(),
	fakes: z.record(name, fake).optional(),
	expect: expectation,
	timeoutMs: z.int().min(100).max(60_000).optional()
});

export type InvokeSpec = z.infer<typeof invokeSchema>;
export type CallShape = Pick<
	InvokeSpec,
	'file' | 'export' | 'construct' | 'method' | 'args' | 'await'
>;
export type FakeSpec = NonNullable<InvokeSpec['fakes']>[string];
export type FakeReply = NonNullable<FakeSpec['always']>;
export type ScriptedError = Extract<FakeReply, { throws: unknown }>['throws'];
export type Observation = NonNullable<InvokeSpec['expect']['observe']>[number];
export type Json = z.infer<ReturnType<typeof z.json>>;

/** What the worker is asked to run: the checked spec with every file as an absolute path. */
export interface CallJob {
	token: string;
	spec: InvokeSpec;
	/** The unit's own loadable source files, searched for an error class named without a file. */
	classFiles: string[];
}

export interface CallOutcome {
	verdict: 'proven' | 'refused' | 'contract-defect' | 'not-expressible';
	stage?: 'bind/setup' | 'action' | 'transcript' | 'assertion';
	reason: string;
}
