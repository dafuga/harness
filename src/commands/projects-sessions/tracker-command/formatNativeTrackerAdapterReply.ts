// @harness-uid u_r7qgepnoax
import type { PolledAdapter } from './formatNativeTrackerAdapterReply.types';
import type { NativeTrackerAdapterReply } from './nativeTrackerCli.types';

export function formatNativeTrackerAdapterReply(reply: NativeTrackerAdapterReply): string {
	if ('actions' in reply) return formatNativeTrackerAdapterRun(reply);
	if (reply.removed) return `Removed ${reply.id}`;
	if (reply.enabled_at !== undefined)
		return `Enabled ${reply.id} at ${new Date(reply.enabled_at).toISOString()}`;
	return `${reply.id} is ${reply.paused ? 'paused' : 'enabled'}`;
}

function formatNativeTrackerAdapterRun(result: PolledAdapter): string {
	const lines = result.actions.map((entry) => formatAdapterAction(entry, result.dry_run));
	return lines.join('\n') || 'No items to create or link.';
}

function formatAdapterAction(entry: PolledAdapter['actions'][number], dryRun: boolean): string {
	const { action, title, url, item_id } = entry;
	const planned = action === 'held' ? 'hold' : action;
	const verb =
		action === 'covered' ? 'already covered' : [dryRun ? 'would' : '', planned].join(' ').trim();
	const link = item_id && action !== 'create' ? ` → ${item_id.slice(0, 6)}` : '';
	return `${verb} ${title} (${url})${link}${adapterRoute(entry)}`;
}

function adapterRoute({ action, chief, reason, auto_launch }: PolledAdapter['actions'][number]) {
	if (action === 'held') return ` [held: ${reason}]`;
	if (chief) return ` [to Chief of Staff: ${reason}]`;
	return auto_launch ? ' [due for auto-launch]' : '';
}
