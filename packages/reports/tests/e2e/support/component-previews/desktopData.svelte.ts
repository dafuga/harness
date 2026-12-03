import { createWorkspaceStore } from '../../../../../desktop/src/lib/stores/projects-sessions/workspace.svelte';
import { createEntityEvidenceStore } from '../../../../../desktop/src/lib/stores/explorer-ui/entityEvidence.svelte';
import { entityBehavior } from '../../../../src/utils/explorer-ui/entityBehavior';
import { galleryItems, screenOptions } from '../../../../src/utils/explorer-ui/entityScreens';
import type { DesktopBridge } from '../../../../../desktop/src/models/DesktopBridge.types';
import type { EntityDetail } from '../../../../../desktop/src/models/development-tooling/Desktop.types';
import { ids } from './explorerData';
import { desktopFixtureCommits as commits } from './desktopFixtureCommits';
import { stamp } from './shared';
import { desktopData, desktopProject as project } from './desktopFixtureData';
import { deploymentBridge } from './deployments';
export const providers = [
	{
		id: 'codex',
		label: 'Codex',
		available: true,
		reason: null,
		version: 'fixture',
		imageGeneration: true,
		models: [
			{
				id: 'preview-model',
				label: 'GPT 6.1 Sol',
				efforts: ['high', 'xhigh'],
				defaultEffort: 'high',
				isDefault: true
			}
		]
	}
];
const message = {
	id: 'preview-message',
	at: stamp,
	author: 'user',
	text: 'Review the component states.',
	mode: null,
	provider: null,
	model: null,
	version: null,
	imageSha256: null
};
const hosted = {
	configured: true,
	state: 'signed-in',
	actor: { id: 'preview-person', name: 'Ada Morgan', email: 'ada@example.invalid' },
	handoff: null
};
function ordersEntity(id: string): EntityDetail {
	const orders = desktopData.entities.find((e) => e.id === ids.page)! as unknown as EntityDetail;
	if (id !== 'desktop.component.entity-view') return orders;
	return {
		...orders,
		verification: 'verified',
		verificationNote: 'The recorded checks passed for this revision.'
	};
}

export function createDesktopData(id: string) {
	const workspace = createWorkspaceStore();
	const entity = ordersEntity(id);
	const bridge = desktopBridge(entity);
	configureWorkspace(workspace, entity, bridge, id);
	const visualEntity = desktopData.entities.find(
		(e) => e.id === ids.card
	)! as unknown as EntityDetail;
	const filterEntity = desktopData.entities.find(
		(e) => e.id === ids.filter
	)! as unknown as EntityDetail;
	const result = desktopData.results[`${ids.filter}|current|${commits.tip}`];
	const visual = desktopData.results[`${ids.card}|current|${commits.tip}`];
	const evidence = evidenceOf(ids.filter, bridge);
	const visualEvidence = evidenceOf(ids.card, bridge);
	const audioEvidence = evidenceOf(ids.search, bridge);
	const audioResult = desktopData.results[`${ids.search}|current|${commits.tip}`];
	return {
		workspace,
		// What the workspace reads; a Desktop route reads it as its synthetic `window.harness`.
		bridge,
		ready: Promise.all([whenReady(evidence), whenReady(visualEvidence), whenReady(audioEvidence)]),
		visualEntity,
		filterEntity,
		entity,
		result,
		visual,
		evidence,
		visualEvidence,
		audioResult,
		audioEvidence,
		shown: entityBehavior(result.behavior),
		cell: entityBehavior(result.behavior).groups[0].lines[0].after,
		options: screenOptions(visual.evidence.scenarios),
		item: galleryItems(visual.evidence).find((item) => item.phase !== 'before')!,
		design: entity.versions[0],
		thread: {
			id: 'preview-thread',
			pin: 1,
			version: 'v001',
			imageSha256: null,
			state: null,
			viewport: null,
			region: null,
			messageCount: 1
		},
		message,
		cleanup: () => {
			evidence.reset();
			visualEvidence.reset();
			audioEvidence.reset();
		}
	};
}
function desktopBridge(entity: EntityDetail): DesktopBridge {
	return {
		...deploymentBridge,
		providers: async () => providers,
		onRunEvent: () => () => {},
		onCacheStatus: () => () => {},
		projects: async () => [{ id: project.id, name: project.name, source: 'local' }],
		image: async () => new Uint8Array(desktopData.design),
		entity: async () => entity,
		messages: async () => [message],
		comments: async () => [],
		projectMessages: async () => [],
		source: async () => ({ text: 'export const preview = true;' }),
		hostedStatus: async () => hosted,
		connectHosted: async () => hosted,
		disconnectHosted: async () => ({ ...hosted, state: 'signed-out' }),
		evidence: async (input: Parameters<NonNullable<DesktopBridge['evidence']>>[0]) =>
			desktopData.results[`${input.entityId}|${input.mode}|${input.commit}`],
		artifact: async (input: Parameters<NonNullable<DesktopBridge['artifact']>>[0]) => {
			const key = desktopData.bindingFields
				.map((name) => input[name as keyof typeof input] ?? '')
				.join('|');
			const sha256 = desktopData.bindings[key];
			const kept = desktopData.bytes[sha256];
			if (!kept) throw new Error('Preview artifact is not bound to the selected result.');
			return { bytes: new Uint8Array(kept.data), mediaType: kept.mediaType, sha256 };
		}
	} as unknown as DesktopBridge;
}

