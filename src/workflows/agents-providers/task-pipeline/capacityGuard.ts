// @harness-uid u_rs5ky5javj
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { PipelinePlacementDecision, TrackerPlaceResponse } from './taskPipeline.types';

const execFileAsync = promisify(execFile);

export async function placeLiveHost(
	kind: 'claude' | 'codex',
	excludeHosts: readonly string[],
	cwd: string
): Promise<PipelinePlacementDecision> {
	try {
		const { stdout } = await execFileAsync('tracker', ['place', '--kind', kind, '--json'], {
			cwd,
			timeout: 15_000,
			maxBuffer: 2 * 1024 * 1024
		});
		return selectFromPlacement(JSON.parse(stdout) as TrackerPlaceResponse, excludeHosts);
	} catch (error) {
		const message = error instanceof Error ? error.message : 'tracker place failed';
		return { host: null, fits: false, reason: message, rankedHosts: [] };
	}
}

export function selectFromPlacement(
	response: TrackerPlaceResponse,
	excludeHosts: readonly string[]
): PipelinePlacementDecision {
	const excluded = new Set(excludeHosts);
	const ranked = response.ranked ?? [];
	const rankedHosts = ranked.map((item) => item.node);
	const chosen = ranked.find((item) => item.fits && !excluded.has(item.node));
	if (chosen) {
		const summary = chosen.reasons?.[0] ?? `${chosen.node} (${chosen.status})`;
		return { host: chosen.node, fits: true, reason: summary, rankedHosts };
	}
	const reason =
		ranked.length === 0
			? 'no registered fleet hosts available'
			: `no host with headroom (${ranked.map((r) => `${r.node}:${r.status}`).join(', ')})`;
	return { host: null, fits: false, reason, rankedHosts };
}
