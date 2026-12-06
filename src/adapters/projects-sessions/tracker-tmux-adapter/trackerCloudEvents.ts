// @harness-uid u_fyf7e7kyi5
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { TrackerHostSession } from '../../../services/projects-sessions/tracker-native-runtime-service/trackerHostLaunch.types';
import {
	formatTrackerCloudSummary,
	parseTrackerCloudReport
} from '../../../utils/projects-sessions/trackerCloudReport';
import { trackerStartupCause } from './trackerStartupCause';
import type { TrackerCloudReceipt } from './trackerManagedHostLauncher.types';

export interface ParsedCloudEvents {
	cloudSessionId?: string;
	cloudUrl?: string;
	resultText?: string;
	isError?: boolean;
	subtype?: string;
	usage?: TrackerHostSession['usage'];
	lastAssistantText?: string;
	activityAt?: number;
}

const sessionIdPattern = /\b((?:session|cse)_[A-Za-z0-9_-]{6,128})\b/;
const cloudUrlPattern = /https:\/\/claude\.ai\/code\/((?:session|cse)_[A-Za-z0-9_-]{6,128})/;

export function parseCloudEvents(lines: string): ParsedCloudEvents {
	const state: ParsedCloudEvents = {};
	for (const line of lines.split('\n')) {
		const trimmed = line.trim();
		if (!trimmed.startsWith('{')) continue;
		const parsed = safeJson(trimmed);
		if (parsed) applyCloudEvent(state, parsed);
	}
	return state;
}

function safeJson(line: string): Record<string, unknown> | undefined {
	try {
		const value = JSON.parse(line) as unknown;
		return value && typeof value === 'object' && !Array.isArray(value)
			? (value as Record<string, unknown>)
			: undefined;
	} catch {
		return undefined;
	}
}

function applyCloudEvent(state: ParsedCloudEvents, event: Record<string, unknown>) {
	updateCloudIdentity(state, event);
	if (event.type === 'assistant') extractAssistantText(state, event);
	if (event.type === 'result') extractResultEvent(state, event);
}

function updateCloudIdentity(state: ParsedCloudEvents, event: Record<string, unknown>) {
	const cloud = event.cloud_session as Record<string, unknown> | undefined;
	const rawId = typeof cloud?.id === 'string' ? cloud.id : event.session_id;
	if (typeof rawId === 'string' && sessionIdPattern.test(rawId)) state.cloudSessionId = rawId;
	if (typeof cloud?.view_url === 'string') state.cloudUrl = cloud.view_url;
	if (!state.cloudUrl && state.cloudSessionId)
		state.cloudUrl = `https://claude.ai/code/${state.cloudSessionId}`;
}

function extractAssistantText(state: ParsedCloudEvents, event: Record<string, unknown>) {
	const msg = event.message as { content?: Array<{ type?: string; text?: string }> } | undefined;
	const text = msg?.content
		?.filter((part) => part.type === 'text' && typeof part.text === 'string')
		.map((part) => part.text ?? '')
		.join('\n')
		.trim();
	if (text) state.lastAssistantText = text;
}

function extractResultEvent(state: ParsedCloudEvents, event: Record<string, unknown>) {
	state.subtype = typeof event.subtype === 'string' ? event.subtype : undefined;
	state.isError = event.is_error === true;
	state.resultText = typeof event.result === 'string' ? event.result : state.lastAssistantText;
	const usage = parseUsageRecord(event.usage, event.total_cost_usd);
	if (usage) state.usage = usage;
}

function parseUsageRecord(
	rawInput: unknown,
	rawCost: unknown
): TrackerHostSession['usage'] | undefined {
	const raw = rawInput as Record<string, unknown> | undefined;
	const cost = typeof rawCost === 'number' ? rawCost : undefined;
	if (!raw && cost === undefined) return undefined;
	const num = (key: string) => (typeof raw?.[key] === 'number' ? raw[key] : undefined);
	return {
		...(num('input_tokens') !== undefined && { input_tokens: num('input_tokens') }),
		...(num('output_tokens') !== undefined && { output_tokens: num('output_tokens') }),
		...(num('cache_read_input_tokens') !== undefined && {
			cache_read_tokens: num('cache_read_input_tokens')
		}),
		...(num('cache_creation_input_tokens') !== undefined && {
			cache_write_tokens: num('cache_creation_input_tokens')
		}),
		...(cost !== undefined && { cost_usd: cost })
	};
}

export function readCloudEvents(attemptDir: string): ParsedCloudEvents {
	const { chunks, activityAt } = readEventLogs(attemptDir);
	const parsed = parseCloudEvents(chunks.join('\n'));
	const meta = readCloudSessionMeta(attemptDir);
	const stderrMatch = cloudUrlPattern.exec(readStderrLog(attemptDir));
	const cloudSessionId = parsed.cloudSessionId ?? meta?.cloudSessionId ?? stderrMatch?.[1];
	const cloudUrl =
		parsed.cloudUrl ??
		meta?.cloudUrl ??
		(cloudSessionId ? `https://claude.ai/code/${cloudSessionId}` : undefined);
	return { ...parsed, cloudSessionId, cloudUrl, activityAt };
}

