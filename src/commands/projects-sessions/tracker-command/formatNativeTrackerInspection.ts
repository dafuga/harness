// @harness-uid u_r7qgepnoax
import type { TrackerAdapterPollResult } from '../../../services/projects-sessions/TrackerAdapterPollService.types';
import type { TrackerPlacement } from '../../../utils/projects-sessions/trackerMachine.types';
import {
	formatNativeTrackerMachines,
	formatNativeTrackerPlacement
} from './formatNativeTrackerMachines';
import type { NativeTrackerMachines } from './formatNativeTrackerMachines.types';
import { formatListedRun, formatNativeTrackerItem } from './formatNativeTrackerItem';
import { formatNativeTrackerAlert } from './formatNativeTrackerAlert';
import { formatNativeTrackerNotes } from './formatNativeTrackerNotes';
import { formatNativeTrackerDraft } from './nativeTrackerDraftRequest';
import type {
	NativeTrackerAdapter,
	NativeTrackerAdapterReply,
	NativeTrackerAlertReceipt,
	NativeTrackerBackupList,
	NativeTrackerDraftResponse,
	NativeTrackerInspection,
	NativeTrackerItem,
	NativeTrackerItemDetail
} from './nativeTrackerCli.types';

/** Commands whose reply prints as JSON even without --json. */
export const nativeJsonCommands = new Set([
	'status',
	'autolaunch',
	'watchdog',
	'needs-attention',
	'review'
]);

export function formatNativeTrackerInspection(
	command: string,
	data: NativeTrackerInspection,
	first?: string
) {
	switch (command) {
		case 'draft':
			return formatNativeTrackerDraft(first, data as unknown as NativeTrackerDraftResponse);
		case 'machines':
			return formatNativeTrackerMachines(data as unknown as NativeTrackerMachines);
		case 'place':
			return formatNativeTrackerPlacement(data as unknown as TrackerPlacement);
		case 'alert':
			return formatNativeTrackerAlert(data as unknown as NativeTrackerAlertReceipt);
		case 'show':
			return formatItemDetail(data as NativeTrackerItemDetail);
		case 'adapter':
			return (
				(data as NativeTrackerAdapter[]).map(formatAdapter).join('\n') || 'No adapters configured.'
			);
		case 'backup':
			return formatBackupList(data as NativeTrackerBackupList);
		default:
			return undefined;
	}
}

function formatItemDetail(item: NativeTrackerItemDetail): string {
	const lines = [formatNativeTrackerItem(item), `  id: ${item.id}`];
	lines.push(...itemNotes(item));
	const unread = new Set(item.unread_info?.map(({ id }) => id));
	for (const info of item.info_history ?? []) {
		const status = unread.has(info.id) ? 'For you' : 'Read';
		lines.push(`  ${status} · ${info.by} at ${info.at}: ${info.text}`);
	}
	if (item.callback) lines.push(`  callback: ${item.callback.target} on ${item.callback.node}`);
	lines.push(...recurringDetails(item), ...launchDetails(item));
	const runs = item.runs ?? [];
	if (runs.length > 5)
		lines.push(`  runs: latest 5 of ${runs.length}; tracker runs --item ${item.id}`);
	for (const run of runs.slice(-5)) lines.push(`  run ${formatListedRun(run)}`);
	lines.push(`  created ${item.created_at} on ${item.created_by}; updated ${item.updated_at}`);
	return lines.join('\n');
}

function itemNotes(item: NativeTrackerItemDetail): string[] {
	const lines: string[] = [];
	for (const promotion of item.planning?.promotions ?? [])
		lines.push(`  promoted to ${promotion.stage} by ${promotion.by} at ${promotion.at}`);
	if (item.parent) lines.push(`  parent: ${item.parent}`);
	if (item.question) lines.push(`  question: ${item.question}`);
	lines.push(...optionLines(item));
	lines.push(...answerLines(item));
	if (item.notes) lines.push(`  notes: ${item.notes}`);
	lines.push(...formatNativeTrackerNotes(item));
	return lines;
}

/** A Chief of Staff answer stays private, so show only how its session reads it. */
function answerLines(item: NativeTrackerItemDetail): string[] {
	const lines = item.answer
		? [`  answer: ${item.answer} (by ${item.answered_by} at ${item.answered_at})`]
		: [];
	if (item.chief_answered)
		lines.push(
			`  Chief of Staff answered; read it with: tracker review ${String(item.id).slice(0, 6)}`
		);
	return lines;
}

function optionLines(item: NativeTrackerItemDetail): string[] {
	const lines = (item.options ?? []).map((option, index) => {
		const mark = option.recommended ? ' (recommended)' : '';
		return `  option ${index + 1}${mark}: ${option.label}${option.effect ? ` - ${option.effect}` : ''}`;
	});
	if (item.confirm) lines.push(`  confirm step required: ${item.confirm}`);
	return lines;
}

function recurringDetails(item: NativeTrackerItemDetail): string[] {
	if (!item.every) return [];
	const lines = [
		`  recurring: every '${item.every}' (${item.every_tz}); next ${item.due ?? '(computed by the hub)'}`
	];
	if (item.occurrence) lines.push(`  last occurrence: ${item.occurrence}`);
	const result = item.last_result;
	if (result)
		lines.push(
			`  last result: ${result.status} for ${result.occurrence}${result.note ? ` - ${result.note}` : ''}`
		);
	if (item.missed) lines.push(`  last missed: ${item.missed}`);
	return lines;
}

