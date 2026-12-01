import { runCommandLine } from './callRowCli';
import type { Observed } from './callRowJudge.types';
import type { CallOutcome, InvokeSpec, ThenStep } from './callRowSchema.types';
import { answerRequest } from './callRowRequest';
import { isThenable, perform, resolveTarget } from './callRowTarget';
import { materialize, readPath } from './callRowValues';
import type { ValueContext } from './callRowValues.types';
import type { Exports, Performed, RowLoader } from './callRowWorker.types';

function refused(stage: CallOutcome['stage'], reason: string): CallOutcome {
	return { verdict: 'refused', stage, reason };
}

/** A promise is awaited only when the row says so; otherwise the call or step is refused. */
async function settled(
	value: unknown,
	wait: boolean | undefined,
	what: string
): Promise<Performed> {
	if (!isThenable(value)) return { ok: true, value };
	if (wait) return { ok: true, value: await value };
	value.then(undefined, () => undefined);
	return {
		ok: false,
		reason: `${what} returned a promise, but the row does not say "await": true.`
	};
}

/** One `then` step: a method called on the result, or a member set on it. */
async function runStep(
	subject: unknown,
	step: ThenStep,
	at: string,
	context: ValueContext
): Promise<Performed> {
	if (subject === null || (typeof subject !== 'object' && typeof subject !== 'function')) {
		return { ok: false, reason: `${at}: the result is not an object.` };
	}
	if ('set' in step) {
		const done = Reflect.set(subject, step.set, materialize(step.value, context));
		if (done) return { ok: true, value: undefined };
		return { ok: false, reason: `${at}: result.${step.set} cannot be set.` };
	}
	const method = readPath(subject, [step.method]);
	if (typeof method !== 'function') {
		return { ok: false, reason: `${at}: result.${step.method} is not a function.` };
	}
	const args = (step.args ?? []).map((item) => materialize(item, context));
	const returned: unknown = Reflect.apply(method, subject, args);
	return settled(returned, step.await, `${at}: result.${step.method}`);
}

/** The judged call itself: a plain call, a command line, or an endpoint answering a request. */
async function start(
	exports: Exports,
	spec: InvokeSpec,
	context: ValueContext,
	loader: RowLoader
): Promise<Performed | CallOutcome> {
	if (spec.request || spec.argv) {
		const target = resolveTarget(exports, spec, context);
		if (!target.ok) return refused('bind/setup', target.reason);
		if (!target.invoke) return refused('bind/setup', `Export ${spec.export} is not a function.`);
		if (spec.argv) return { ok: true, value: await runCommandLine(target.invoke, spec.argv) };
		return answerRequest(target.invoke, spec.request!, context, loader);
	}
	const started = perform(exports, spec, context);
	if (!started.ok) return refused('bind/setup', started.reason);
	const done = await settled(started.value, spec.await, 'The call');
	return done.ok ? done : refused('action', done.reason);
}

/**
 * Makes the judged call, then the row's `then` steps on its result, in order. Whatever throws
 * first ends the row as a thrown error; `steps` holds what the finished steps returned.
 */
export async function observeCall(
	exports: Exports,
	spec: InvokeSpec,
	context: ValueContext,
	loader: RowLoader
): Promise<Observed | CallOutcome> {
	const steps: unknown[] = [];
	try {
		const started = await start(exports, spec, context, loader);
		if ('verdict' in started) return started;
		if (!started.ok) return refused('action', started.reason);
		for (const [index, step] of (spec.then ?? []).entries()) {
			const done = await runStep(started.value, step, `invoke.then[${index}]`, context);
			if (!done.ok) return refused('action', done.reason);
			steps.push(done.value);
		}
		return { threw: false, value: started.value, steps };
	} catch (error) {
		return { threw: true, value: error, steps };
	}
}