function readEventLogs(attemptDir: string) {
	const chunks: string[] = [];
	let activityAt: number | undefined;
	for (const name of ['cloud-events.jsonl', 'cloud-poll.jsonl']) {
		const file = join(attemptDir, name);
		if (!existsSync(file)) continue;
		chunks.push(readFileSync(file, 'utf8'));
		activityAt = Math.max(activityAt ?? 0, Math.floor(statSync(file).mtimeMs));
	}
	return { chunks, activityAt };
}

function readStderrLog(attemptDir: string): string {
	return ['cloud-launch.log', 'cloud-stderr.log']
		.map((name) => join(attemptDir, name))
		.filter((file) => existsSync(file))
		.map((file) => readFileSync(file, 'utf8'))
		.join('\n');
}

function readCloudSessionMeta(
	attemptDir: string
): { cloudSessionId?: string; cloudUrl?: string } | undefined {
	const metaPath = join(attemptDir, 'cloud-session.json');
	if (!existsSync(metaPath)) return undefined;
	return safeJson(readFileSync(metaPath, 'utf8'));
}

export function buildCloudSession(
	attemptDir: string,
	receipt: TrackerCloudReceipt,
	{ live, exitCode, now }: { live: boolean; exitCode?: number; now: number }
): TrackerHostSession {
	const events = readCloudEvents(attemptDir);
	const diagnostic = readDiagnostic(attemptDir, exitCode);
	const finished = resolveCloudOutcome(events, { exitCode, live, diagnostic });
	const state = cloudSessionState(Boolean(finished), live, exitCode, Boolean(events.cloudSessionId));
	return {
		itemId: receipt.itemId,
		key: receipt.key,
		id: receipt.token,
		state,
		startedAt: receipt.issuedAt,
		...(events.activityAt && { activityAt: Math.min(events.activityAt, now) }),
		...(state === 'exited' && exitCode !== undefined && { exitCode }),
		...(diagnostic && { diagnostic }),
		...(events.cloudSessionId && { cloudSessionId: events.cloudSessionId }),
		...(events.cloudUrl && { cloudUrl: events.cloudUrl }),
		...finished,
		...(events.usage && { usage: events.usage })
	};
}

function cloudSessionState(
	finished: boolean,
	live: boolean,
	exitCode: number | undefined,
	hasCloudSession: boolean
): TrackerHostSession['state'] {
	if (finished) return 'exited';
	if (exitCode === 0 && hasCloudSession) return 'live';
	if (exitCode !== undefined) return 'exited';
	return live ? 'live' : 'lost';
}

function readDiagnostic(attemptDir: string, exitCode?: number): string | undefined {
	const file = join(attemptDir, 'startup-error');
	if (!exitCode || !existsSync(file)) return undefined;
	const cause = trackerStartupCause(readFileSync(file, 'utf8'));
	return cause?.length ? cause : undefined;
}

function resolveCloudOutcome(
	events: ParsedCloudEvents,
	{ exitCode, live, diagnostic }: { exitCode?: number; live: boolean; diagnostic?: string }
) {
	if (events.resultText === undefined && events.isError === undefined)
		return unconfirmedExitOutcome({ exitCode, live, diagnostic });
	const report = parseTrackerCloudReport(events.resultText);
	const summary = formatTrackerCloudSummary(report, events.resultText);
	const cloudOutcome = resolveOutcomeStatus(events.isError, report?.status);
	return {
		cloudOutcome,
		...(summary && { cloudSummary: summary }),
		...cloudReasonFields(cloudOutcome, report, summary)
	};
}

function cloudReasonFields(
	cloudOutcome: 'done' | 'blocked' | 'failed',
	report: ReturnType<typeof parseTrackerCloudReport>,
	summary?: string
) {
	const reason = report?.reason ?? (cloudOutcome === 'failed' ? summary : undefined);
	const alert = report?.alert ?? (report?.status === 'alert' ? summary : undefined);
	return {
		...(reason && { cloudReason: reason.slice(0, 600) }),
		...(alert && { cloudAlert: alert.slice(0, 1000) })
	};
}

function unconfirmedExitOutcome({
	exitCode,
	live,
	diagnostic
}: {
	exitCode?: number;
	live: boolean;
	diagnostic?: string;
}) {
	if (live || !exitCode) return undefined;
	return {
		cloudOutcome: 'failed' as const,
		cloudReason: diagnostic ?? `cloud runner exited with code ${exitCode}`
	};
}

function resolveOutcomeStatus(
	isError: boolean | undefined,
	status: string | undefined
): 'done' | 'blocked' | 'failed' {
	if (isError || status === 'failed') return 'failed';
	return status === 'blocked' ? 'blocked' : 'done';
}
