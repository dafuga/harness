import type {
	BuildStatusKind,
	CommitMeasureDelta,
	CommitPillTone,
	CommitStateInfo,
	CommitSummary
} from './commitBuild.types';

/** @pure Shorten a commit hash for chip display. */
export function shortSha(sha: string): string {
	return sha.trim().slice(0, 7);
}

/** @pure Keep only HTTP(S) pull request links; reject unsafe schemes. */
export function safeExternalUrl(url: string | null | undefined): string | null {
	if (!url) return null;
	try {
		const parsed = new URL(url.trim());
		if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
		if (parsed.username || parsed.password) return null;
		return parsed.toString();
	} catch {
		return null;
	}
}

/** @pure Pluralize simple noun counts for commit/file/test labels. */
export function pluralLabel(count: number, singular: string, plural = `${singular}s`): string {
	return `${count} ${count === 1 ? singular : plural}`;
}

/** @pure Format commit state pill label, tone, and compact chip text. */
export function formatCommitState(info: CommitStateInfo): {
	readonly label: string;
	readonly compactLabel: string;
	readonly tone: CommitPillTone;
} {
	if (info.state === 'branch') {
		const branch = info.branch?.trim() || 'branch';
		return { label: `On ${branch}`, compactLabel: 'branch', tone: 'info' };
	}
	if (info.state === 'behind') {
		const count = Math.max(1, info.behindCount ?? 1);
		return {
			label: `${pluralLabel(count, 'commit')} behind main`,
			compactLabel: `${count} behind`,
			tone: 'warn'
		};
	}
	if (info.state === 'detached') {
		return {
			label: 'Not on a branch',
			compactLabel: 'detached',
			tone: 'warn'
		};
	}
	return { label: 'Latest on main', compactLabel: 'main', tone: 'ok' };
}

/** @pure Build author and optional model metadata line. */
export function formatCommitMeta(commit: CommitSummary): string {
	const parts = [commit.author.trim()];
	if (commit.model?.trim()) parts.push(commit.model.trim());
	if (commit.time.trim()) parts.push(commit.time.trim());
	return parts.filter(Boolean).join(' · ');
}

/** @pure Map build status to full card label, short pill label, and semantic tone. */
export function formatBuildStatus(status: BuildStatusKind): {
	readonly label: string;
	readonly shortLabel: string;
	readonly tone: CommitPillTone;
} {
	switch (status) {
		case 'not-built':
			return { label: 'Not built', shortLabel: 'Not built', tone: 'neutral' };
		case 'building':
			return { label: 'Building', shortLabel: 'Building', tone: 'info' };
		case 'built-match':
			return { label: 'Built, matches prototype', shortLabel: 'Built', tone: 'ok' };
		case 'built-differs':
			return { label: 'Built, differs', shortLabel: 'Built, differs', tone: 'warn' };
		case 'not-compared':
			return { label: 'Not compared', shortLabel: 'Not compared', tone: 'neutral' };
	}
}

function deltaTone(delta: number | null): 'ok' | 'warn' | 'neutral' {
	if (delta === null || delta === 0) return 'neutral';
	return delta < 0 ? 'ok' : 'warn';
}

/** @pure Format a signed size/speed delta using a minus sign for negative numbers. */
export function formatMeasureDelta(item: CommitMeasureDelta): {
	readonly text: string;
	readonly tone: 'ok' | 'warn' | 'neutral';
} {
	const tone = deltaTone(item.delta);
	if (item.deltaText?.trim()) {
		return { text: item.deltaText.trim(), tone };
	}
	if (item.delta === null) {
		return { text: 'Not measured', tone };
	}
	const abs = Math.abs(item.delta);
	const formatted = Number.isInteger(abs) ? String(abs) : abs.toFixed(1);
	let sign = '±';
	if (item.delta > 0) sign = '+';
	else if (item.delta < 0) sign = '−';
	return { text: `${sign}${formatted} ${item.unit}`.trim(), tone };
}

/** @pure Clamp percentages safely between 0 and 100. */
export function clampPercent(value: number): number {
	if (!Number.isFinite(value)) return 0;
	return Math.max(0, Math.min(100, Math.round(value)));
}

/** @pure Tone class for a prototype match percentage. */
export function matchPercentTone(percent: number): 'ok' | 'warn' | 'neutral' {
	if (percent >= 90) return 'ok';
	if (percent < 70) return 'warn';
	return 'neutral';
}

/** @pure Accessible pill label including optional percent suffix. */
export function formatBuildPillText(
	status: BuildStatusKind,
	builtPercent?: number | null,
	matchPercent?: number | null
): string {
	const base = formatBuildStatus(status).shortLabel;
	if (status === 'built-differs' && matchPercent != null) {
		return `${base} · ${clampPercent(matchPercent)}%`;
	}
	if (builtPercent != null && builtPercent < 100 && status !== 'not-built') {
		return `${base} · ${clampPercent(builtPercent)}%`;
	}
	return base;
}
