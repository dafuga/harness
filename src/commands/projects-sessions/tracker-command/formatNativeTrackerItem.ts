// @harness-uid u_r7qgepnoax
import type { NativeTrackerItem } from './nativeTrackerCli.types';
import { trackerFlagKind } from '../../../utils/projects-sessions/trackerStructuredAsk';

export { formatListedRun, formatNativeTrackerRunRead } from './formatNativeTrackerRuns';

export function formatNativeTrackerItem(item: NativeTrackerItem): string {
	const flags = [
		itemStatus(item),
		item.review_status ?? flagLabel(item),
		item.resolved && 'resolved',
		item.chased_count && `CHASED ×${item.chased_count}`
	].filter(Boolean);
	return `[${item.id.slice(0, 6)}] ${item.title}  (${flags.join(', ')}; ${trackerItemMetadata(item).join(' | ')})`;
}

const flagLabels: Partial<Record<string, string>> = {
	ask: 'NEEDS DANIEL',
	ping: 'PING for Chief of Staff',
	'needs-options': 'NEEDS OPTIONS (Chief of Staff; not shown to Daniel)'
};

function flagLabel(item: NativeTrackerItem) {
	return flagLabels[trackerFlagKind(item) ?? ''];
}

function trackerItemMetadata(item: NativeTrackerItem) {
	return [
		item.kind,
		taskTypeLabel(item),
		item.stage,
		item.priority && `priority ${item.priority}`,
		item.every && `every '${item.every}' ${item.every_tz}`,
		item.due && `${item.every ? 'next' : 'due'} ${item.due}`,
		item.remind_at && `reminder ${item.remind_at}`,
		item.owner && `owner ${item.owner}`,
		item.agent && `agent ${item.agent}`,
		item.auto && 'auto-launch',
		item.context_limit && `context limit ${item.context_limit.toLocaleString('en-US')} tokens`,
		...trackerFollowThroughMetadata(item)
	].filter(Boolean);
}

function taskTypeLabel({ task_type, task_type_inferred }: NativeTrackerItem) {
	return task_type && `type ${task_type}${task_type_inferred ? ' (inferred)' : ''}`;
}

function trackerFollowThroughMetadata(item: NativeTrackerItem) {
	return [
		item.schedule_hold?.until
			? `auto-launch paused until ${item.schedule_hold.until}`
			: item.schedule_hold?.reason,
		item.workstream &&
			`workstream review: ${item.workstream.review_at}; dependencies: ${item.workstream.dependencies.map(({ id }) => id).join(', ')}`,
		item.next_step && `next step: ${item.next_step}`,
		item.parked_until && `parked until ${item.parked_until}`,
		item.chased_at && `chased ${item.chased_at}`,
		item.chased_by && `by ${item.chased_by}`,
		item.chased_reason
	];
}

function blockedWait(item: NativeTrackerItem): string {
	const wait = [
		item.blocked_on && `${item.blocked_approval ? 'for approval of' : 'on'} ${item.blocked_on}`,
		item.blocked_owner && `owner ${item.blocked_owner}`,
		item.blocked_recheck_at && `recheck ${item.blocked_recheck_at}`
	].filter(Boolean);
	return wait.length ? ` (${wait.join(', ')})` : '';
}

function itemStatus(item: NativeTrackerItem): string {
	switch (item.status) {
		case 'in_progress':
			return 'IN PROGRESS';
		case 'done':
			return 'DONE';
		case 'blocked':
			return `BLOCKED: ${item.blocked_reason}${blockedWait(item)}`;
		case 'ignored':
			return `IGNORED: ${item.ignored_reason}${item.ignored_until ? ` (until ${item.ignored_until})` : ''}`;
		default:
			return 'open';
	}
}

const commandPrefixes = new Map([
	['add', 'added '],
	['plan', 'added '],
	['goal', 'added '],
	['note', 'noted: '],
	['ignore', 'ignored: '],
	['unignore', 'unignored: '],
	['flag', 'flagged: '],
	['chase', 'chased: '],
	['answer', 'resolved: '],
	['resolve', 'resolved: '],
	['update', 'updated '],
	['unlaunch', 'auto-launch off: '],
	['reject', 'rejected: ']
]);

export function nativeItemSuffix(command: string, item: NativeTrackerItem) {
	if (command !== 'reject') return '';
	return item.rejected_run
		? `\n  run ${item.rejected_run.id} (${item.rejected_run.rung}) now counts as a failure`
		: '\n  (no auto-run to charge it to)';
}

export function nativeItemPrefix(
	command: string,
	first: string | undefined,
	item: NativeTrackerItem
) {
	if (command === 'launch')
		return first === 'on' || first === 'off' ? `due launch ${first}: ` : 'launch: ';
	if (command === 'done' && item.last_result && item.every)
		return `occurrence ${item.last_result.occurrence} ${item.last_result.status}: `;
	return commandPrefixes.get(command) ?? `${command}: `;
}