function launchMode(item: NativeTrackerItemDetail, schedule?: string | null): string {
	if (item.auto) return 'on';
	const ready =
		item.status === 'open' && item.kind === 'task' && item.due && !item.schedule_off && schedule;
	return ready ? 'pending (due scheduler)' : 'off';
}

function launchDetails(item: NativeTrackerItemDetail): string[] {
	const schedule = item.schedule_preview ?? item.schedule_status;
	const mode = launchMode(item, schedule);
	const fields = launchSettings(item);
	const lines: string[] = [];
	if (mode !== 'off' || fields.length) lines.push('  auto-launch: ' + [mode, ...fields].join('; '));
	if (schedule) lines.push(`  due scheduler: ${schedule}`);
	if (item.launch_status?.computer)
		lines.push(`  launch on ${item.launch_status.computer}: ${item.launch_status.reason}`);
	return lines;
}

function launchSettings(item: NativeTrackerItemDetail): string[] {
	const { project, repo, model } = item;
	const computer = item.auto && item.launch_target ? item.launch_target : item.computer;
	const fields = Object.entries({ project, repo, computer, model })
		.filter(([, value]) => Boolean(value))
		.map(([key, value]) => `${key} ${value}`);
	if (item.sensitive) fields.push('sensitive');
	return fields;
}

function formatAdapter(source: NativeTrackerAdapter): string {
	const runner = source.runner ? ` on ${source.runner}` : '';
	const error = source.last_error ? ` [${source.last_error}]` : '';
	const route = source.effect ? formatMessageRoute(source.effect) : source.agent;
	return `${source.id} → ${route} (${source.paused ? 'paused' : 'enabled'})${runner}${error}`;
}

function formatMessageRoute(effect: { kind: string; item_id?: string; agent?: string }): string {
	return effect.kind === 'notify'
		? `Chief of Staff on ${effect.item_id?.slice(0, 6)}`
		: (effect.agent ?? 'task');
}

function formatBackupList({ status, files }: NativeTrackerBackupList): string {
	const rows = files.map(
		({ kind, name, size, mtime }) =>
			`  ${kind.padEnd(13)} ${name.padEnd(36)} ${String(size).padStart(9)}  ${mtime}`
	);
	const head = status.enabled
		? `backups: ${status.schedule}\n  last ok ${status.last_ok ?? 'never'}${status.stale ? ' (STALE)' : ''}` +
			(status.last_error ? `\n  last error ${status.last_error}` : '')
		: status.note;
	return [head, ...(rows.length ? rows : ['  (no backups yet)'])].join('\n');
}

export function formatNativeTrackerAdapterReply(reply: NativeTrackerAdapterReply): string {
	if ('actions' in reply) return formatNativeTrackerAdapterRun(reply);
	if (reply.removed) return `Removed ${reply.id}`;
	if (reply.enabled_at !== undefined)
		return `Enabled ${reply.id} at ${new Date(reply.enabled_at).toISOString()}`;
	return `${reply.id} is ${reply.paused ? 'paused' : 'enabled'}`;
}

function formatNativeTrackerAdapterRun(
	result: Extract<TrackerAdapterPollResult, { status: 'polled' }>
): string {
	const lines = result.actions.map(({ action, title, url, item_id, auto_launch }) => {
		const verb =
			action === 'covered'
				? 'already covered'
				: [result.dry_run ? 'would' : '', action].filter(Boolean).join(' ');
		const link = item_id && action !== 'create' ? ` → ${item_id.slice(0, 6)}` : '';
		const due = auto_launch ? ' [due for auto-launch]' : '';
		const reference = url ? ` (${url})` : '';
		return `${verb} ${title}${reference}${link}${due}`;
	});
	if (result.deferred) lines.push('Message rule deferred during quiet hours.');
	return lines.join('\n') || 'No items to create or link.';
}

export function renderNativeTrackerLaunch(
	data: Parameters<typeof renderLaunch>[0] & { launch_state?: string; error?: string },
	{ ok, json }: { ok: boolean; json: boolean },
	legacyRefusal: () => Promise<number>
) {
	if (ok) return renderLaunch(data, json);
	if (!data?.launch_state) return legacyRefusal();
	if (json) console.log(JSON.stringify(data, null, 2));
	else if (data.launch_state === 'refused') console.error(`Launch refused: ${data.error}`);
	else console.error(data.error);
	return 1;
}

function renderLaunch(
	data: NativeTrackerItem & {
		run?: { id: number; state: string; node: string };
		launch_started_at?: string;
	},
	json: boolean
) {
	const run = data?.run;
	if (!Number.isSafeInteger(run?.id) || !run?.state || !run.node) {
		console.error(
			'tracker: native launcher returned no run confirmation. Inspect the pending request with tracker show.'
		);
		return 1;
	}
	if (json) console.log(JSON.stringify(data, null, 2));
	else {
		const started = data.launch_started_at ? ` (started ${data.launch_started_at})` : '';
		console.log(
			`run #${run.id} ${run.state} on ${run.node}${started}: ${formatNativeTrackerItem(data)}`
		);
	}
	return 0;
}
