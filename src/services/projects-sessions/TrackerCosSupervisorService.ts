// @harness-uid u_tvt5wksz4d
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { cosHostCommand } from '../../adapters/projects-sessions/tracker-cos-supervisor/cosHostCommand';
import {
	cosConversationSaved,
	cosTmux,
	observeCosSession
} from '../../adapters/projects-sessions/tracker-cos-supervisor/observeCosSession';
import { cosHealthyAfter, planCosRestart } from './tracker-cos-supervisor/planCosRestart';
import { cosSessionCommand } from './tracker-cos-supervisor/cosSessionCommand';
import {
	cosPaused,
	pauseCos,
	readCosState,
	writeCosState
} from './tracker-cos-supervisor/cosSupervisorState';
import { reportCosRestart } from './tracker-cos-supervisor/reportCosRestart';
import type {
	CosObservation,
	CosRestartPlan,
	CosSupervisorOptions,
	CosSupervisorState,
	CosTickReport
} from './TrackerCosSupervisorService.types';

/** Keeps the one Chief of Staff session running: each tick is a complete, independent check. */
export class TrackerCosSupervisorService {
	constructor(private readonly options: CosSupervisorOptions) {}

	pause(paused = true): void {
		pauseCos(this.options, paused);
	}

	async inspect(signal: AbortSignal) {
		const seen = await observeCosSession(this.options, signal);
		return { ...seen, paused: cosPaused(this.options), state: readCosState(this.options) };
	}

	async tick(signal: AbortSignal): Promise<CosTickReport> {
		if (cosPaused(this.options)) return { status: 'paused' };
		let seen = await observeCosSession(this.options, signal);
		if (seen.alive) return this.alive(seen);
		// Somebody reopening it by hand needs a moment before it counts as missing.
		await delay(this.options.settleMs ?? 10_000, undefined, { signal });
		seen = await observeCosSession(this.options, signal);
		if (seen.alive) return this.alive(seen);
		if (seen.elsewhere.length) return { status: 'elsewhere', pids: seen.elsewhere };
		return this.recover(signal);
	}

	private alive({ sessionId }: CosObservation): CosTickReport {
		const state = readCosState(this.options);
		const healthy = this.now() - (state.startedAt ?? 0) >= cosHealthyAfter;
		const next = {
			...state,
			...(sessionId && { sessionId }),
			...(healthy && { failures: 0, retryAt: 0 })
		};
		if (JSON.stringify(next) !== JSON.stringify(state)) writeCosState(this.options, next);
		return { status: 'alive', sessionId: next.sessionId };
	}

	private async recover(signal: AbortSignal): Promise<CosTickReport> {
		const state = readCosState(this.options);
		const previous = state.sessionId;
		const resumable = Boolean(previous && cosConversationSaved(this.options, previous));
		const plan = planCosRestart(state, { now: this.now(), resumable });
		if (plan.action === 'wait') return { status: 'waiting' };
		const outcome = await this.restart(state, plan, signal);
		await reportCosRestart(this.options, { outcome, previous, alert: plan.alert }, signal);
		return outcome;
	}

	private async restart(
		state: CosSupervisorState,
		plan: Extract<CosRestartPlan, { action: 'start' }>,
		signal: AbortSignal
	): Promise<CosTickReport> {
		const { failures, retryAt } = plan;
		const startedAt = this.now();
		let attempt = await this.start(state, plan.mode, signal);
		if (!attempt.alive && plan.mode === 'resume')
			attempt = await this.start(state, 'fresh', signal);
		const { alive, mode, sessionId } = attempt;
		// A session that never ran leaves the earlier conversation available to the next try.
		writeCosState(this.options, {
			...state,
			...(alive && { sessionId }),
			startedAt,
			mode,
			failures,
			retryAt
		});
		return { status: alive ? 'restarted' : 'failed', mode, sessionId };
	}

	private async start(state: CosSupervisorState, mode: 'resume' | 'fresh', signal: AbortSignal) {
		const { session, directory, home, verifyMs = 45_000 } = this.options;
		const sessionId = mode === 'resume' ? state.sessionId! : randomUUID();
		// Only an empty shell can be left under the name: a running agent returned above.
		await this.run(cosTmux(this.options, 'kill-session', '-t', `=${session}`), signal);
		const command = cosSessionCommand(this.options, { mode, sessionId });
		const size = ['-x', '220', '-y', '50'];
		const create = ['new-session', '-d', '-s', session, '-c', directory, '-e', `HOME=${home}`];
		// As separate words tmux runs this itself; one string goes to the login shell, which may be fish.
		const posix = ['/bin/sh', '-c', command];
		await this.run(cosTmux(this.options, '-u', ...create, ...size, ...posix), signal);
		await delay(verifyMs, undefined, { signal });
		const { alive } = await observeCosSession(this.options, signal);
		return { alive, mode, sessionId };
	}

	private run(command: string[], signal: AbortSignal) {
		return cosHostCommand(this.options, command, signal);
	}

	private now(): number {
		return (this.options.now ?? Date.now)();
	}
}
