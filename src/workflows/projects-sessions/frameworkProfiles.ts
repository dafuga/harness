// @harness-uid u_mrxopsqh35
import { access } from 'node:fs/promises';
import { join } from 'node:path';
import { fail } from '../../core/development-tooling/errors';
import {
	sveltekitFrameworkInstructions,
	sveltekitInstructionLines
} from '../../guides/projects-sessions/sveltekitInstructions';
import { scaffoldDetails, scaffoldKinds } from '../../templates/scaffoldTypes';
import { detectProjectKind } from './generate-code/project';
import type {
	FrameworkDetectionRefusal,
	FrameworkDetectionResult,
	FrameworkProfile
} from './frameworkProfiles.types';

const rustTrackedIssueUrl = 'https://github.com/dafuga/harness/issues/1251';

const sveltekitAppOnlyKinds = scaffoldKinds.filter(
	(kind) => scaffoldDetails[kind].appOnly && !scaffoldDetails[kind].gameOnly
);

const sveltekitSupportedKinds = scaffoldKinds.filter((kind) => !scaffoldDetails[kind].gameOnly);

/** Active SvelteKit framework profile combining project detection, scaffolds and session instructions. */
export const sveltekitProfile: FrameworkProfile = {
	id: 'sveltekit',
	name: 'SvelteKit',
	detectionSummary:
		'Reuses detectProjectKind (package.json harness.kind="app", svelte.config.js, @sveltejs/kit dependency, or svelte-kit check script).',
	detect: async (root: string): Promise<boolean> => (await detectProjectKind(root)) === 'app',
	scaffold: {
		projectKind: 'app',
		projectTemplateCommand: 'harness new <name> --kind app',
		projectTemplateModule: 'src/templates/projects-sessions/project.ts',
		appOnlyKinds: sveltekitAppOnlyKinds,
		supportedKinds: sveltekitSupportedKinds
	},
	instructionsFile: 'src/guides/projects-sessions/sveltekitInstructions.ts',
	instructions: sveltekitFrameworkInstructions,
	instructionRules: sveltekitInstructionLines
};

/** Registered framework profiles supported by Harness. */
export const frameworkProfiles: readonly FrameworkProfile[] = [sveltekitProfile];

/** Return the ordered list of supported framework profile IDs. */
export function supportedFrameworkIds(
	profiles: readonly FrameworkProfile[] = frameworkProfiles
): string[] {
	return profiles.map((profile) => profile.id);
}

/** Look up a registered framework profile by its case-insensitive ID. */
export function findFrameworkProfile(
	id: string,
	profiles: readonly FrameworkProfile[] = frameworkProfiles
): FrameworkProfile | undefined {
	const key = id.trim().toLowerCase();
	return profiles.find((profile) => profile.id.toLowerCase() === key);
}

/** Detect the active framework profile for a project root, or return a one-line refusal. */
export async function detectFrameworkProfile(
	root: string,
	profiles: readonly FrameworkProfile[] = frameworkProfiles
): Promise<FrameworkDetectionResult> {
	for (const profile of profiles) {
		if (await profile.detect(root)) {
			return { ok: true, profile };
		}
	}

	return buildUnsupportedStackRefusal(root, profiles);
}

/** Resolve the active framework profile for a project root or fail with a one-line refusal. */
export async function requireFrameworkProfile(
	root: string,
	profiles: readonly FrameworkProfile[] = frameworkProfiles
): Promise<FrameworkProfile> {
	const result = await detectFrameworkProfile(root, profiles);
	if (!result.ok) {
		fail(result.message);
	}
	return result.profile;
}

async function buildUnsupportedStackRefusal(
	root: string,
	profiles: readonly FrameworkProfile[]
): Promise<FrameworkDetectionRefusal> {
	const supported = supportedFrameworkIds(profiles).join(', ');
	if (await hasMarkerFile(root, 'Cargo.toml')) {
		return {
			ok: false,
			detectedStack: 'rust',
			trackedIssueUrl: rustTrackedIssueUrl,
			message: `Unsupported stack: Rust (Cargo.toml). Supported stacks: ${supported}. Tracked in ${rustTrackedIssueUrl} (#1251).`
		};
	}

	return {
		ok: false,
		message: `Unsupported stack. Supported stacks: ${supported}.`
	};
}

async function hasMarkerFile(root: string, filename: string): Promise<boolean> {
	try {
		await access(join(root, filename));
		return true;
	} catch {
		return false;
	}
}

export type {
	FrameworkDetectionMatch,
	FrameworkDetectionRefusal,
	FrameworkDetectionResult,
	FrameworkId,
	FrameworkProfile,
	FrameworkScaffold
} from './frameworkProfiles.types';
