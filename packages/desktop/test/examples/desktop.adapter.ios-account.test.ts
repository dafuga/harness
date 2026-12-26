import { readFileSync, rmSync } from 'node:fs';
import { afterEach } from 'vitest';
import { expect } from '../../../../test/verificationExpect';
import { recordExampleCases } from '../../../../test/support/recordExampleCases';
import {
	darwin,
	temporaryDirectories,
	nativeAccountResult
} from './desktop.adapter.ios-account.cases';

const projectPath = '/api/projects/11111111-1111-4111-8111-111111111111/snapshot';
const requestStateId = 'request-returns-project-answers-and-clears-a-401-session';

afterEach(() => {
	for (const directory of temporaryDirectories) rmSync(directory, { recursive: true, force: true });
	temporaryDirectories.clear();
});

darwin(
	'request returns project answers and clears a 401 session',
	() => {
		const result = nativeAccountResult('request', previewChecks()) as {
			success: { status: number; contentType: string; data: string };
			unauthorized: { status: number; contentType: string; data: string };
			afterUnauthorized: unknown;
		};
		expect(result.success).toEqual({
			status: 200,
			contentType: 'application/json',
			data: Buffer.from('{"ok":true}').toString('base64')
		});
		expect(result.unauthorized).toEqual({
			status: 401,
			contentType: 'application/json',
			data: Buffer.from('{"error":"session-required"}').toString('base64')
		});
		expect(result.afterUnauthorized).toEqual({ configured: true, state: 'signed-out' });
		recordExampleCases(
			{
				unitId: 'desktop.adapter.ios-account',
				symbol: 'request',
				state: requestStateId,
				evidence: 'examples-cases',
				file: `${requestStateId}.json`
			},
			[
				{
					name: 'read a project snapshot and handle the expired session',
					input: { method: 'GET', path: projectPath },
					output: result
				}
			]
		);
	},
	20_000
);

function extractPreviewPlugin() {
	const source = readFileSync(
		new URL('../../ios/App/App/Account/HarnessAccountPlugin.swift', import.meta.url),
		'utf8'
	);
	const portion = (from: string, to: string) =>
		source.slice(source.indexOf(from), source.indexOf(to));
	return [
		portion('static let sharedSession', 'private static var hubOrigin'),
		portion('static func storedSubject', 'private var session:'),
		portion('struct PreviewVault', 'func previewStatus')
	]
		.join('\n')
		.replaceAll('#if DEBUG && targetEnvironment(simulator)', '#if true')
		.replaceAll('HubAccountKeychain().load()', 'forbiddenRead()')
		.replace(
			'vault: PreviewVault()',
			'vault: PreviewVault(), transport: FakeAccountHub("request")'
		);
}

// Compile the plugin's actual simulator branches without UIKit. Substitute only
// launch inputs, network and remote teardown. A Keychain read must fail the test.
function previewChecks() {
	const plugin = extractPreviewPlugin();
	return String.raw`
enum TrackerRefresh {
	static let session = TrackerRefreshProbe()
}
final class TrackerRefreshProbe {
	var ends = 0
	func endAccount() { ends += 1 }
}
enum Plugin {
	static let previewLaunch = true
	static let hubOrigin: URL? = origin
	static func forbiddenRead() -> HubAccountCredential? { fatalError("Keychain fallback") }
	${plugin}
}
let preview = Plugin.sharedSession
preview.now = { fixedNow }
func signIn(_ id: String) {
	preview.queue.sync {
		preview.credential = HubAccountCredential(origin: origin.absoluteString, subject: id,
			name: "Alex", email: "alex@example.invalid", token: token, expiresAt: fixedNow.addingTimeInterval(60))
	}
}
precondition(Plugin.storedSubject() == nil)
signIn(actorId)
precondition(Plugin.storedSubject() == actorId, "missing preview pairing actor")
_ = projectReply(preview)
_ = projectReply(preview)
precondition(Plugin.storedSubject() == nil && TrackerRefresh.session.ends == 1)
signIn("second")
precondition(Plugin.storedSubject() == "second")
_ = awaitValue { preview.disconnect($0) }
precondition(Plugin.storedSubject() == nil && TrackerRefresh.session.ends == 2)
signIn(actorId)
preview.queue.sync { preview.credential?.origin = "https://wrong.invalid" }
precondition(Plugin.storedSubject() == nil)
signIn(actorId)
preview.queue.sync { preview.now = { fixedNow.addingTimeInterval(60) } }
precondition(Plugin.storedSubject() == nil && TrackerRefresh.session.ends == 4)
`;
}
