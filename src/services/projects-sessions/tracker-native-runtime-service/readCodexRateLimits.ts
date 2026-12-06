// @harness-uid u_bl6xl2h4a3
import { closeSync, constants, fstatSync, openSync, readFileSync } from 'node:fs';
import { open, readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { trackerQuotaRemaining } from './trackerQuotaReading';
import type {
	CodexRateLimitReading,
	ReadCodexRateLimitsOptions
} from './trackerCodexRateLimits.types';

export const codexRateLimitFreshnessMs = 15 * 60_000;
const tailBytes = 256 * 1024;
const rolloutPattern = /^rollout-.+\.jsonl$/i;

export const cachedCodexRateLimitSchema = z.object({
	at: z.int().nonnegative(),
	usedPercent: z.number().min(0).max(100),
	creditsBalance: z.string().nullable().optional(),
	resetsAt: z.string().nullable().optional()
});

/** Read the locally cached Codex rate-limit snapshot (from Desktop app RPC) or fallback percent. */
export function readCodexRateLimitCache(
	now: number,
	directory: string = join(homedir(), '.cache', 'harness', 'tracker-quota')
): CodexRateLimitReading | null {
	const detailed = readDetailedCache(join(directory, 'codex-rate-limits.json'), now);
	if (detailed) return detailed;
	const left = trackerQuotaRemaining('codex', now, directory);
	if (left === null) return null;
	return { at: now, usedPercent: 100 - left, creditsBalance: null, resetsAt: null, source: 'api' };
}

function readDetailedCache(path: string, now: number): CodexRateLimitReading | null {
	try {
		const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
		try {
			const stat = fstatSync(fd);
			if (!stat.isFile() || stat.uid !== process.getuid?.() || stat.mode & 0o077 || stat.size > 512)
				return null;
			const parsed = cachedCodexRateLimitSchema.parse(JSON.parse(readFileSync(fd, 'utf8')));
			const age = now - parsed.at;
			if (age < 0 || age >= codexRateLimitFreshnessMs) return null;
			return {
				at: parsed.at,
				usedPercent: parsed.usedPercent,
				creditsBalance: validBalance(parsed.creditsBalance),
				resetsAt: parsed.resetsAt ?? null,
				source: 'api'
			};
		} finally {
			closeSync(fd);
		}
	} catch {
		return null;
	}
}

/** Scan recent Codex rollout JSONL logs for the freshest rate_limits event. */
export async function readCodexLogRateLimits(
	roots: readonly string[],
	now: number,
	signal?: AbortSignal
): Promise<CodexRateLimitReading | null> {
	let best: CodexRateLimitReading | null = null;
	for (const directory of recentDateDirs(roots, now)) {
		const names = await readdir(directory).catch(() => [] as string[]);
		for (const name of names) {
			signal?.throwIfAborted();
			if (!rolloutPattern.test(name)) continue;
			const found = await readRolloutRateLimits(join(directory, name), now);
			if (found && (!best || found.at > best.at)) best = found;
		}
	}
	return best;
}

function recentDateDirs(roots: readonly string[], now: number): string[] {
	const dates = [0, -1].map((offset) =>
		new Date(now + offset * 86_400_000).toISOString().slice(0, 10).replaceAll('-', '/')
	);
	return [...new Set(roots.flatMap((root) => dates.map((date) => join(root, date))))];
}

async function readRolloutRateLimits(
	path: string,
	now: number
): Promise<CodexRateLimitReading | null> {
	const file = await open(
		path,
		constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
	).catch(() => undefined);
	if (!file) return null;
	try {
		const stat = await file.stat();
		if (!stat.isFile() || now - stat.mtimeMs > codexRateLimitFreshnessMs) return null;
		const offset = Math.max(0, stat.size - tailBytes);
		const buf = Buffer.alloc(Math.min(stat.size, tailBytes));
		const { bytesRead } = await file.read(buf, 0, buf.length, offset);
		const lines = buf.subarray(0, bytesRead).toString('utf8').split('\n');
		return extractRateLimits(offset ? lines.slice(1) : lines, stat.mtimeMs);
	} finally {
		await file.close();
	}
}

function extractRateLimits(
	lines: readonly string[],
	fallbackAt: number
): CodexRateLimitReading | null {
	for (let i = lines.length - 1; i >= 0; i--) {
		const line = lines[i];
		if (!line.includes('"rate_limits"')) continue;
		const parsed = parseRateLimitLine(line, fallbackAt);
		if (parsed) return parsed;
	}
	return null;
}

function parseRateLimitLine(line: string, fallbackAt: number): CodexRateLimitReading | null {
	try {
		const row = JSON.parse(line) as Record<string, unknown>;
		const limits = rateLimitsFromRow(row);
		if (!limits) return null;
		const worst = worstWindow(limits);
		if (!worst) return null;
		const credits = limits.credits as Record<string, unknown> | undefined;
		const ts = typeof row.timestamp === 'string' ? Date.parse(row.timestamp) : NaN;
		return {
			at: Number.isFinite(ts) ? ts : fallbackAt,
			usedPercent: worst.used,
			creditsBalance: validBalance(credits?.balance),
			resetsAt: worst.resetsAt,
			source: 'log'
		};
	} catch {
		return null;
	}
}

function rateLimitsFromRow(row: Record<string, unknown>): Record<string, unknown> | null {
	const payload = row?.payload as Record<string, unknown> | undefined;
	if (row?.type !== 'event_msg' || payload?.type !== 'token_count') return null;
	const limits = payload.rate_limits as Record<string, unknown> | undefined;
	return limits && typeof limits === 'object' ? limits : null;
}

function worstWindow(limits: Record<string, unknown>) {
	const windows = [limits.primary, limits.secondary]
		.map(parseWindow)
		.filter((w): w is { used: number; resetsAt: string | null } => Boolean(w));
	return windows.sort((a, b) => b.used - a.used)[0] ?? null;
}

function parseWindow(entry: unknown): { used: number; resetsAt: string | null } | null {
	if (!entry || typeof entry !== 'object') return null;
	const record = entry as Record<string, unknown>;
	const raw = record.used_percent ?? record.usedPercent;
	if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
	return {
		used: Math.min(100, Math.max(0, raw)),
		resetsAt: parseResetEpoch(record.resets_at ?? record.resetsAt)
	};
}

function parseResetEpoch(rawReset: unknown): string | null {
	if (typeof rawReset !== 'number' || rawReset <= 0) return null;
	const resets = new Date(rawReset * 1000);
	return Number.isFinite(resets.getTime()) ? resets.toISOString() : null;
}

function validBalance(value: unknown): string | null {
	return typeof value === 'string' && /^\d{1,12}(?:\.\d{1,12})?$/.test(value) ? value : null;
}

/** Combine local API cache and Codex session logs; take max usedPercent so 100% is never masked. */
export async function readCodexRateLimits({
	now,
	quotaDir,
	logRoots = [join(homedir(), '.codex', 'sessions')],
	signal
}: ReadCodexRateLimitsOptions): Promise<CodexRateLimitReading | null> {
	const api = readCodexRateLimitCache(now, quotaDir);
	const log = await readCodexLogRateLimits(logRoots, now, signal);
	if (!api) return log;
	if (!log) return api;
	const fresher = log.at >= api.at ? log : api;
	const older = fresher === log ? api : log;
	return {
		...fresher,
		usedPercent: Math.max(api.usedPercent, log.usedPercent),
		creditsBalance: fresher.creditsBalance ?? older.creditsBalance,
		resetsAt: fresher.resetsAt ?? older.resetsAt
	};
}
