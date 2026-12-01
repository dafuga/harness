import { clearInterval, setInterval } from 'node:timers';
import { createFakes } from './callRowFakes';
import { judgeCall } from './callRowJudge';
import type { Constructor } from './callRowJudge.types';
import { CALL_LOADED_MARK, openLoader } from './callRowLoader';
import type {
	CallJob,
	CallOutcome,
	FakeReply,
	InvokeSpec,
	ScriptedError
} from './callRowSchema.types';
import { observeCall } from './callRowSubject';
import { perform } from './callRowTarget';
import { materialize, readPath } from './callRowValues';
import type { ValueContext } from './callRowValues.types';
import { builtinErrorClass } from './lockedEvidence';
import type { Exports, Loader, RowLoader } from './callRowWorker.types';

function setupFailure(reason: string): CallOutcome {
	return { verdict: 'not-expressible', stage: 'bind/setup', reason };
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

/** Loads the row's modules; a stand-in the loaded code cannot use is the row's own fault. */
async function loadRow(
	job: CallJob
): Promise<{ loader: RowLoader; exports: Exports } | CallOutcome> {
	const { spec } = job;
	let loader: RowLoader | undefined;
	try {
		loader = await openLoader(job);
		const exports = await loader.load(spec.file);
		for (const step of spec.prepare ?? []) await loader.load(step.file);
		if (!loader.faults.length) return { loader, exports };
	} catch (error) {
		if (!loader?.faults.length) {
			const how = job.vite ? `through the Vite server of ${job.vite.pkgDir}` : 'in the Node worker';
			return setupFailure(`Cannot load ${spec.file} ${how}: ${String(error)}`);
		}
	}
	return {
		verdict: 'contract-defect',
		stage: 'bind/setup',
		reason: `Cannot use ${loader.faults[0]}`
	};
}

async function decide(job: CallJob): Promise<CallOutcome> {
	const { spec } = job;
	const loaded = await loadRow(job);
	if ('verdict' in loaded) return loaded;
	const { loader, exports } = loaded;
	const findClass = classFinder(job, loader.load);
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
	// From here on the parent counts the row's own deadline, not the time loading took.
	await Bun.write(Bun.stdout, `\n${CALL_LOADED_MARK}\n`);
	const unprepared = await runPrepare(spec, loader.load, context, refs);
	if (unprepared) return unprepared;
	const observed = await observeCall(exports, spec, context, loader);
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
