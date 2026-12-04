import { catalogHome, catalogPush, isHubHomePreview } from './hubHomeCatalogData';
import { designPreviewPage, hubDesignCases } from './designCanvasPreviews';
import { children, done, stamp, text } from './shared';
import type { PreviewCases } from './shared';
import { desktopData } from './sealedData';
import { workspacePath } from '../../../../../desktop/src/utils/projects-sessions/workspaceRoute';
import type { ProjectSnapshot } from '../../../../../desktop/src/models/development-tooling/Desktop.types';
const actor = { id: 'preview-person', name: 'Ada Morgan', email: 'ada@example.invalid' };
const project = {
	id: 'preview-project',
	name: 'Northstar Store',
	role: 'owner',
	sourceRepository: { owner: 'preview', name: 'example', fullName: 'preview/example' },
	createdAt: stamp
};
const signedInDevices = {
	currentDeviceId: 'preview-mac',
	devices: [
		{ id: 'preview-mac', name: 'MacBook Pro', lastSeenAt: stamp },
		{ id: 'preview-phone', name: 'iPhone', lastSeenAt: stamp }
	]
};
const linkedComputers = {
	computers: [
		{ hostId: 'a'.repeat(40), name: 'Desk Mac', online: true },
		{ hostId: 'b'.repeat(40), name: 'Studio Mac', online: false }
	]
};
const proof = { email: actor.email, sent: true, expiresAt: '2026-10-20T10:10:05Z' };
/** `shown` is the desktop previews' project, which the web workspace reads through the hub API. */
export function hubPreview(id: string, shown: ProjectSnapshot) {
	const session = $state({
		actor,
		busy: false,
		error: '',
		status: { configured: true, actor, clientId: 'preview' },
		emailProof: id === 'hub.component.login-panel' ? proof : null,
		check: done,
		signOut: done,
		sendEmailCode: done,
		verifyEmail: done,
		challenge: async () => ({ nonce: 'preview', csrf: 'preview' }),
		signIn: done
	});
	const projects = {
		github: async () => ({ configured: true, connected: true, login: 'ada-example' }),
		repositories: async () => ({
			repositories: [{ id: 1, owner: 'preview', name: 'example', private: true }],
			truncated: false
		}),
		get: async () => project,
		list: async () => [project],
		members: async () => [
			{ actorId: actor.id, name: actor.name, email: actor.email, role: 'owner' }
		],
		create: async () => project,
		invite: done,
		accept: done
	};
	const hosted = hostedWorkspace(shown);
	// Any other read is answered as the pending sign-in request of a desktop app.
	const request = { resource: { kind: 'project', projectId: project.id }, status: 'pending' };
	const api = {
		get: async (path: string) => {
			if (path === '/api/account/devices') return signedInDevices;
			if (path === '/api/remote/hosts') return linkedComputers;
			if (path === '/api/hub-home') return catalogHome;
			if (path === '/api/push') return catalogPush;
			if (path.endsWith('/designs')) return designPreviewPage;
			if (path === `/api/projects/${project.id}/snapshot`) return hostedSnapshot(shown);
			return hosted.read(path) ?? request;
		},
		send: async () => ({ resource: `project:${project.id}`, status: 'pending' }),
		bytes: hosted.bytes
	};

	return {
		context: { session, projects, api },
		cases: isHubHomePreview(id) ? { [id]: {} } : hubCases(),
		addresses: hosted.addresses,
		project
	};
}

const hubNavigation = [
	{ label: 'Home', href: '/', active: true },
	{ label: 'Tasks', href: '/tracker-overview', count: '3', tone: 'error' },
	{ label: 'Reminders', href: '/tracker-overview', count: '2', tone: 'primary' },
	{ label: 'Agents', href: '/devices' }
];
const childContent = text('<p>Child content</p>');
const blockersFilterPreview = {
	groupLabel: 'Blocker type',
	filters: ['All', 'Decision', 'Cost', 'Access', 'Waiting', 'Person', 'Technical'].map((label) => ({
		label,
		selected: label === 'All'
	}))
};
const pageHeaderToolbarPreview = {
	title: 'Requests',
	leading: text('<button type="button">Done</button>'),
	actions: text('<button type="button" aria-label="Refresh requests">Refresh</button>')
};

