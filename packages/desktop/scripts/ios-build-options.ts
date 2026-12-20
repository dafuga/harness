// @harness-uid u_ohta5yagly
import type { IosBuildPlan } from './ios-build-options.types';
import { fileURLToPath } from 'node:url';
import { canonicalHubOrigin } from './build-main';

const known = ['--sync', '--fixture', '--release', '--hub-origin'];
export const fixtureNeedsDebug =
	'A fixture build is a Debug build: --fixture cannot be combined with --release. A Release product never accepts a local relay.';
export const hubOriginNeedsDebug =
	'A Hub origin pin is an isolated Debug parity build: --hub-origin cannot be combined with --release. Release pins the production Hub.';
/** The production origin a Release build pins; a parity pin must never name it. */
export const productionHubOrigin = 'https://dafuga-harness.pages.dev';

/**
 * Reads the command line of the simulator build. It is decided here, before anything is built,
 * that a test fixture can only be a Debug product and that an unknown option is not ignored.
 * `--hub-origin <url>` pins an approved isolated origin into a Debug parity build; the
 * production origin, a non-canonical origin and a Release combination are all refused here.
 */
function pinnedHubOrigin(value: string | undefined): string | null | { error: string } {
	if (!value) return null;
	if (value === productionHubOrigin)
		return {
			error:
				'--hub-origin must be an isolated nonproduction origin, not the production Hub. Production parity pins are refused.'
		};
	try {
		return canonicalHubOrigin(value);
	} catch {
		return {
			error:
				'--hub-origin must be the exact https origin of an isolated Hub: no path, userinfo, query, fragment, default port or uppercase host, and no loopback, private or single-label host.'
		};
	}
}

function parseHubOriginOption(
	args: string[]
): { error: string } | { hubOrigin: string | undefined; rest: string[] } {
	const pin = args.indexOf('--hub-origin');
	const hubOrigin = pin >= 0 ? args[pin + 1] : undefined;
	const rest = pin >= 0 ? args.filter((_, i) => i !== pin && i !== pin + 1) : [...args];
	const unknown = rest.find((item) => !known.includes(item) || item === '--hub-origin');
	if (unknown) return { error: `Unknown option ${unknown}. Known: ${known.join(', ')}.` };
	if (pin >= 0 && (!hubOrigin || hubOrigin.startsWith('--')))
		return { error: '--hub-origin needs a value: the exact isolated Hub HTTPS origin.' };
	return { hubOrigin, rest };
}

export function iosBuildPlan(args: string[]): IosBuildPlan | { error: string } {
	const parsed = parseHubOriginOption(args);
	if ('error' in parsed) return parsed;
	const { hubOrigin, rest } = parsed;
	const fixture = rest.includes('--fixture'),
		release = rest.includes('--release');
	if (fixture && release) return { error: fixtureNeedsDebug };
	if (hubOrigin && release) return { error: hubOriginNeedsDebug };
	const pinned = pinnedHubOrigin(hubOrigin);
	if (pinned && typeof pinned === 'object') return pinned;
	return {
		configuration: release ? 'Release' : 'Debug',
		fixture,
		sync: rest.includes('--sync'),
		hubOrigin: pinned
	};
}

/**
 * Signing of every simulator product: ad hoc, "to run locally". No team, no account, no
 * certificate and no provisioning profile is named or used; a device build needs all of them and
 * is not made here. Without a signature the simulator's Keychain refuses to keep a pairing.
 *
 * The identity the simulator gives the app comes from entitlements that are linked into the
 * executable. Left to itself, Xcode writes them and puts a team of whatever account is signed in
 * to it in front of the app's identifier, also when no team is named. So the build names its own
 * entitlements, the app's identifier alone, and lets Xcode add none.
 */
export const simulatorEntitlements = fileURLToPath(
	new URL('../ios/App/Simulator.entitlements', import.meta.url)
);
export const simulatorSigning = [
	'CODE_SIGN_IDENTITY=-',
	'CODE_SIGNING_REQUIRED=NO',
	'DEVELOPMENT_TEAM=',
	'CODE_SIGN_INJECT_BASE_ENTITLEMENTS=NO',
	`CODE_SIGN_ENTITLEMENTS=${simulatorEntitlements}`
];

export type { IosBuildPlan } from './ios-build-options.types';
