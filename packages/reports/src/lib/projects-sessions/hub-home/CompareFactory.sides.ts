import {
	compareEnvAvailable,
	compareEnvSubtitle,
	findNearestBuildKey
} from './CompareFactory.progress';
import type {
	CompareBuildInput,
	CompareCommentInput,
	CompareEnvironmentInput,
	CompareKey,
	ComparePageInput,
	CompareProjectionInput,
	CompareSide
} from './CompareFactory.types';

export type ParsedCompareKey =
	| { readonly kind: 'environment'; readonly envId: string }
	| { readonly kind: 'build'; readonly version: string }
	| { readonly kind: 'prototype'; readonly planId: string; readonly version: string };

/** Parse a prototype CompareKey (`e:<env>`, `b:<ver>`, `p:<plan>:<ver>`). */
export function parseCompareKey(key: string): ParsedCompareKey | null {
	const raw = key.trim();
	if (raw.startsWith('e:') && raw.length > 2) return { kind: 'environment', envId: raw.slice(2) };
	if (raw.startsWith('b:') && raw.length > 2) return { kind: 'build', version: raw.slice(2) };
	const match = /^p:([^:]+):(.+)$/.exec(raw);
	return match ? { kind: 'prototype', planId: match[1], version: match[2] } : null;
}

function isFreshVersion(comments: readonly CompareCommentInput[], version: string): boolean {
	return comments.some(
		(c) =>
			Boolean(c.comparedWith) &&
			(c.status === 'done' || c.status === 'resolved') &&
			String(c.finalVersion ?? c.prototypeVersion ?? '') === version
	);
}

function envFallback(
	envId: string | undefined,
	envs: readonly CompareEnvironmentInput[],
	builds: readonly CompareBuildInput[]
): { key: CompareKey | null; label: string | null } {
	const otherEnv = envs.find((e) => e.id !== envId && compareEnvAvailable(e));
	if (otherEnv) {
		return {
			key: `e:${otherEnv.id}`,
			label: `${otherEnv.name ?? otherEnv.id} ${otherEnv.version}`.trim()
		};
	}
	const openBuild = builds.find((b) => b.openable);
	return openBuild
		? { key: `b:${openBuild.version}`, label: `Build ${openBuild.version}` }
		: { key: null, label: null };
}

function formatEnvLabel(
	key: CompareKey,
	env: CompareEnvironmentInput | undefined
): { label: string; version: string } {
	if (!env) return { label: key, version: '' };
	const name = env.name ?? env.id;
	const version = env.version ?? '';
	return { label: version ? `${name} ${version}` : name, version };
}

function resolveEnvSide(
	key: CompareKey,
	envId: string | undefined,
	sources: {
		envs: readonly CompareEnvironmentInput[];
		builds: readonly CompareBuildInput[];
		comments: readonly CompareCommentInput[];
	}
): { side: CompareSide; pages: readonly ComparePageInput[] } {
	const env = sources.envs.find((e) => e.id === envId);
	const ok = env ? compareEnvAvailable(env) : false;
	const fb = ok ? { key: null, label: null } : envFallback(env?.id, sources.envs, sources.builds);
	const { label, version } = formatEnvLabel(key, env);
	return {
		side: {
			key,
			kind: 'environment',
			label,
			version,
			available: ok,
			unavailableReason: ok ? null : compareEnvSubtitle(env ?? { id: key, version: '' }),
			fallbackKey: fb.key,
			fallbackLabel: fb.label,
			isFresh: Boolean(version && isFreshVersion(sources.comments, version))
		},
		pages: env?.pages ?? []
	};
}

function resolveBuildSide(
	key: CompareKey,
	version: string,
	sources: {
		envs: readonly CompareEnvironmentInput[];
		builds: readonly CompareBuildInput[];
		comments: readonly CompareCommentInput[];
	}
): { side: CompareSide; pages: readonly ComparePageInput[] } {
	const b = sources.builds.find((item) => item.version === version);
	const ok = Boolean(b?.openable);
	const near =
		b && !ok ? findNearestBuildKey(b, sources.builds, sources.envs) : { key: null, label: null };
	const unavailableReason = ok
		? null
		: (b?.unavailableReason ?? 'This build is no longer available to start.');
	return {
		side: {
			key,
			kind: 'build',
			label: `Build ${version}`,
			version,
			available: ok,
			unavailableReason,
			fallbackKey: near.key,
			fallbackLabel: near.label,
			isFresh: isFreshVersion(sources.comments, version)
		},
		pages: b?.pages ?? []
	};
}

function resolveProtoSide(
	key: CompareKey,
	parsed: Extract<ParsedCompareKey, { kind: 'prototype' }>,
	input: CompareProjectionInput,
	comments: readonly CompareCommentInput[]
): { side: CompareSide; pages: readonly ComparePageInput[] } {
	const found = (input.prototypeVersions ?? []).find(
		(p) =>
			p.planId === parsed.planId && (p.revision === parsed.version || p.version === parsed.version)
	);
	const displayVersion = found?.version ?? parsed.version;
	return {
		side: {
			key,
			kind: 'prototype',
			label: `Prototype version ${displayVersion}`,
			version: parsed.version,
			available: true,
			unavailableReason: null,
			fallbackKey: null,
			fallbackLabel: null,
			isFresh: isFreshVersion(comments, parsed.version) || isFreshVersion(comments, displayVersion)
		},
		pages: found?.pages ?? []
	};
}

/** Resolve one CompareSide (environment, build, or prototype version) and its pages. */
export function resolveCompareSide(
	key: CompareKey,
	input: CompareProjectionInput,
	envs: readonly CompareEnvironmentInput[],
	builds: readonly CompareBuildInput[]
): { side: CompareSide; pages: readonly ComparePageInput[] } {
	const parsed = parseCompareKey(key);
	const comments = input.comments ?? [];
	if (parsed?.kind === 'prototype') return resolveProtoSide(key, parsed, input, comments);
	const sources = { envs, builds, comments };
	if (parsed?.kind === 'build') return resolveBuildSide(key, parsed.version, sources);
	return resolveEnvSide(key, parsed?.envId, sources);
}