function hubWorkCases(): PreviewCases {
	return {
		'hub.component.planning-collaboration-hub-blockers-blocker-type-filter': blockersFilterPreview,
		'hub.component.shared-primitives-add-button': { label: 'New task' },
		'hub.component.shared-primitives-close-icon-button': { label: 'Close' },
		'hub.component.shared-primitives-column-heading': { label: 'Needs you', count: '3' },
		'hub.component.shared-primitives-dialog-frame': {
			title: 'Scheduled tasks',
			summary: '6 upcoming · 5 routines',
			scheduleLabel: 'Schedule',
			closeLabel: 'Close',
			children: childContent
		},
		'hub.component.shared-primitives-filter-option-button': { label: 'All', selected: true },
		'hub.component.shared-primitives-page-header': {
			title: 'Scheduled tasks',
			subtitle: '6 upcoming · 5 routines'
		},
		'hub.component.shared-primitives-page-header-toolbar': pageHeaderToolbarPreview,
		'hub.component.shared-primitives-phone-tab-bar': {
			items: [...hubNavigation, { label: 'More' }]
		},
		'hub.component.shared-primitives-schedule-button': { label: 'Schedule' },
		'hub.component.shared-primitives-sidebar': {
			brand: 'Harness Hub',
			items: [
				...hubNavigation,
				{ label: 'Projects', href: '/projects' },
				{ label: 'Scheduled', href: '/tracker-overview' },
				{ label: 'Plans', href: '/projects' }
			],
			settings: { label: 'Settings', href: '/settings' },
			children: childContent
		},
		'hub.component.shared-primitives-status-tag': { text: 'Needs you' },
		'hub.component.shared-primitives-task-list-item': {
			title: 'Ship the Delta importer',
			stateLabel: 'Needs you',
			project: 'Delta',
			askLabel: 'A subsession asks:',
			question: '14 rows on staging have no customer. Skip them or stop the import?',
			subsessionsLabel: '4 subsessions'
		},
		'hub.component.shared-primitives-toggle-switch': { checked: false },
		'hub.component.shared-primitives-topic-and-age-pair': {
			topic: 'Atlas · release',
			age: '12 min ago'
		}
	};
}

function hubCases(): PreviewCases {
	return {
		'hub.component.account-menu': { projectId: project.id },
		...hubDesignCases(project.id),
		'hub.component.accounts-access-linked-computers': {},
		'hub.component.email-proof-panel': { proof },
		'hub.component.hosted-workspace': {},
		'hub.component.hub-frame': { children },
		'hub.component.invitation-form': { projectId: project.id },
		'hub.component.invite-accept': { projectId: project.id, invitationId: 'preview-invitation' },
		'hub.component.login-panel': {},
		'hub.component.members-panel': { projectId: project.id },
		'hub.component.native-approval': { handoffId: 'preview-request' },
		'hub.component.project-create': { created: done },
		'hub.component.project-list': { projects: [project] },
		'hub.component.public-site-home-page': {},
		'hub.component.public-site-home-hero': { download: '#download' },
		'hub.component.public-site-home-download': {
			mac: '/downloads/Harness-mac-arm64.zip',
			ios: null
		},
		'hub.component.public-site-home-features': {},
		'hub.component.public-site-home-steps': {},
		...hubWorkCases()
	};
}

/**
 * The hub API of the web workspace over that project, answered as the hub projection answers
 * its owner: shared, read-only and open to comments. The workspace opens what its address names.
 */
function hostedWorkspace(shown: ProjectSnapshot) {
	const projectId = shown.project.id!;
	const at = `/api/projects/${encodeURIComponent(projectId)}`;
	const reads: Record<string, () => unknown> = {
		'/api/projects': () => [{ ...project, id: projectId, name: shown.project.name }],
		[`${at}/snapshot`]: () => hostedSnapshot(shown)
	};
	const address = workspacePath({ projectId, branch: shown.revision.branch, category: 'pages' });
	return {
		read: (path: string) => reads[path]?.(),
		// The committed design of the orders page: the one image its card on Pages shows.
		bytes: async (path: string) => {
			if (path !== `${at}/image`) throw new Error(`No preview image is served at ${path}`);
			return new Uint8Array(desktopData.design);
		},
		addresses: { 'hub.component.hosted-workspace': address }
	};
}

/** A snapshot as the hub serves it: no local folder, and nothing an agent could write. */
function hostedSnapshot(shown: ProjectSnapshot): ProjectSnapshot {
	return {
		...shown,
		project: { id: shown.project.id, name: shown.project.name, root: '' },
		writable: false,
		capabilities: {
			comments: true,
			agents: false,
			planning: false,
			approval: false,
			source: 'github'
		},
		cache: { identity: desktopData.identity, status: 'fresh', publication: 'remote' }
	};
}
