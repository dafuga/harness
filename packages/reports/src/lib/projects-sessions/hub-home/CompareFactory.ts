import {
	buildPickerOptions,
	compareEnvAvailable,
	computeCommentProgress
} from './CompareFactory.progress';
import { parseCompareKey, resolveCompareSide, type ParsedCompareKey } from './CompareFactory.sides';
import type {
	CompareBuildInput,
	CompareEnvironmentInput,
	CompareFactoryErrorCode,
	CompareKey,
	CompareLastUsedStore,
	CompareLastUsedUpdateInput,
	CompareLastUsedUpdateResult,
	ComparePageInput,
	CompareProjection,
	CompareProjectionInput,
	ComparePrototypeVersionInput,
	CompareSide
} from './CompareFactory.types';

export { buildPickerOptions, computeCommentProgress } from './CompareFactory.progress';
export { parseCompareKey, type ParsedCompareKey } from './CompareFactory.sides';

/** Typed contract error thrown by strict CompareFactory projections. */
export class CompareFactoryError extends Error {
	readonly code: CompareFactoryErrorCode;
	constructor(code: CompareFactoryErrorCode, message: string) {
		super(message);
		this.name = 'CompareFactoryError';
		this.code = code;
	}
}

const parseSemver = (v: string) => v.split('.').map((part) => Number.parseInt(part, 10) || 0);
const atLeast = (a: string, b: string): boolean => {
	const pa = parseSemver(a);
	const pb = parseSemver(b);
	for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
		if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0);
	}
	return true;
};

function pickOlderBuildKey(
	builds: readonly CompareBuildInput[],
	envs: readonly CompareEnvironmentInput[],
	rightVer: string
): CompareKey {
	const older = builds.find((b) => b.openable && !atLeast(b.version, rightVer));
	const fallback = older ?? builds.find((b) => b.openable) ?? builds[0];
	return fallback ? `b:${fallback.version}` : `e:${envs[0]?.id ?? 'staging'}`;
}

function chooseAppDefaultLeft(
	rightParsed: ParsedCompareKey,
	envs: readonly CompareEnvironmentInput[],
	builds: readonly CompareBuildInput[]
): CompareKey {
	const isEnv = rightParsed.kind === 'environment';
	const idx = isEnv ? envs.findIndex((e) => e.id === rightParsed.envId) : -1;
	const rightVer = isEnv
		? (envs[idx]?.version ?? '0.0.0')
		: (rightParsed as { version: string }).version;
	const order = idx >= 0 ? [...envs.slice(idx + 1), ...envs.slice(0, idx).reverse()] : [...envs];
	const other = order.find((e) => compareEnvAvailable(e) && e.version && e.version !== rightVer);
	return other ? `e:${other.id}` : pickOlderBuildKey(builds, envs, rightVer);
}

function chooseProtoDefaultLeft(
	parsed: Extract<ParsedCompareKey, { kind: 'prototype' }>,
	protos: readonly ComparePrototypeVersionInput[]
): CompareKey {
	const samePlan = protos.filter((p) => p.planId === parsed.planId);
	const matches = (p: ComparePrototypeVersionInput) =>
		p.revision === parsed.version || p.version === parsed.version;
	const idx = samePlan.findIndex(matches);
	const next = idx >= 0 ? samePlan[idx + 1] : undefined;
	const prev = next ?? samePlan.find((p) => !matches(p));
	const id =
		prev?.revision ??
		prev?.version ??
		String(Math.max(1, (Number.parseInt(parsed.version, 10) || 1) - 1));
	return `p:${parsed.planId}:${id}`;
}

/** Choose default left key matching prototype `cvFirst`. */
export function chooseDefaultLeftKey(
	rightKey: CompareKey,
	envs: readonly CompareEnvironmentInput[] = [],
	builds: readonly CompareBuildInput[] = [],
	protos: readonly ComparePrototypeVersionInput[] = []
): CompareKey {
	const parsed = parseCompareKey(rightKey);
	if (!parsed) throw new CompareFactoryError('INVALID_RESPONSE', 'Invalid right compare key.');
	return parsed.kind === 'prototype'
		? chooseProtoDefaultLeft(parsed, protos)
		: chooseAppDefaultLeft(parsed, envs, builds);
}

