// @harness-uid u_ksy76trvsj
import type {
	TrackerDispatchWrites,
	TrackerLaunchIntent
} from '../../../services/agents-providers/TrackerDispatcherService.types';

function launchJournalFields(intent: TrackerLaunchIntent | null) {
	return {
		auto: intent?.token ?? null,
		launch_target: intent?.target ?? null,
		launch_source: intent?.source ?? null,
		launch_pick: intent?.scheduledPick ? JSON.stringify(intent.scheduledPick) : null
	};
}

/** A new question replaces the earlier ask, so its choices must not stay attached. */
function replacedAsk(question: string | null | undefined): Record<string, unknown> {
	return question ? { question, options: null, confirm: null } : {};
}

function launchRequestNote({ source, target, scheduledPick }: TrackerLaunchIntent) {
	if (source === 'manual') return `auto-launch requested on ${target}`;
	if (source !== 'due' || !scheduledPick) return undefined;
	const pick = [scheduledPick.rung.model, scheduledPick.rung.effort].filter(Boolean).join(':');
	return `due scheduler requested launch on ${target} (${pick})`;
}

// Only a manual launch writes the model through here, from its --model.
function launchModelChoice({ model }: NonNullable<TrackerDispatchWrites['item']>) {
	return model === undefined ? {} : { explicit_model: model };
}

export function dispatchJournalFields(item: NonNullable<TrackerDispatchWrites['item']>) {
	const fields = replacedAsk(item.question);
	for (const key of [
		'computer',
		'project',
		'repo',
		'model',
		'sensitive',
		'cloud_eligible',
		'status'
	] as const) {
		if (item[key] !== undefined) fields[key] = item[key];
	}
	Object.assign(fields, launchModelChoice(item));
	if (item.launch !== undefined) Object.assign(fields, launchJournalFields(item.launch));
	const requested = item.launch && launchRequestNote(item.launch);
	if (requested) fields['note+'] = requested;
	if (item.appendNote) fields['note+'] = item.appendNote;
	if (item.blockedReason !== undefined) fields.blocked_reason = item.blockedReason;
	if (item.awaitingAnswer !== undefined) fields.needs_daniel = item.awaitingAnswer;
	if (item.answeredCurrentBlock === false) fields.resolved = false;
	return fields;
}
