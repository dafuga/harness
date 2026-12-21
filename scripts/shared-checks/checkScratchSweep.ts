// @harness-uid u_sbz3zzk4fx
import {
	existsSync,
	lstatSync,
	readdirSync,
	readFileSync,
	readlinkSync,
	rmSync,
	statSync
} from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { harnessTmpBase } from './checkScratchEnv';
import type {
	ScratchSweepOptions,
	ScratchSweepResult,
	ScratchSweepRoot,
	SweepContext
} from './checkScratchSweep.types';

export const DEFAULT_SCRATCH_MAX_AGE_MS = 6 * 60 * 60 * 1000;

const PROTECTED_TMP_NAME =
	/^(?:tmux-|ssh-|claude-|antigravity|harness-runs-|\.X|\.ICE|dbus-|systemd-|pulse-|gvfs|vscode-)/;

const HARNESS_TMP_SCRATCH_NAME =
	/^(?:node-compile-cache|v8-compile-cache|playwright-transform-cache|playwright[_-]|\.org\.chromium\.Chromium\.|xvfb-run\.|preview-artifacts$|testfactory-|snapshot-|verify-|harness-|bunx-|miniflare-|vitest-|tsx-|factory-|ui-runtime-|ui-build-|prototype-|cloud-auth-|tracker-|hnt-|hti-|hts-|hub-|tmp\.|[a-z0-9]{6}(?:-(?:base|index|gate|nuc|registry|script|crop|detail|final|red|green|proof|tmp)|\.[A-Za-z0-9]{6,}))/;

export function defaultScratchRoots(home = homedir()): ScratchSweepRoot[] {
	return [
		{ path: join(harnessTmpBase(home), 'runs'), matchAll: true },
		{ path: '/tmp', matchAll: false }
	];
}

export function isSweepableTmpName(name: string): boolean {
	if (PROTECTED_TMP_NAME.test(name)) return false;
	return HARNESS_TMP_SCRATCH_NAME.test(name);
}

/** Collect paths currently referenced by processes owned by uid via /proc on Linux. */
export function linuxInUsePaths(uid: number, procRoot = '/proc'): Set<string> {
	const used = new Set<string>();
	if (!existsSync(procRoot)) return used;
	for (const pid of safeReaddir(procRoot)) {
		if (!/^\d+$/.test(pid)) continue;
		const procDir = join(procRoot, pid);
		if (!ownedByUid(procDir, uid)) continue;
		collectProcLinks(procDir, used);
		collectProcMaps(procDir, used);
		collectProcEnvTmp(procDir, used);
	}
	return used;
}

function ownedByUid(path: string, uid: number): boolean {
	try {
		return statSync(path).uid === uid;
	} catch {
		return false;
	}
}

function safeReaddir(dir: string): string[] {
	try {
		return readdirSync(dir);
	} catch {
		return [];
	}
}

function collectProcLinks(procDir: string, used: Set<string>): void {
	for (const link of ['cwd', 'root']) addReadlink(join(procDir, link), used);
	const fdDir = join(procDir, 'fd');
	for (const fd of safeReaddir(fdDir)) addReadlink(join(fdDir, fd), used);
}

function addReadlink(path: string, used: Set<string>): void {
	try {
		const target = readlinkSync(path);
		if (target.startsWith('/')) used.add(target);
	} catch {
		/* Process exited or fd closed. */
	}
}

function collectProcMaps(procDir: string, used: Set<string>): void {
	try {
		const text = readFileSync(join(procDir, 'maps'), 'utf8');
		for (const line of text.split('\n')) {
			const idx = line.indexOf(' /');
			if (idx >= 0) used.add(line.slice(idx + 1).trim());
		}
	} catch {
		/* Process exited or unreadable. */
	}
}

function collectProcEnvTmp(procDir: string, used: Set<string>): void {
	try {
		const raw = readFileSync(join(procDir, 'environ'), 'utf8');
		for (const entry of raw.split('\0')) {
			const match = /^(?:TMPDIR|TMP|TEMP)=(\/.+)$/.exec(entry);
			if (match?.[1]) used.add(match[1]);
		}
	} catch {
		/* Process exited or unreadable. */
	}
}

function pathInUse(entryPath: string, inUse: ReadonlySet<string>): boolean {
	const prefix = entryPath.endsWith('/') ? entryPath : `${entryPath}/`;
	for (const active of inUse) {
		if (active === entryPath || active.startsWith(prefix)) return true;
	}
	return false;
}

function newestMtimeMs(entryPath: string, entryMtimeMs: number, isDir: boolean): number {
	if (!isDir) return entryMtimeMs;
	let newest = entryMtimeMs;
	for (const child of safeReaddir(entryPath)) {
		try {
			const mtime = lstatSync(join(entryPath, child)).mtimeMs;
			if (mtime > newest) newest = mtime;
		} catch {
			/* Ignore disappeared child. */
		}
	}
	return newest;
}

/** Sweep harness-owned scratch directories older than maxAgeMs with no process using them. */
export function sweepHarnessScratch(options: ScratchSweepOptions = {}): ScratchSweepResult {
	const uid = options.uid ?? process.getuid?.() ?? -1;
	const nowMs = options.nowMs ?? Date.now();
	const maxAgeMs = options.maxAgeMs ?? DEFAULT_SCRATCH_MAX_AGE_MS;
	const apply = options.apply ?? false;
	const result: ScratchSweepResult = {
		apply,
		maxAgeMs,
		candidates: [],
		removed: [],
		skippedInUse: [],
		skippedRecent: [],
		errors: []
	};
	if (uid < 0) return result;
	const roots = options.roots ?? defaultScratchRoots();
	const inUse = options.inUsePaths ? options.inUsePaths() : linuxInUsePaths(uid);
	for (const root of roots) sweepRoot(root, { uid, nowMs, maxAgeMs, apply, inUse }, result);
	return result;
}

function sweepRoot(root: ScratchSweepRoot, ctx: SweepContext, result: ScratchSweepResult): void {
	if (!existsSync(root.path)) return;
	for (const name of safeReaddir(root.path)) {
		if (!root.matchAll && !isSweepableTmpName(name)) continue;
		evaluateEntry(join(root.path, name), ctx, result);
	}
}

function evaluateEntry(entryPath: string, ctx: SweepContext, result: ScratchSweepResult): void {
	let stat;
	try {
		stat = lstatSync(entryPath);
	} catch {
		return;
	}
	if (stat.uid !== ctx.uid) return;
	if (stat.isSymbolicLink() || (!stat.isDirectory() && !stat.isFile())) return;
	if (pathInUse(entryPath, ctx.inUse)) {
		result.skippedInUse.push(entryPath);
		return;
	}
	const newest = newestMtimeMs(entryPath, stat.mtimeMs, stat.isDirectory());
	if (ctx.nowMs - newest < ctx.maxAgeMs) {
		result.skippedRecent.push(entryPath);
		return;
	}
	result.candidates.push(entryPath);
	if (!ctx.apply) return;
	try {
		rmSync(entryPath, { recursive: true, force: true, maxRetries: 2 });
		result.removed.push(entryPath);
	} catch (error) {
		result.errors.push(`${entryPath}: ${error instanceof Error ? error.message : String(error)}`);
	}
}
