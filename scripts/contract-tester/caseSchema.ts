// @harness-uid u_7pdzn43rsi
import { z } from 'zod';

const name = z.string().regex(/^[A-Za-z_$][\w$]*$/);
const id = z.string().regex(/^[a-z0-9][a-z0-9.-]*$/);
const text = z.string().min(1);

const error = z.strictObject({ class: name, message: z.string(), source: text.optional() });
const returns = z.union([
	z.strictObject({ value: z.json() }),
	z.strictObject({ undefined: z.literal(true) })
]);
const outcome = z.union([returns, z.strictObject({ throws: error })]);
const argument = z.union([
	z.strictObject({ value: z.json() }),
	z.strictObject({ undefined: z.literal(true) }),
	z.strictObject({ fake: id }),
	z.strictObject({ clock: z.literal(true) }),
	z.strictObject({ workspace: z.literal('empty-git') })
]);
const args = z.array(argument);
const fixtureRef = z.strictObject({ fixture: id });
const callInput = z.strictObject({ args });
const cliTarget = z.strictObject({ source: text, export: name, method: name.optional() });
const callTarget = cliTarget.extend({ access: z.enum(['get', 'static']).optional() });
const clockConfig = z.strictObject({
	startMs: z.number().finite().min(0).default(0),
	advanceMs: z.number().finite().min(0).optional()
});
const timeoutExpect = z.strictObject({
	timeout: z.strictObject({
		message: z.string().default('Provider call timed out.'),
		afterMs: z.number().finite().min(0).optional()
	})
});
const interaction = z.strictObject({
	provider: id,
	operation: text,
	args: z.array(z.json()),
	expect: z.union([
		returns,
		z.strictObject({ throws: error.omit({ source: true }) }),
		timeoutExpect
	])
});
const call = z.strictObject({
	id,
	kind: z.literal('call'),
	target: callTarget,
	construct: args.optional(),
	input: z.union([callInput, fixtureRef]),
	fakes: z.array(interaction).default([]),
	expect: outcome
});
const cli = z.strictObject({
	id,
	kind: z.literal('cli'),
	target: cliTarget,
	construct: args.optional(),
	argv: z.array(z.string()),
	fakes: z.array(interaction).default([]),
	expect: z.strictObject({ exit: z.int().min(0).max(255), stdout: z.string(), stderr: z.string() })
});
const transitionExpect = z.union([
	z.strictObject({ state: z.json(), allowed: z.literal(true).default(true) }),
	z.strictObject({ refused: z.literal(true), throws: error }),
	z.strictObject({ refused: z.literal(true), state: z.json() })
]);
const transition = z.strictObject({
	id,
	kind: z.literal('transition'),
	target: callTarget,
	construct: args.optional(),
	clock: clockConfig.optional(),
	from: z.json(),
	event: z.json(),
	args: args.optional(),
	fakes: z.array(interaction).default([]),
	expect: transitionExpect
});
const flowStep = z.strictObject({
	target: callTarget.optional(),
	args,
	advanceMs: z.number().finite().min(0).optional(),
	expect: outcome
});
const flowReplay = z.strictObject({
	id,
	kind: z.literal('flow-replay'),
	target: callTarget,
	construct: args.optional(),
	clock: z.strictObject({ startMs: z.number().finite().min(0).default(0) }).optional(),
	steps: z.array(flowStep).min(1),
	fakes: z.array(interaction).default([]),
	expectOrder: z.array(z.strictObject({ provider: id, operation: text })).optional()
});
const failure = z.strictObject({
	id,
	kind: z.literal('failure'),
	fault: z.enum(['error', 'timeout', 'duplicate']),
	target: callTarget,
	construct: args.optional(),
	clock: z.strictObject({ startMs: z.number().finite().min(0).default(0) }).optional(),
	input: z.union([callInput, fixtureRef]),
	repeat: z.int().min(1).max(5).optional(),
	fakes: z.array(interaction).min(1),
	expect: outcome
});
export const suiteSchema = z.strictObject({
	schemaVersion: z.literal(1),
	fixtures: z.record(id, callInput).default({}),
	modules: z
		.array(
			z.strictObject({
				unit: id,
				cases: z
					.array(z.discriminatedUnion('kind', [call, cli, transition, flowReplay, failure]))
					.min(1)
			})
		)
		.min(1)
});
