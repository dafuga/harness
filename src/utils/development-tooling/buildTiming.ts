// @harness-uid u_szxopbipjl
import { AsyncLocalStorage } from 'node:async_hooks';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

const labels = [
	'prototype',
	'selection',
	'pool',
	'capture',
	'score',
	'model',
	'edits',
	'units',
	'pr',
	'landing',
	'ci',
	'merge',
	'report',
	'queue',
	'memory'
] as const;
type Phase = (typeof labels)[number] | 'step';
type Span = {
	phase: Phase;
	startMs: number;
	elapsedMs: number;
	part?: string;
	round?: number;
	failed: boolean;
};
const scope = new AsyncLocalStorage<{
	start: number;
	events: Span[];
	page?: string;
	writers: ((timing: unknown) => void)[];
	part?: string;
	round?: number;
}>();
const ms = (value: number) => Math.round(value * 100) / 100;

function begin(phase: Phase, part?: string, round?: number) {
	const trace = scope.getStore();
	if (!trace) return undefined;
	const start = performance.now();
	return (failed: boolean) => {
		trace.events.push({
			phase,
			part: part ?? trace.part,
			round: round ?? trace.round ?? (phase === 'model' ? 1 : undefined),
			startMs: ms(start - trace.start),
			elapsedMs: ms(performance.now() - start),
			failed
		});
	};
}

export async function phase<T>(
	label: Phase,
	call: () => Promise<T>,
	part?: string,
	round?: number
) {
	const end = begin(label, part, round);
	let failed = true;
	try {
		const value = await call();
		failed = false;
		return value;
	} finally {
		end?.(failed);
	}
}

export function syncPhase<T>(label: Phase, call: () => T, part?: string, round?: number) {
	const end = begin(label, part, round);
	let failed = true;
	try {
		const value = call();
		failed = false;
		return value;
	} finally {
		end?.(failed);
	}
}

// Merge overlapping intervals rather than charging nested phases twice.
function covered(events: Span[]) {
	let [until, total] = [0, 0];
	for (const event of events) {
		if (event.phase === 'step') continue;
		const end = event.startMs + event.elapsedMs;
		total += Math.max(0, end - Math.max(until, event.startMs));
		until = Math.max(until, end);
	}
	return ms(total);
}

export function timingSnapshot(page: string) {
	const trace = scope.getStore()!;
	const wallMs = ms(performance.now() - trace.start);
	const events = [...trace.events].sort((a, b) => a.startMs - b.startMs);
	const phases = Object.fromEntries(
		labels.map((label) => {
			const spans = events.filter((e) => e.phase === label);
			return [label, spans.length ? covered(spans) : null];
		})
	) as Record<Exclude<Phase, 'step'>, number | null>;
	const unattributedMs = Math.max(0, ms(wallMs - covered(events)));
	const header = labels
		.map((k) => k + ' ' + (phases[k] === null ? '—' : phases[k] + 'ms'))
		.join(' · ');
	return { page: trace.page ?? page, wallMs, unattributedMs, header, phases, events };
}

export async function buildTiming<T>(page: string, run: () => Promise<T>, out?: string) {
	return scope.run({ start: performance.now(), events: [], writers: [] }, async () => {
		let result: T;
		try {
			result = await run();
		} catch (error) {
			const timing = timingSnapshot(page);
			console.error(JSON.stringify({ timing }));
			if (out) saveTiming(out, timing);
			throw error;
		}
		const timing = timingSnapshot(page);
		if (out) saveTiming(out, timing);
		return { timing, ...(out ? { timingFile: join(out, 'page-timing.json') } : {}), ...result };
	});
}

export function timingDirectory(out?: string) {
	return out ?? join('.cache', 'harness', 'page-timings', randomUUID());
}

function saveTiming(dir: string, timing: ReturnType<typeof timingSnapshot>) {
	for (const write of scope.getStore()?.writers ?? []) write(timing);
	mkdirSync(dir, { recursive: true });
	writeFileSync(join(dir, 'page-timing.json'), JSON.stringify(timing, null, 2) + '\n');
}

export function withBuildRound<T>(part: string, round: number, run: () => Promise<T>) {
	const current = scope.getStore();
	return current ? scope.run({ ...current, part, round }, run) : run();
}

export function includeLandPhases(output: string) {
	const trace = scope.getStore();
	if (!trace) return;
	try {
		const { timing } = JSON.parse(output);
		const offset = performance.now() - trace.start - timing.wallMs;
		for (const event of timing.events) {
			if (
				!['merge', 'units', 'ci', 'memory', 'queue', 'pool', 'capture'].includes(event.phase) ||
				!Number.isFinite(event.elapsedMs) ||
				!Number.isFinite(event.startMs)
			)
				continue;
			trace.events.push({ ...event, startMs: ms(Math.max(0, offset + event.startMs)) });
		}
	} catch {
		/* Older land commands return only the aggregate result. */
	}
}

export function identifyPage(parts: string[]) {
	const trace = scope.getStore();
	const page = parts.find((p) => p.endsWith('Page'));
	if (trace && page) trace.page = page;
}
export function onBuildTiming(write: (timing: unknown) => void) {
	scope.getStore()?.writers.push(write);
}
