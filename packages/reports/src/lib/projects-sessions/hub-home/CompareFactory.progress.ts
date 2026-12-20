import type {
	CompareBuildInput,
	CompareCommentInput,
	CompareCommentProgress,
	CompareEnvironmentInput,
	CompareKey,
	ComparePickerOptions,
	CompareProgressStep,
	ComparePrototypeVersionInput,
	CompareTone
} from './CompareFactory.types';

export const compareEnvTone = (env: CompareEnvironmentInput): CompareTone => {
	if (env.soon || env.off || env.live === false || env.health === 'not-live') return 'muted';
	if (env.health === 'unhealthy') return 'bad';
	return env.asleep || env.health === 'degraded' || env.health === 'asleep' ? 'warn' : 'ok';
};

export const compareEnvAvailable = (env: CompareEnvironmentInput): boolean =>
	!env.soon &&
	!env.off &&
	env.live !== false &&
	!env.asleep &&
	env.health !== 'not-live' &&
	env.health !== 'asleep';

export const compareEnvSubtitle = (env: CompareEnvironmentInput): string => {
	if (env.subtitle) return env.subtitle;
	if (env.soon) return 'Not live yet';
	if (env.off || env.live === false || env.health === 'not-live') return 'Unavailable';
	if (env.asleep || env.health === 'asleep') return 'Asleep';
	return env.version ? `Version ${env.version}` : 'Running';
};

export function findNearestBuildKey(
	build: CompareBuildInput,
	builds: readonly CompareBuildInput[],
	envs: readonly CompareEnvironmentInput[]
): { key: CompareKey | null; label: string | null } {
	const target = build.nearestOpenableVersion
		? builds.find((b) => b.version === build.nearestOpenableVersion && b.openable)
		: builds.find((b) => b.openable && b.version !== build.version);
	if (target) return { key: `b:${target.version}`, label: `Build ${target.version}` };
	const liveEnv = envs.find(compareEnvAvailable);
	return liveEnv
		? { key: `e:${liveEnv.id}`, label: `${liveEnv.name ?? liveEnv.id} ${liveEnv.version}`.trim() }
		: { key: null, label: null };
}

/** Build VersionPicker option lists for environments, builds and prototype versions. */
export function buildPickerOptions(
	envs: readonly CompareEnvironmentInput[],
	builds: readonly CompareBuildInput[],
	protos: readonly ComparePrototypeVersionInput[]
): ComparePickerOptions {
	return {
		environments: envs.map((env) => ({
			id: env.id,
			key: `e:${env.id}` as CompareKey,
			name: env.name ?? env.id,
			...(env.version ? { version: env.version } : {}),
			tone: compareEnvTone(env),
			subtitle: compareEnvSubtitle(env),
			...(env.soon ? { soon: true } : {}),
			...(env.off ? { off: true } : {})
		})),
		builds: builds.map((b) => {
			const near = b.openable ? { key: null } : findNearestBuildKey(b, builds, envs);
			return {
				version: b.version,
				key: `b:${b.version}` as CompareKey,
				commit: b.commit,
				builtAt: b.builtAt,
				note: b.note,
				openable: b.openable,
				...(b.unavailableReason ? { unavailableReason: b.unavailableReason } : {}),
				...(near.key ? { nearestKey: near.key } : {}),
				environments: [...(b.environments ?? [])]
			};
		}),
		prototypeVersions: protos.map((p) => ({
			planId: p.planId,
			planTitle: p.planTitle,
			version: p.version,
			...(p.revision ? { revision: p.revision } : {}),
			key: `p:${p.planId}:${p.revision ?? p.version}` as CompareKey,
			latest: p.latest === true,
			note: p.note ?? 'Small fixes'
		}))
	};
}

function progressStepCount(comment: CompareCommentInput, rdy: string | null): 0 | 1 | 2 | 3 | 4 {
	if (comment.status === 'done' || comment.status === 'resolved') return 4;
	if (comment.status === 'ok' && Boolean(rdy)) return 4;
	if (rdy) return 3;
	return comment.status === 'work' || comment.status === 'working' ? 1 : 0;
}

function stepState(index: number, currentStep: number): 'done' | 'now' | 'pending' {
	if (index < currentStep) return 'done';
	return index === currentStep ? 'now' : 'pending';
}

function beforeComparisonKey(
	comment: CompareCommentInput,
	rightKind: 'app' | 'prototype'
): CompareKey | null {
	if (rightKind === 'app') return comment.version ? `b:${comment.version}` : null;
	if (!comment.planId) return null;
	const prev = Math.max(1, (Number(comment.prototypeVersion) || 2) - 1);
	return `p:${comment.planId}:${prev}`;
}

function progressLabels(
	step: 0 | 1 | 2 | 3 | 4,
	rdy: string | null,
	ask: boolean
): readonly [string, string, string, string] {
	return [
		'Comment sent',
		step > 1 ? 'Session changed it' : 'Session is working',
		rdy ? `Version ${rdy} is ready` : 'New version ready',
		step === 4 || !ask ? 'Shown in Compare' : 'Waits for your OK'
	];
}

/** Compute 4-step Compare comment progress matching prototype `cvSteps`. */
export function computeCommentProgress(
	comment: CompareCommentInput | null | undefined,
	rightKind: 'app' | 'prototype',
	currentLeftKey: CompareKey
): CompareCommentProgress | null {
	if (!comment?.comparedWith) return null;
	const ask = Boolean(comment.waitingForOk);
	const rdy = comment.readyVersion ?? null;
	const n = progressStepCount(comment, rdy);
	const steps = progressLabels(n, rdy, ask).map(
		(label, i): CompareProgressStep => ({
			label,
			state: stepState(i, n),
			spinning: i === n && !ask
		})
	) as unknown as CompareCommentProgress['steps'];
	const bf = beforeComparisonKey(comment, rightKind);
	const compareBeforeKey = n === 4 && bf !== null && currentLeftKey !== bf ? bf : null;
	return { steps, currentStep: n, waitingForOk: ask, readyVersion: rdy, compareBeforeKey };
}
