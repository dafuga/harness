import type { MockGuardEnv, MockSinkState, MockTimerSinks } from './timerInternals.types';
import type { ProcessSink, PushSenderView, ReminderSink, WebPushSink } from './timers.types';

/** Refuse mock timer sinks in production or when mock mode is not explicitly enabled. */
export function assertTimerMockAllowed(env: MockGuardEnv): void {
	const envNames = [env.NODE_ENV, env.ENVIRONMENT, env.TRACKER_ENV]
		.filter((value): value is string => typeof value === 'string')
		.map((value) => value.trim().toLowerCase());
	if (envNames.some((value) => value === 'production' || value === 'prod')) {
		throw new Error('Tracker timer MOCK mode is forbidden in production');
	}
	if (env.TRACKER_TIMER_MOCK !== '1' && env.TRACKER_TIMER_MOCK !== 'true') {
		throw new Error('Tracker timer MOCK mode requires TRACKER_TIMER_MOCK=1');
	}
}

/** Create deterministic, network-free fake sinks for web push, reminders, and recurring runs. */
export function createMockTimerSinks(env: MockGuardEnv): MockTimerSinks {
	assertTimerMockAllowed(env);
	const state: MockSinkState = {
		logs: ['[MOCK] Tracker timer initialized fake sinks'],
		pushMessages: [],
		pushReports: [],
		reminderDeliveries: [],
		runIntents: [],
		outcomes: new Map(),
		quiet: { enabled: false, start: '22:00', end: '08:00' },
		subscriptions: [],
		viewError: null,
		reminderOutcome: { ok: true }
	};
	return {
		logs: state.logs,
		pushMessages: state.pushMessages,
		pushReports: state.pushReports,
		reminderDeliveries: state.reminderDeliveries,
		runIntents: state.runIntents,
		webPush: buildWebPushSink(state),
		reminders: buildReminderSink(state),
		process: buildProcessSink(state),
		setQuietHours: (next) => {
			state.quiet = next;
		},
		setSubscriptions: (next) => {
			state.subscriptions = [...next];
		},
		setPushOutcome: (endpoint, outcome) => {
			state.outcomes.set(endpoint, outcome);
		},
		setPushViewError: (error) => {
			state.viewError = error;
		},
		setReminderOutcome: (outcome) => {
			state.reminderOutcome = outcome;
		},
		activeEndpoints: () => state.subscriptions.map((sub) => sub.endpoint)
	};
}

function buildWebPushSink(state: MockSinkState): WebPushSink {
	return {
		async readSenderView(): Promise<PushSenderView> {
			if (state.viewError) {
				state.logs.push(`[MOCK] Tracker timer web-push view error: ${state.viewError}`);
				throw new Error(state.viewError);
			}
			return { quiet: state.quiet, subscriptions: [...state.subscriptions] };
		},
		async send(target, message) {
			const outcome = state.outcomes.get(target.endpoint) ?? 'delivered';
			state.logs.push(`[MOCK] Tracker timer web-push send ${target.endpoint} -> ${outcome}`);
			if (outcome === 'delivered') state.pushMessages.push({ endpoint: target.endpoint, message });
			return outcome;
		},
		async reportDelivery(report) {
			state.logs.push(
				`[MOCK] Tracker timer web-push report delivered=${report.delivered.length} gone=${report.gone.length}`
			);
			state.pushReports.push(report);
			if (report.gone.length) {
				const goneSet = new Set(report.gone);
				state.subscriptions = state.subscriptions.filter((sub) => !goneSet.has(sub.endpoint));
			}
		}
	};
}

function buildReminderSink(state: MockSinkState): ReminderSink {
	return {
		async deliver(delivery) {
			const status = state.reminderOutcome.ok ? 'ok' : 'failed';
			state.logs.push(`[MOCK] Tracker timer reminder deliver ${delivery.itemId} -> ${status}`);
			if (state.reminderOutcome.ok) state.reminderDeliveries.push(delivery);
			return state.reminderOutcome;
		}
	};
}

function buildProcessSink(state: MockSinkState): ProcessSink {
	return {
		async enqueueRunIntent(intent) {
			state.logs.push(
				`[MOCK] Tracker timer recurring intent ${intent.itemId} @ ${intent.occurrence}`
			);
			state.runIntents.push(intent);
		}
	};
}
