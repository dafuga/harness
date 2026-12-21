// @harness-uid u_kw7hf3onif
import { onBuildTiming } from '../../../utils/development-tooling/buildTiming';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type {
	DesignMatchCropResult,
	DesignMatchFeedback,
	DesignMatchPartReport,
	DesignMatchRoundRecord
} from './factoryRunUiDesignDiff.types';
import type { TargetWithCrops } from './factoryRunUiDesignMatchConfig';
import type { TrackerNoteWriter } from './factoryRunUiDesignMatchStore.types';

export type { TrackerNoteWriter };

const SAFE_PART_RE = /^[A-Za-z][A-Za-z0-9_.-]{0,127}$/;
const SAFE_ITEM_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/;

function formatSec(ms: number): string {
	return `${(Math.max(0, ms) / 1000).toFixed(1)}s`;
}

export function formatDesignMatchRoundNote(
	part: string,
	round: DesignMatchRoundRecord,
	maxRounds: number
): string {
	const viewSummary = round.crops
		.map((c) => `${c.state}/${c.viewport}: ${c.matchPercent.toFixed(1)}%`)
		.join(', ');
	const status = round.targetMet ? 'target met' : `target ${round.targetPercent}%`;
	const snippet = round.summary.slice(0, 180);
	return `Design match [${part}] round ${round.round}/${maxRounds} (${round.model}): ${round.matchPercent.toFixed(1)}% (${status}) in ${formatSec(round.elapsedMs)} — ${viewSummary}. ${snippet}`;
}

export function formatDesignMatchFinalNote(report: DesignMatchPartReport): string {
	const trail = report.rounds
		.map((r) => `R${r.round}: ${r.matchPercent.toFixed(1)}% (${formatSec(r.elapsedMs)})`)
		.join(' -> ');
	return `Design match [${report.part}] ${report.status} (${report.model}, target ${report.targetPercent}%): ${trail} | total ${formatSec(report.totalElapsedMs)}`;
}

export function formatDesignMatchSummaryLines(reports: DesignMatchPartReport[]): string[] {
	if (!reports.length) return [];
	const lines = ['Design match:'];
	for (const report of reports) {
		const rounds = report.rounds
			.map((r) => `R${r.round} ${r.matchPercent.toFixed(1)}% (${formatSec(r.elapsedMs)})`)
			.join(' → ');
		lines.push(
			`  ${report.part} [${report.model}] ${report.status} (target ${report.targetPercent}%): ${rounds} · total ${formatSec(report.totalElapsedMs)}`
		);
	}
	return lines;
}

export function defaultTrackerNoteWriter(root: string): TrackerNoteWriter {
	return (item: string, text: string) => {
		if (!SAFE_ITEM_RE.test(item)) return false;
		try {
			execFileSync('tracker', ['note', item, text], {
				cwd: root,
				encoding: 'utf8',
				timeout: 15_000,
				stdio: ['ignore', 'pipe', 'pipe']
			});
			return true;
		} catch {
			return false;
		}
	};
}

function stripBase64(report: DesignMatchPartReport): DesignMatchPartReport {
	return {
		...report,
		rounds: report.rounds.map((round) => ({
			...round,
			crops: round.crops.map(({ diffPngBase64: _omitted, ...crop }) => crop)
		}))
	};
}

function sanitizePartFile(part: string): string {
	return SAFE_PART_RE.test(part) ? part : part.replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 120);
}

/**
 * Persists per-round design-match reports into both the build's output directory and the
 * workspace Hub cache (`.cache/harness/design-match/`) so Hub Explore surfaces them immediately.
 */
export function persistDesignMatchReports(
	root: string,
	outDir: string,
	reports: DesignMatchPartReport[]
): string {
	const cleaned = reports.map(stripBase64);
	mkdirSync(outDir, { recursive: true });
	const runFile = join(outDir, 'design-match-report.json');
	writeFileSync(runFile, `${JSON.stringify({ schemaVersion: 1, parts: cleaned }, null, '\t')}\n`);

	onBuildTiming((timing) =>
		writeFileSync(
			runFile,
			JSON.stringify({ schemaVersion: 1, timing, parts: cleaned }, null, '\t') + '\n'
		)
	);
	const cacheDir = join(root, '.cache', 'harness', 'design-match');
	mkdirSync(cacheDir, { recursive: true });
	const indexPath = join(cacheDir, 'index.json');
	let index: Record<string, DesignMatchPartReport> = {};
	if (existsSync(indexPath)) {
		try {
			const prev = JSON.parse(readFileSync(indexPath, 'utf8')) as {
				parts?: Record<string, DesignMatchPartReport>;
			};
			if (prev?.parts && typeof prev.parts === 'object') index = { ...prev.parts };
		} catch {
			index = {};
		}
	}
	for (const report of cleaned) {
		index[report.part] = report;
		writeFileSync(
			join(cacheDir, `${sanitizePartFile(report.part)}.json`),
			`${JSON.stringify(report, null, '\t')}\n`
		);
	}
	writeFileSync(
		indexPath,
		`${JSON.stringify({ schemaVersion: 1, updatedAt: new Date().toISOString(), parts: index }, null, '\t')}\n`
	);
	return runFile;
}

export function summarizeDesignMatchRound(crops: DesignMatchCropResult[]) {
	const avg = crops.reduce((sum, c) => sum + c.matchPercent, 0) / Math.max(1, crops.length);
	const matchPercent = Number(avg.toFixed(2));
	const targetMet = crops.every((c) => c.passed);
	const worst = [...crops].sort((a, b) => a.matchPercent - b.matchPercent)[0];
	let summary = `Match ${matchPercent.toFixed(1)}%.`;
	if (targetMet) summary = `Target met (${matchPercent.toFixed(1)}% across ${crops.length} crops).`;
	else if (worst)
		summary = `Worst crop ${worst.cropId} (${worst.matchPercent.toFixed(1)}%): ${worst.summary}`;
	return { matchPercent, targetMet, summary };
}

export function buildDesignMatchFeedback(
	target: TargetWithCrops,
	round: DesignMatchRoundRecord,
	maxRounds: number,
	previousCode: string
): DesignMatchFeedback {
	const failing = round.crops.filter((c) => !c.passed);
	const ordered = (failing.length ? failing : round.crops).sort(
		(a, b) => a.matchPercent - b.matchPercent
	);
	return {
		part: target.part,
		target: target.target,
		round: round.round,
		nextRound: round.round + 1,
		maxRounds,
		targetPercent: target.targetPercent,
		currentMatchPercent: round.matchPercent,
		summary: round.summary,
		previousCode,
		crops: ordered.map(
			({
				cropId,
				state,
				viewport,
				matchPercent,
				targetPercent,
				diffPngPath,
				summary,
				differences
			}) => ({
				cropId,
				state,
				viewport,
				matchPercent,
				targetPercent,
				diffPngPath,
				summary,
				differences
			})
		),
		diffImagesBase64: ordered
			.map((c) => c.diffPngBase64)
			.filter((b): b is string => Boolean(b))
			.slice(0, 2)
	};
}