/** Pure revision-checked, idempotent per-device save of the last comparison key. */
export function recordLastComparison(
	store: CompareLastUsedStore,
	input: CompareLastUsedUpdateInput
): CompareLastUsedUpdateResult {
	if (!input.authorized || !input.projectId.trim() || !input.subjectId.trim()) {
		return { saved: false, replayed: false, errorCode: 'UNAUTHORIZED_ACCESS', store };
	}
	const storageKey = `${input.projectId.trim()}::${input.subjectId.trim()}`;
	const existing = store[storageKey];
	if (existing?.leftKey === input.leftKey && existing.revision === input.currentRevision) {
		return { saved: true, replayed: true, errorCode: null, store };
	}
	if (!input.currentRevision.trim() || input.expectedRevision !== input.currentRevision) {
		return { saved: false, replayed: false, errorCode: 'REVISION_CONFLICT', store };
	}
	return {
		saved: true,
		replayed: false,
		errorCode: null,
		store: { ...store, [storageKey]: { leftKey: input.leftKey, revision: input.currentRevision } }
	};
}

export const readLastComparison = (
	store: CompareLastUsedStore,
	projectId: string,
	subjectId: string
): CompareKey | null => store[`${projectId.trim()}::${subjectId.trim()}`]?.leftKey ?? null;

function matchPageIndex(
	input: CompareProjectionInput,
	leftPages: readonly ComparePageInput[],
	rightPage: ComparePageInput | undefined
): number {
	if (input.sync) return rightPage ? leftPages.findIndex((p) => p.name === rightPage.name) : -1;
	if (!leftPages.length) return -1;
	return Math.max(0, Math.min(input.leftPageOverride ?? 0, leftPages.length - 1));
}

function isSameVersion(left: CompareSide, right: CompareSide): boolean {
	if (left.key === right.key) return true;
	return left.kind === right.kind && Boolean(left.version) && left.version === right.version;
}

function pickActiveComment(input: CompareProjectionInput) {
	const comments = input.comments ?? [];
	if (input.activeCommentId) return comments.find((c) => c.id === input.activeCommentId);
	return comments.find((c) => Boolean(c.comparedWith));
}

function computePageMeta(
	input: CompareProjectionInput,
	leftPages: readonly ComparePageInput[],
	rightPages: readonly ComparePageInput[]
) {
	const rightPage = rightPages[input.currentPageIndex];
	const leftPageIndex = matchPageIndex(input, leftPages, rightPage);
	const matchedPage = leftPages[leftPageIndex];
	const missingPageTitle = input.sync && leftPageIndex < 0 ? (rightPage?.name ?? null) : null;
	const timelineSingleSideOnly = [rightPage, matchedPage].some((p) => p?.isTimeline === true);
	return {
		leftPageIndex,
		missingPageTitle,
		leftDeviceOverride: input.sync ? null : (input.leftDeviceOverride ?? null),
		timelineSingleSideOnly
	};
}

function buildComparisonResult(
	input: CompareProjectionInput,
	left: ReturnType<typeof resolveCompareSide>,
	right: ReturnType<typeof resolveCompareSide>,
	picker: ReturnType<typeof buildPickerOptions>
): CompareProjection {
	const meta = computePageMeta(input, left.pages, input.rightPages ?? right.pages);
	const kind = right.side.kind === 'prototype' ? 'prototype' : 'app';
	return {
		projectId: input.projectId.trim(),
		left: left.side,
		right: right.side,
		sameVersion: isSameVersion(left.side, right.side),
		sync: input.sync,
		...meta,
		availableLeftPages: left.pages.map((p, index) => ({ ...p, index })),
		picker,
		commentProgress: computeCommentProgress(pickActiveComment(input), kind, left.side.key)
	};
}

/** Main CompareFactory projection preparing both sides, page matching, fallback, picker and progress. */
export function prepareComparison(input: CompareProjectionInput): CompareProjection {
	if (!input.authorized || !input.projectId.trim()) {
		throw new CompareFactoryError('UNAUTHORIZED_ACCESS', 'Project access is not authorized.');
	}
	const envs = input.environments ?? [];
	const builds = input.builds ?? [];
	const protos = input.prototypeVersions ?? [];
	const leftKey = input.leftKey ?? chooseDefaultLeftKey(input.rightKey, envs, builds, protos);
	const right = resolveCompareSide(input.rightKey, input, envs, builds);
	const left = resolveCompareSide(leftKey, input, envs, builds);
	return buildComparisonResult(input, left, right, buildPickerOptions(envs, builds, protos));
}
