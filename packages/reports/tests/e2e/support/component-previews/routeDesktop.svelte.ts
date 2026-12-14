import { setContext } from 'svelte';
import { allStatesSnapshot } from '../projectOverviewFixture';
import { exampleDocument } from '../../../../../game/src/index';
import type { DesktopBridge } from '../../../../../desktop/src/models/DesktopBridge.types';
import type { ProjectSnapshot } from '../../../../../desktop/src/models/development-tooling/Desktop.types';
import { nativeAccountContext } from '../../../../../desktop/src/models/development-tooling/Environment.types';
import type {
	Environment,
	EnvironmentHost,
	NativeAccountContext
} from '../../../../../desktop/src/models/development-tooling/Environment.types';
import type { DesktopData } from './desktopData.svelte';
import { desktopData } from './sealedData';
import { designPreviewPage } from './designCanvasPreviews';
import { openRoute, page } from './router.svelte';
import { catalogDesktopHome } from './hubHomeCatalogData';
import { previewTracker } from './remote.svelte';
import type { PreviewProps } from './shared';
const project = encodeURIComponent(desktopData.project.id);
/** The tip of the orders branch at Pages, where the workspace opens; then under its project. */
const tip = `/harness/branch/${encodeURIComponent(desktopData.branch)}/pages`;
const workspace = `/projects/${project}${tip}`;

/** Supply the same signed-in environment as the Desktop layout to its isolated routes. */
export function provideDesktopPreviewEnvironment(id: string): Environment | undefined {
	if (!id.startsWith('desktop.page.')) return undefined;
	const environment: Environment =
		id === 'desktop.page.tracker'
			? { kind: 'capacitor', bridge: undefined, local: false, tracker: previewTracker }
			: { kind: 'electron', bridge: (window as Window & EnvironmentHost).harness, local: true };
	setContext<NativeAccountContext>(nativeAccountContext, {
		environment,
		signedIn: true,
		accountName: 'Ada Morgan',
		accountId: 'preview-ada',
		signOut: () => {}
	});
	return environment;
}
/** The SvelteKit route a Desktop page module is served under, and the address it is opened at. */
export const desktopRoutes: Record<string, { route: string; path: string }> = {
	// No project is chosen yet: the signed-in Home lists the one the bridge remembers.
	'desktop.page.root': { route: '/', path: '/' },
	'desktop.page.projects': { route: '/projects', path: '/projects' },
	'desktop.page.designs': {
		route: '/designs',
		path: `/designs?projectId=${project}&from=${encodeURIComponent(workspace)}`
	},
	// An address that names no project; once read, the workspace names the project it shows.
	'desktop.page.harness-path': { route: '/harness/[...path]', path: tip },
	'desktop.page.projects-project-id-harness-path': {
		route: '/projects/[projectId]/harness/[...path]',
		path: workspace
	},
	// Opened from the workspace, as its settings link opens it, so its back link returns there.
	'desktop.page.settings': {
		route: '/settings',
		path: `/settings?from=${encodeURIComponent(workspace)}`
	},
	// The built-in demonstration is a real game state, without pretending Orders is a game project.
	'desktop.page.game': { route: '/game', path: '/game' }
};
/**
 * SYNTHETIC `window.harness`, where the Electron preload exposes it: the typed preview bridge over
 * the sealed orders history, answering for its one project at its branch tip. Nothing behind it
 * reads a file, a folder, a model or a device; what would create or save anything is refused.
 */
function routeBridge(desktop: DesktopData): DesktopBridge {
	const shown: ProjectSnapshot = {
		...desktop.workspace.snapshot!,
		capabilities: desktop.workspace.capabilities
	};
	const { id = '', name, root } = shown.project;
	// Like the main process: an operation for another project is refused, as is another commit.
	const own = (input: { projectId?: string; commit?: string | null }) => {
		if (input.projectId !== undefined && input.projectId !== id)
			throw new Error('The requested project is not selected.');
		if (input.commit && input.commit !== shown.revision.tip)
			throw new Error('The preview bridge holds the branch tip only.');
		return shown;
	};
	return {
		...desktop.bridge,
		homeSnapshot: async () => catalogDesktopHome,
		projectOverview: async () => allStatesSnapshot(),
		designCanvases: async () => designPreviewPage,
		listProjects: async () => [{ id, name, kind: 'local', root }],
		selectProject: async (input) => own(input),
		snapshot: async (input) => own(input),
		// The folder chooser is closed without choosing one.
		openProject: async () => null,
		gameCreate: async () => {
			throw new Error('Preview fixtures cannot create projects.');
		},
		// The example game of the game package, read as this project's game views.
		gameRead: async (input) => {
			own(input);
			return { document: exampleDocument('2d'), revision: 'a'.repeat(64) };
		},
		gameSave: async () => {
			throw new Error('Preview fixtures cannot save games.');
		}
	};
}
/**
 * Opens a Desktop page module at its address. Its bridge is installed before it mounts, as the
 * preload installs it, and `restore` gives the document back what it held before.
 */
export function desktopRoute(id: string, desktop: DesktopData) {
	const preview = desktopRoutes[id];
	if (!preview) return undefined;
	openRoute(preview.route, preview.path);
	const host = window as Window & EnvironmentHost;
	const held = { had: 'harness' in host, bridge: host.harness };
	const environment = document.documentElement.dataset.environment;
	host.harness = routeBridge(desktop);
	// None of these routes loads data or posts a form: SvelteKit gives them their params alone.
	const props: PreviewProps = { data: {}, form: null, params: { ...page.params } };
	return {
		props,
		restore: () => {
			if (held.had) host.harness = held.bridge;
			else delete host.harness;
			// The workspace says which runtime it found on the document; that is taken back too.
			if (environment === undefined) delete document.documentElement.dataset.environment;
			else document.documentElement.dataset.environment = environment;
		}
	};
}
