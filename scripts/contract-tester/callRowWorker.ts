// @harness-uid u_j2pmfrifyj
import { resolve } from 'node:path';
import { clearInterval, setInterval } from 'node:timers';
import { pathToFileURL } from 'node:url';
import { createFakes } from './callRowFakes';
import { judgeCall } from './callRowJudge';
import type { Constructor, Observed } from './callRowJudge.types';
import type {
	CallJob,
	CallOutcome,
	CallShape,
	FakeReply,
	InvokeSpec,
	ScriptedError
} from './callRowSchema.types';
import { materialize, readPath } from './callRowValues';
import type { ValueContext } from './callRowValues.types';
import { builtinErrorClass } from './lockedEvidence';
import type { Exports, Loader, Performed } from './callRowWorker.types';

function setupFailure(reason: string): CallOutcome {
	return { verdict: 'not-expressible', stage: 'bind/setup', reason };
}

function moduleLoader(): Loader {
	const loaded = new Map<string, Promise<Exports>>();
	return (file) => {
		const pending =
			loaded.get(file) ?? (import(pathToFileURL(resolve(file)).href) as Promise<Exports>);
		loaded.set(file, pending);
		return pending;
	};
}

function classFinder(job: CallJob, load: Loader) {
	return async (name: string, file?: string): Promise<Constructor | undefined> => {
		for (const candidate of file ? [file] : job.classFiles) {
			const exports = await load(candidate).catch(() => undefined);
			const found = exports && Object.hasOwn(exports, name) ? exports[name] : undefined;
			if (typeof found === 'function') return found as Constructor;
		}
		const builtIn = file ? undefined : builtinErrorClass(name);
		return typeof builtIn === 'function' ? (builtIn as Constructor) : undefined;
	};
}

function scriptedError(reply: FakeReply): ScriptedError | undefined {
	if ('throws' in reply) return reply.throws;
	return 'rejects' in reply ? reply.rejects : undefined;
}

/** Resolves every error class the fakes are scripted to throw before anything is called. */
async function scriptedClasses(spec: InvokeSpec, find: ReturnType<typeof classFinder>) {
	const classes = new Map<ScriptedError, Constructor>();
	const replies = Object.values(spec.fakes ?? {}).flatMap((fake) =>
		fake.always ? [fake.always] : (fake.replies ?? [])
	);
	for (const reply of replies) {
		const error = scriptedError(reply);
		if (!error) continue;
		const ctor = await find(error.class, error.file);
		if (!ctor) return `Cannot resolve the scripted error class ${error.class}.`;
		classes.set(error, ctor);
	}
	return classes;
}

function receiverOf(entry: unknown, shape: CallShape, context: ValueContext): Performed {
	if (!shape.construct) return { ok: true, value: entry };
	if (typeof entry !== 'function') {
		return { ok: false, reason: `Export ${shape.export} is not a class.` };
	}
	const args = shape.construct.map((item) => materialize(item, context));
	return { ok: true, value: Reflect.construct(entry, args) };
}

/** Runs one call shape: a function call, a construction, or a method call on the instance or export. */
function perform(exports: Exports, shape: CallShape, context: ValueContext): Performed {
	if (!Object.hasOwn(exports, shape.export)) {
		return { ok: false, reason: `${shape.export} is not exported by ${shape.file}.` };
	}
	const entry = exports[shape.export];
	const args = (shape.args ?? []).map((item) => materialize(item, context));
	const receiver = receiverOf(entry, shape, context);
	if (!receiver.ok || (shape.construct && !shape.method)) return receiver;
	const target = shape.method ? readPath(receiver.value, [shape.method]) : entry;
	if (typeof target !== 'function') {
		const what = shape.method ? `${shape.export}.${shape.method}` : `Export ${shape.export}`;
		return { ok: false, reason: `${what} is not a function.` };
	}
	return {
		ok: true,
		value: Reflect.apply(target, shape.method ? receiver.value : undefined, args)
	};
}

function isThenable(value: unknown): value is PromiseLike<unknown> {
	return typeof readPath(value, ['then']) === 'function';
}

async function observeCall(
	exports: Exports,
	spec: InvokeSpec,
	context: ValueContext
): Promise<Observed | CallOutcome> {
	try {
		const started = perform(exports, spec, context);
		if (!started.ok) return { verdict: 'refused', stage: 'bind/setup', reason: started.reason };
		if (!isThenable(started.value)) return { threw: false, value: started.value };
		if (spec.await) return { threw: false, value: await started.value };
		started.value.then(undefined, () => undefined);
		const reason = 'The call returned a promise, but the row does not say "await": true.';
		return { verdict: 'refused', stage: 'action', reason };
	} catch (error) {
		return { threw: true, value: error };
	}
}

async function runPrepare(
	spec: InvokeSpec,
	load: Loader,
	context: ValueContext,
	refs: Map<string, unknown>
): Promise<CallOutcome | null> {
	for (const step of spec.prepare ?? []) {
		try {
			const done = perform(await load(step.file), step, context);
			if (!done.ok) return setupFailure(`Prepare step ${step.name}: ${done.reason}`);
			refs.set(step.name, step.await ? await done.value : done.value);
		} catch (error) {
			return setupFailure(`Prepare step ${step.name} failed: ${String(error)}`);
		}
	}
	return null;
}

async function decide(job: CallJob): Promise<CallOutcome> {
	const { spec } = job;
	const load = moduleLoader();
	const exports = await load(spec.file).catch((error: unknown) => String(error));
	if (typeof exports === 'string') {
		return setupFailure(`Cannot load ${spec.file} in the Node worker: ${exports}`);
	}
	const findClass = classFinder(job, load);
	const classes = await scriptedClasses(spec, findClass);
	if (typeof classes === 'string') return setupFailure(classes);
	const refs = new Map<string, unknown>();
	const context: ValueContext = {
		fake: (name) => fakes.fn(name),
		ref: (path) => readPath(refs.get(path.split('.')[0]), path.split('.').slice(1))
	};
	const fakes = createFakes(spec.fakes ?? {}, {
		value: (data) => materialize(data, context),
		error: (error) =>
			Reflect.construct(
				classes.get(error)!,
				error.construct?.map((item) => materialize(item, context)) ??
					(error.message === undefined ? [] : [error.message])
			)
	});
	const unprepared = await runPrepare(spec, load, context, refs);
	if (unprepared) return unprepared;
	const observed = await observeCall(exports, spec, context);
	if ('verdict' in observed) return observed;
	return judgeCall({ spec, observed, fakes, context, findClass });
}

/** Worker entry: reads one job from stdin and writes its outcome after the job's token. */
export async function runCallWorker(): Promise<void> {
	const job = (await Bun.stdin.json()) as CallJob;
	// A promise that never settles must hold the process until the parent's deadline, not end it.
	const hold = setInterval(() => undefined, 1 << 30);
	const outcome = await decide(job).catch((error: unknown) =>
		setupFailure(`The call worker failed: ${String(error)}`)
	);
	clearInterval(hold);
	await Bun.write(Bun.stdout, `\n${job.token}${JSON.stringify(outcome)}\n`);
	process.exit(0);
}
