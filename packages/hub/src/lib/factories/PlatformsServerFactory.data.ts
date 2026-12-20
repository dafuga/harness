import type { PlatformCodeEvidence } from './PlatformsServerFactory.types';

/**
 * Verified Harness platform and adapter evidence from repository source code.
 * Release versions, builds, and dates are populated only from real release data.
 */
export const HARNESS_PLATFORM_EVIDENCE: readonly PlatformCodeEvidence[] = [
	{
		id: 'ios',
		name: 'iOS',
		description:
			'The iPhone app. A native shell around the same pages, with its own Vault, account and connection to your computers.',
		technology: 'Capacitor',
		path: 'packages/desktop/ios',
		configured: true,
		adapters: [
			{
				id: 'CapacitorEnvironmentAdapter',
				name: 'iPhone environment',
				description: 'Tells the shared pages what this iPhone can do.',
				path: 'packages/desktop/src/lib/verification-evidence/select-environment/CapacitorEnvironmentAdapter.ts'
			},
			{
				id: 'HarnessVaultPlugin',
				name: 'iPhone Vault',
				description:
					'Opens the native Vault. The page only learns how many requests wait, never what is in them.',
				path: 'packages/desktop/ios/App/App/Vault/App/HarnessVaultPlugin.swift'
			},
			{
				id: 'HarnessRemotePlugin',
				name: 'iPhone connection',
				description: 'Connects the phone to a computer. The keys stay on the native side.',
				path: 'packages/desktop/ios/App/App/Remote/HarnessRemotePlugin.swift'
			},
			{
				id: 'HarnessAccountPlugin',
				name: 'iPhone account',
				description: 'Signs in to the Hub on the phone. The page only sees a public status.',
				path: 'packages/desktop/ios/App/App/Account/HarnessAccountPlugin.swift'
			}
		]
	},
	{
		id: 'macos',
		name: 'macOS',
		description:
			'The Mac app. The same pages, plus what only a computer can do: start agents and read local projects.',
		technology: 'Electron',
		path: 'packages/desktop',
		configured: true,
		adapters: [
			{
				id: 'ElectronEnvironmentAdapter',
				name: 'Mac environment',
				description: 'Tells the shared pages what this Mac can do.',
				path: 'packages/desktop/src/lib/verification-evidence/select-environment/ElectronEnvironmentAdapter.ts'
			},
			{
				id: 'DesktopBridge',
				name: 'Mac bridge',
				description: 'What the Mac app gives a page. Without it, a page is only a preview.',
				path: 'packages/desktop/src/lib/development-tooling/desktop-bridge/desktopBridge.ts'
			},
			{
				id: 'RemoteHostStoreAdapter',
				name: 'Computer keys',
				description: 'Keeps the keys of this computer and its approved devices, sealed by the Mac.',
				path: 'packages/desktop/src/adapters/networking-security/RemoteHostStoreAdapter.ts'
			},
			{
				id: 'ClaudeCliAdapter',
				name: 'Claude sessions',
				description: 'Starts and follows Claude on this computer.',
				path: 'packages/desktop/src/adapters/agents-providers/claude-cli-adapter/ClaudeCliAdapter.ts'
			},
			{
				id: 'CodexAppServerAdapter',
				name: 'Codex sessions',
				description: 'Starts and follows Codex on this computer.',
				path: 'packages/desktop/src/adapters/agents-providers/codex-app-server-adapter/CodexAppServerAdapter.ts'
			},
			{
				id: 'CloudflareDeployAdapter',
				name: 'Cloudflare deploys',
				description: 'Puts a build on Cloudflare from this computer.',
				path: 'packages/desktop/src/adapters/development-tooling/CloudflareDeployAdapter.ts'
			}
		]
	},
	{
		id: 'web',
		name: 'Web',
		description: 'The Hub in a browser, on any computer or phone.',
		technology: 'SvelteKit on Cloudflare Pages',
		path: 'packages/hub',
		configured: true,
		adapters: [
			{
				id: 'D1AuthStoreAdapter',
				name: 'Sign-in store',
				description: 'Keeps sign-ins in the Cloudflare database.',
				path: 'packages/hub/src/routes/api/[...path]/d1-auth-store-adapter/D1AuthStoreAdapter.ts'
			},
			{
				id: 'GithubApiAdapter',
				name: 'GitHub',
				description: 'Reads projects from GitHub for the web Hub.',
				path: 'packages/hub/src/lib/verification-evidence/server/auth/GithubApiAdapter.ts'
			},
			{
				id: 'ResendEmailAdapter',
				name: 'Sign-in email',
				description: 'Sends the sign-in emails.',
				path: 'packages/hub/src/lib/verification-evidence/server/auth/ResendEmailAdapter.ts'
			}
		]
	},
	{
		id: 'worker',
		name: 'Cloudflare Worker',
		description:
			'Connects everything: the relay between your devices and computers, sealed sync, the API and the tracker hub.',
		technology: 'Workers and Durable Objects',
		path: 'packages/relay and packages/tracker-hub',
		configured: true,
		adapters: [
			{
				id: 'RemoteHostObject',
				name: 'Relay for one computer',
				description: 'Keeps a computer, its devices and its open connections together.',
				path: 'packages/relay/src/index.ts'
			},
			{
				id: 'AccountSyncObject',
				name: 'Sync for one account',
				description: 'Passes on sealed changes between your devices. It cannot open them.',
				path: 'packages/relay/src/lib/networking-security/sync/AccountSyncObject.ts'
			},
			{
				id: 'TrackerHubObject',
				name: 'Tracker hub',
				description: 'The one place that keeps tasks and their order.',
				path: 'packages/tracker-hub/src/index.ts'
			}
		]
	},
	{
		id: 'cli',
		name: 'Command line',
		description:
			'The commands that agents and you run on each computer: tracker, and the build tools.',
		technology: 'Node',
		path: 'scripts and packages/e2e-gate',
		configured: true,
		adapters: []
	},
	{
		id: 'android',
		name: 'Android',
		description:
			'Not set up. The pages would be the same as on iOS. It needs its own adapters for the Vault, the account and the connection.',
		technology: 'Capacitor, when it is added',
		path: 'Nothing yet',
		configured: false,
		adapters: []
	}
];
