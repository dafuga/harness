// @harness-uid u_r7qgepnoax
import { formatNativeTrackerAgent } from './nativeTrackerAgentRequest';
import { formatNativeTrackerHistory } from './formatNativeTrackerHistory';
import { formatNativeTrackerJob } from './formatNativeTrackerJob';
import { formatNativeTrackerRules } from './nativeTrackerRule';
import type { TrackerSessionRule } from '../../../repositories/projects-sessions/TrackerSessionRuleRepository.types';
import type { NativeTrackerJobResponse } from './formatNativeTrackerJob.types';
import {
	formatNativeTrackerItem,
	formatNativeTrackerRunRead,
	nativeItemPrefix,
	nativeItemSuffix
} from './formatNativeTrackerItem';
import {
	formatNativeTrackerAdapterReply,
	formatNativeTrackerInspection,
	nativeJsonCommands
} from './formatNativeTrackerInspection';
import type {
	NativeTrackerAgentResponse,
	NativeTrackerAdapterReply,
	NativeTrackerInspection,
	NativeTrackerItem,
	NativeTrackerRunRead
} from './nativeTrackerCli.types';
import type { TrackerResponseBody } from '../../../services/projects-sessions/tracker-local-api-service/trackerLocalResponse.types';
import type { TrackerOccurrenceRow } from '../../../repositories/projects-sessions/TrackerRecurringRepository.types';

export function renderNativeTracker(
	command: string,
	data: TrackerResponseBody,
	words: string[],
	quiet: boolean
): void {
	if (nativeJsonCommands.has(command)) {
		console.log(JSON.stringify(data, null, 2));
		return;
	}
	switch (command) {
		case 'job':
			console.log(formatNativeTrackerJob(words[0], data as NativeTrackerJobResponse));
			return;
		case 'ensure': {
			const { pid, node } = data as { pid: number; node: string };
			if (!quiet) console.log(`tracker running (pid ${pid}, node ${node})`);
			return;
		}
		case 'sync':
			console.log('sync triggered');
			return;
		case 'digest':
			console.log(String(data).trimEnd());
			return;
		case 'list':
			console.log(
				(data as NativeTrackerItem[]).map(formatNativeTrackerItem).join('\n') || '(none)'
			);
			return;
		case 'history':
			console.log(formatNativeTrackerHistory(data as TrackerOccurrenceRow[]));
			return;
		default:
			renderNativeTrackerItemOrReport(command, data, words, quiet);
	}
}

function renderNativeTrackerItemOrReport(
	command: string,
	data: unknown,
	words: string[],
	quiet: boolean
): void {
	if (command === 'agent') {
		if (!quiet) console.log(formatNativeTrackerAgent(words, data as NativeTrackerAgentResponse));
		return;
	}
	if (command === 'rule') {
		console.log(formatNativeTrackerRules(data as TrackerSessionRule | TrackerSessionRule[]));
		return;
	}
	const [first] = words;
	if (command === 'reply') {
		console.log(`reply sent to Daniel in the Hub (${(data as { id?: string }).id ?? 'message'})`);
		return;
	}
	if (command === 'adapter' && first !== 'list') {
		console.log(formatNativeTrackerAdapterReply(data as NativeTrackerAdapterReply));
		return;
	}
	const rendered =
		formatNativeTrackerInspection(command, data as NativeTrackerInspection, first) ??
		formatNativeTrackerRunRead(command, data as NativeTrackerRunRead);
	const item = data as NativeTrackerItem;
	console.log(
		rendered ??
			nativeItemPrefix(command, first, item) +
				formatNativeTrackerItem(item) +
				nativeItemSuffix(command, item)
	);
}
