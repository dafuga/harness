import { expect, test } from 'vitest';
import {
	fixtureNeedsDebug,
	hubOriginNeedsDebug,
	iosBuildPlan,
	productionHubOrigin,
	simulatorSigning
} from '../scripts/ios-build-options';

test('a normal build is Debug or Release, never a fixture, and is signed without a team', () => {
	const plain = { fixture: false, hubOrigin: null };
	expect(iosBuildPlan([])).toEqual({ configuration: 'Debug', ...plain, sync: false });
	expect(iosBuildPlan(['--release', '--sync'])).toEqual({
		configuration: 'Release',
		...plain,
		sync: true
	});
	expect(simulatorSigning).toContain('CODE_SIGN_IDENTITY=-');
	expect(simulatorSigning).toContain('DEVELOPMENT_TEAM=');
	expect(simulatorSigning.join(' ')).not.toMatch(/CODE_SIGNING_ALLOWED=NO|PROVISIONING/);
});

test('a fixture build is refused for Release before anything is built', () => {
	expect(iosBuildPlan(['--fixture'])).toEqual({
		configuration: 'Debug',
		fixture: true,
		sync: false,
		hubOrigin: null
	});
	// The QR scan fixture went with QR pairing, so its option is now an unknown one.
	expect(iosBuildPlan(['--scan-fixture'])).toHaveProperty('error');
	expect(iosBuildPlan(['--fixture', '--release'])).toEqual({ error: fixtureNeedsDebug });
	expect(iosBuildPlan(['--release', '--sync', '--fixture'])).toEqual({ error: fixtureNeedsDebug });
});

test('an isolated --hub-origin pins a Debug parity build and refuses Release and production', () => {
	const origin = 'https://proof-0zrebk.dafuga-harness.pages.dev';
	expect(iosBuildPlan(['--hub-origin', origin])).toEqual({
		configuration: 'Debug',
		fixture: false,
		sync: false,
		hubOrigin: origin
	});
	expect(iosBuildPlan(['--release', '--hub-origin', origin])).toEqual({
		error: hubOriginNeedsDebug
	});
	expect(iosBuildPlan(['--hub-origin', productionHubOrigin])).toHaveProperty('error');
	expect(iosBuildPlan(['--hub-origin', 'https://dafuga-harness.pages.dev'])).toHaveProperty(
		'error'
	);
	expect(iosBuildPlan(['--hub-origin'])).toHaveProperty('error');
	expect(iosBuildPlan(['--hub-origin', 'http://hub.example.invalid'])).toHaveProperty('error');
});

test('an option that is not known is refused, not ignored', () => {
	expect(iosBuildPlan(['--fixtures'])).toHaveProperty('error');
	expect(iosBuildPlan(['--configuration=Release'])).toHaveProperty('error');
});
