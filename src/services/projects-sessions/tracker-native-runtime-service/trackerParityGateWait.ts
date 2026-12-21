import { readFileSync } from 'node:fs';
import type { TrackerItem } from '../../../repositories/projects-sessions/TrackerItemReadRepository.types';
import type { TrackerNativeRuntimeService } from '../TrackerNativeRuntimeService';
import type { ParityEntry, ParityVerdictFile } from './trackerLaunchWait.types';

/**
 * Signed-in Hub parity launches wait on the verified isolated Hub gate when the
 * operator publishes a credential-free verdict file (HUB_PARITY_VERDICT_FILE,
 * written from `hub-parity-gate --json`). Only items named in the file are
 * gated; every other launch is unaffected. See packages/desktop hub-parity-gate.
 */
function readParityVerdict(file: string): ParityVerdictFile | undefined {
	try {
		return JSON.parse(readFileSync(file, 'utf8')) as ParityVerdictFile;
	} catch {
		return undefined;
	}
}

function blockedParityReason(entry: ParityEntry): string {
	const reasons = (entry.blockers ?? []).filter((text) => typeof text === 'string' && text);
	return `waiting on Hub parity gate (${entry.mode ?? 'signed-in'}): ${reasons.join('; ') || 'prerequisites missing'}`;
}

function parityEntryWait(
	verdict: ParityVerdictFile,
	itemId: string,
	now: number
): string | 'ready' | undefined {
	const entry = verdict.items?.[itemId];
	if (!entry) return undefined;
	const checked = Date.parse(verdict.checkedAt ?? '');
	if (!Number.isFinite(checked) || now - checked > 30 * 60_000) return 'stale';
	return entry.ready ? 'ready' : blockedParityReason(entry);
}

export function parityGateWait(
	runtime: Pick<TrackerNativeRuntimeService, 'now'>,
	item: Pick<TrackerItem, 'id'>
): string | undefined {
	const file = process.env.HUB_PARITY_VERDICT_FILE;
	if (!file) return undefined;
	const verdict = readParityVerdict(file);
	if (!verdict) return 'waiting on Hub parity gate: verdict file unreadable';
	const wait = parityEntryWait(verdict, item.id, runtime.now());
	if (wait === undefined || wait === 'ready') return undefined;
	if (wait === 'stale')
		return 'waiting on Hub parity gate: verdict stale, refresh readiness evidence';
	return wait;
}