function configureWorkspace(
	workspace: ReturnType<typeof createWorkspaceStore>,
	entity: EntityDetail,
	bridge: DesktopBridge,
	id: string
) {
	if (id === 'desktop.component.nav-bar')
		bridge.deploymentActivities = async () =>
			(await deploymentBridge.deploymentActivities!()).map((item) => ({
				...item,
				projectName: project.name
			}));
	workspace.bridge = bridge;
	workspace.snapshot = {
		project: { ...project },
		revision: { branch: desktopData.branch, commit: commits.tip, tip: commits.tip, atTip: true },
		branches: [{ name: desktopData.branch, tip: commits.tip, current: true }],
		commits: desktopData.commits,
		entities: previewEntities(id),
		writable: true
	};
	workspace.projects = [{ ...project, kind: 'local' }];
	workspace.capabilities = {
		agents: true,
		comments: true,
		planning: true,
		approval: true,
		source: 'local'
	};
	workspace.category = id === 'desktop.component.entity-view' ? entity.category : 'components';
	workspace.entity = id === 'desktop.component.entity-view' ? entity : null;
}

function previewEntities(id: string): EntityDetail[] {
	const entities = desktopData.entities as unknown as EntityDetail[];
	if (id !== 'desktop.component.catalog-view') return entities;
	const card = entities.find((entity) => entity.id === ids.card)!;
	return [
		{
			...card,
			verification: 'verified',
			verificationNote: 'The recorded checks passed for this revision.',
			thumbnail: {
				source: 'recorded',
				scenario: 'order-card',
				state: 'default',
				viewport: 'desktop'
			}
		}
	];
}

function evidenceOf(entityId: string, bridge: DesktopBridge) {
	const evidence = createEntityEvidenceStore();
	evidence.show(bridge, {
		scope: {
			entityId,
			commit: commits.tip,
			branch: desktopData.branch,
			mode: 'current',
			projectId: desktopData.project.id
		},
		planned: false,
		stamp: 'preview'
	});
	return evidence;
}

export async function whenReady(store: ReturnType<typeof createEntityEvidenceStore>) {
	for (let attempt = 0; attempt < 100; attempt++) {
		if (store.status === 'failed') throw new Error(store.error);
		if (
			store.status === 'ready' &&
			(store.result!.behavior.rows.length === 0 || store.read !== undefined)
		) {
			if (store.read === null) throw new Error('The preview evidence could not be read.');
			return;
		}
		await new Promise((resolve) => setTimeout(resolve, 5));
	}
	throw new Error('The preview evidence did not become ready.');
}

export type { DesktopData, DesktopCase } from './desktopData.svelte.types';
