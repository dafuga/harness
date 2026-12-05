// @harness-uid u_r7qgepnoax
import type { TrackerOutgoingDraft } from '../../../repositories/projects-sessions/TrackerOutgoingDraftRepository.types';
import {
	outgoingDraftBodyLimit,
	outgoingDraftPath
} from '../../../services/projects-sessions/tracker-outgoing-draft-service/outgoingDraftAgentApi';
import { parseOutgoingDraft } from '../../../services/projects-sessions/tracker-outgoing-draft-service/outgoingDraftInput';
import type {
	NativeTrackerDraftResponse,
	NativeTrackerDraftSummary,
	NativeTrackerRequest
} from './nativeTrackerCli.types';
import { readTrackerJsonFile } from './readTrackerJsonFile';

const usage =
	'usage: tracker draft create <json-file> | draft list | draft show <id> | draft discard <id>';

export function nativeTrackerDraftRequest([action, arg, ...rest]: string[]): NativeTrackerRequest {
	if (rest.length) throw new TypeError(usage);
	if (action === 'list' && !arg) return { method: 'GET', path: outgoingDraftPath };
	if (!arg) throw new TypeError(usage);
	if (action === 'create') {
		const draft = parseOutgoingDraft(readTrackerJsonFile(arg, outgoingDraftBodyLimit, 'draft'));
		return { method: 'POST', path: outgoingDraftPath, body: draft };
	}
	if (action === 'show')
		return { method: 'GET', path: `${outgoingDraftPath}/${encodeURIComponent(arg)}` };
	if (action === 'discard')
		return { method: 'POST', path: `${outgoingDraftPath}/${encodeURIComponent(arg)}/discard` };
	throw new TypeError(usage);
}

export function formatNativeTrackerDraft(
	action: string | undefined,
	data: NativeTrackerDraftResponse
): string {
	if (action === 'show') return formatDraftDetail(data as TrackerOutgoingDraft);
	if (action === 'discard') {
		const { id, itemId, channel, status, revision } = data as NativeTrackerDraftSummary;
		return `${status} draft ${id} (${channel}, item ${itemId}, revision ${revision})`;
	}
	return JSON.stringify(data, null, 2);
}

function formatDraftDetail(draft: TrackerOutgoingDraft): string {
	const { channel, account, to, cc, subject, thread, body } = draft.message;
	const lines = [
		`id: ${draft.id}`,
		`item: ${draft.itemId}`,
		`status: ${draft.status} (delivery: ${draft.delivery}, revision ${draft.revision})`,
		`channel: ${channel} (${account})`,
		`target: ${to.join(', ')}`
	];
	if (cc.length) lines.push(`cc: ${cc.join(', ')}`);
	if (subject) lines.push(`subject: ${subject}`);
	if (thread) lines.push(`thread: ${thread.label} (${thread.id})`);
	lines.push(`body:\n${body}`);
	return lines.join('\n');
}
