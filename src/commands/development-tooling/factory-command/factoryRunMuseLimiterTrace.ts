import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { MuseTraceStatusEvent } from './factoryRunMuseLimiter.types';

const TRACE_TS_RE = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z/;
const TRACE_STATUS_RE = /\bhttp_status[=:]\s*(\d{3})\b/;
const TRACE_REASON_RE = /\breason[=:]\s*"?([a-zA-Z0-9_.-]+)"?/;

/** Classify parsed provider_request.lifecycle status events since a call began. */
export function classifyMuseTraceEvents(
	events: readonly MuseTraceStatusEvent[],
	sinceMs: number
): { has429: boolean; has5xx: boolean } {
	let has429 = false;
	let has5xx = false;
	const cutoff = sinceMs - 1000;
	for (const ev of events) {
		if (ev.tsMs < cutoff) continue;
		if (ev.status === 429 || ev.reason === 'rate_limited') has429 = true;
		else if (ev.status >= 500 && ev.status < 600) has5xx = true;
	}
	return { has429, has5xx };
}

function parseTraceLogFile(fullPath: string, mtimeMs: number, cutoff: number): MuseTraceStatusEvent[] {
	let content: string;
	try {
		content = readFileSync(fullPath, 'utf8');
	} catch {
		return [];
	}
	const events: MuseTraceStatusEvent[] = [];
	for (const line of content.split('\n')) {
		if (!line.includes('provider_request.lifecycle')) continue;
		const statusMatch = TRACE_STATUS_RE.exec(line);
		if (!statusMatch) continue;
		const tsMatch = TRACE_TS_RE.exec(line);
		const tsMs = tsMatch ? Date.parse(tsMatch[0]) : mtimeMs;
		if (!Number.isFinite(tsMs) || tsMs < cutoff) continue;
		const reasonMatch = TRACE_REASON_RE.exec(line);
		events.push({
			tsMs,
			status: Number(statusMatch[1]),
			...(reasonMatch?.[1] ? { reason: reasonMatch[1] } : {})
		});
	}
	return events;
}

/** Read ONLY http_status, reason, and timestamp from Muse bootstrap cli-*.log files written since sinceMs. */
export function readMuseTraceStatusSince(
	sinceMs: number,
	traceDir?: string
): { has429: boolean; has5xx: boolean } {
	const dir =
		traceDir?.trim() ||
		process.env.HARNESS_MUSE_TRACE_DIR?.trim() ||
		join(homedir(), '.local', 'share', 'muse', 'local-tracing', 'bootstrap');
	if (!existsSync(dir)) return { has429: false, has5xx: false };
	const cutoff = sinceMs - 1000;
	const events: MuseTraceStatusEvent[] = [];
	try {
		for (const name of readdirSync(dir)) {
			if (!/^cli-.*\.log$/.test(name)) continue;
			const full = join(dir, name);
			let mtimeMs = 0;
			try {
				mtimeMs = statSync(full).mtimeMs;
			} catch {
				continue;
			}
			if (mtimeMs < cutoff) continue;
			events.push(...parseTraceLogFile(full, mtimeMs, cutoff));
		}
	} catch {
		return { has429: false, has5xx: false };
	}
	return classifyMuseTraceEvents(events, sinceMs);
}

export function isPidAlive(pid: number): boolean {
	if (!Number.isSafeInteger(pid) || pid <= 0) return false;
	try {
		process.kill(pid, 0);
		return true;
	} catch (error) {
		const code = (error as { code?: unknown } | null)?.code;
		return code === 'EPERM';
	}
}
