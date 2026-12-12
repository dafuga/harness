// Reviewed application data. Any change to a routing source invalidates the grant.
// No application module is loaded by the factory.
const hub = 'packages/hub/src/';
const pages = 'packages/reports/src/components/projects-sessions/hub-home/';
const dashboard = pages + 'HubHomeDashboard.svelte';

export const navigationContracts = [
	{
		path: dashboard,
		// +page mounts HubHome. It selects the Needs you view or passes the page
		// query through initialPage to the workspace. The shell owns navigation.
		sources: {
			[dashboard]: '1a6f187dfe6bc3fdda58a83c8ab6c0d02ec930b7',
			[hub + 'routes/+page.svelte']: '717c8632f66a9f9251ba48820b4751c68441c61e',
			[hub + 'components/projects-sessions/HubHome.svelte']:
				'd641c39d2bb124ff95a0f99cd2ac7fe5406e1d61',
			[pages + 'HubHomeHeader.svelte']: 'c27895ebaf70893781ebfe527b96ad503e683846',
			[pages + 'HubPersonalWorkspace.svelte']: '03abc031b8db0a57e28f25e88e502321a1d285f2',
			[pages + 'hubPersonalWorkspaceNavigation.svelte.ts']:
				'a2380b03dc524c9ac4b9427688fab2229111652f',
			[pages + 'hubPersonalWorkspace.ts']: 'd5de1e0887e16dcfd26927f121c15176be046e92',
			[pages + 'HubPagesShell.svelte']: '71ebacbc32b935a7d06a583be6cb0660b0d08b85',
			[pages + 'hubPagesShell.types.ts']: '863d9b064b439fcc82e0f55e34357af4af9cf52b',
			[hub + 'routes/+layout.svelte']: '8e8b7653fc420ccce9ed7a5b9817d066d603c2dc',
			[hub + 'utils/networking-security/hubDockPage.ts']:
				'5c810b9d2ba43943b6b67dfd8aa45dd89cabd748',
			[hub + 'components/projects-sessions/HubAgentDock.svelte']:
				'7c49b538f28fcab1f2582e17fdc3ff8c1e5ceeaa',
			[pages + 'HubDock.svelte']: '4d279922dae8a109f53a84ce447389f4ef987b44'
		},
		links: [
			{ label: 'Open inbox', href: '/?view=needs-you' },
			{ label: 'View task', href: '/?page=tasks' },
			{ label: 'View tasks', href: '/?page=tasks' },
			{ label: 'View agents', href: '/?page=agents' }
		],
		shellControls: [
			'Home page title',
			'Work and Personal scope switch',
			'page navigation',
			'Chief of Staff chat dock'
		]
	}
] as const;
