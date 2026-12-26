// @harness-uid u_vqnqshfas2
import { directReminderDestination } from './notificationRules';
import type {
	TrackerDestination,
	TrackerNotificationOptions
} from '../TrackerNotificationService.types';
import type { DeliveryAttempt, TrackerNotificationState } from './notificationState.types';
import { nextAttention } from './attentionBatch';
import { nextCallback, scanCallbacks } from './callbackDelivery';
import { completeDelivery } from './completeDelivery';
import { logFailure, sendOutcome } from './deliveryOutcome';
import { nextDirectReminder, scanDirectReminders } from './directReminders';
import { nextScheduledReminder, scanScheduledReminders } from './scheduledReminders';
import { nextOutbox } from './outboxRouting';
import { scanWebhookEvents } from './webhookEvents';
import { scanWebhookDue, scanWebhookFlags } from './webhookReminders';
import { replayState } from './notificationTickState';

async function deliver(
	options: TrackerNotificationOptions,
	attempt: DeliveryAttempt
): Promise<void> {
	const result = await sendOutcome(options, attempt);
	options.queue.update((state) => completeDelivery(state, attempt, result, options));
	logFailure(options, attempt, result);
}

async function sendNext(
	options: TrackerNotificationOptions,
	plan: (state: TrackerNotificationState) => DeliveryAttempt | undefined
): Promise<boolean> {
	if (options.queue.peek && !options.queue.peek((state) => plan(state))) return false;
	const attempt = options.queue.update((state) => {
		state.inFlight = plan(state);
		return state.inFlight;
	});
	if (!attempt) return false;
	await deliver(options, attempt);
	return true;
}

async function drain(
	options: TrackerNotificationOptions,
	plan: (state: TrackerNotificationState) => DeliveryAttempt | undefined
): Promise<void> {
	while (await sendNext(options, plan)) {
		// Each outcome settles its rows or schedules them beyond the current tick.
	}
}

function scan(
	options: TrackerNotificationOptions,
	now: number,
	webhookReady: boolean,
	itemIds?: readonly string[]
): void {
	const reminders = owns(options, 'reminders');
	const chief = !options.scheduledOnly && owns(options, 'chief');
	options.queue.update((state) => {
		if (reminders) scanScheduledReminders(state, options, now);
		if (!chief) {
			if (reminders) scanDirectReminders(state, options, now);
			return;
		}
		scanCallbacks(state, options.source, now, itemIds);
		if (webhookReady && options.webhook) {
			scanWebhookEvents(state, options.source, options.webhook, now);
			if (options.webhook.batch === false && !options.chiefOfStaff)
				scanWebhookFlags(state, options, now);
			scanWebhookDue(state, options, now);
		}
		if (reminders) scanDirectReminders(state, options, now);
	});
}

async function deliverWebhooks(
	options: TrackerNotificationOptions,
	destination: TrackerDestination,
	tick: { now: number; recoveredAttention: boolean }
): Promise<void> {
	await drain(options, (state) => nextOutbox(state, options, destination, tick.now));
	if (!tick.recoveredAttention)
		await sendNext(options, (state) => nextAttention(state, options, tick.now));
}

function availableWebhook(options: TrackerNotificationOptions): TrackerDestination | undefined {
	const chief = options.role === 'hub' ? options.webhook?.destination : undefined;
	return chief && (options.destinations.available(chief) || options.chiefSession)
		? chief
		: undefined;
}

async function deliverDirectReminder(
	options: TrackerNotificationOptions,
	{ now, paused, issued }: { now: number; paused: boolean; issued?: DeliveryAttempt }
) {
	const direct = directReminderDestination(options);
	if (!direct || issued?.kind === 'reminders') return;
	if (paused && direct === options.webhook?.destination && direct !== options.chiefOfStaff) return;
	await sendNext(options, (state) => nextDirectReminder(state, options, direct, now));
}

export async function runNotificationTick(
	options: TrackerNotificationOptions,
	itemIds?: readonly string[]
): Promise<void> {
	const { issued, paused, held } = replayState(options);
	const reminders = owns(options, 'reminders');
	const chiefOwned = owns(options, 'chief');
	if (held || !ownsAttempt(issued, reminders, chiefOwned)) return;
	if (issued) await deliver(options, issued);
	const now = options.now();
	const chief = availableWebhook(options);
	scan(options, now, Boolean(chief), itemIds);
	if (reminders) {
		await drain(options, (state) => nextScheduledReminder(state, options, now));
		await deliverDirectReminder(options, { now, paused, issued });
	}
	if (options.scheduledOnly || !chiefOwned) return;
	await drain(options, (state) => nextCallback(state, options.source, now));
	if (chief)
		await deliverWebhooks(options, chief, {
			now,
			recoveredAttention: issued?.kind === 'attention'
		});
}

function ownsAttempt(issued: DeliveryAttempt | undefined, reminders: boolean, chief: boolean) {
	if (!issued) return true;
	return issued.kind === 'scheduled' || issued.kind === 'reminders' ? reminders : chief;
}

function owns(options: TrackerNotificationOptions, job: string) {
	return options.ownsJob?.(job) !== false;
}
