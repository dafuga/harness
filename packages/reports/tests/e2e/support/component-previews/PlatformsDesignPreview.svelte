<!-- @harness-atoms ../../../../src/components/shared-primitives/atoms -->
<script lang="ts">
	import BuildProgress from '../../../../src/components/projects-sessions/hub-home/BuildProgress.svelte';
	import OpenBranches from '../../../../src/components/projects-sessions/hub-home/OpenBranches.svelte';
	import type { OpenBranch } from '../../../../src/components/projects-sessions/hub-home/OpenBranch.types';
	import PlatformsPage from '../../../../src/components/projects-sessions/hub-home/PlatformsPage.svelte';
	import type {
		Platform,
		Placement
	} from '../../../../src/lib/projects-sessions/hub-home/PlatformsFactory';
	import type { ProjectPart } from '../../../../src/lib/projects-sessions/hub-home/ProjectsFactory';
	import '../../../../src/lib/styles/app-tokens.css';
	import '../../../../src/lib/styles/hub-home/opus-home.css';
	import '../../../../src/lib/styles/hub-home/page-contracts.css';
	import './PlatformsDesignPreview.css';

	const params = new URLSearchParams(location.search);
	const state = params.get('state');
	const before = params.has('before');
	const part = (id: string, category: ProjectPart['category']): ProjectPart => ({
		id,
		title: id.replace(/([a-z])([A-Z])/g, '$1 $2'),
		category,
		summary: '',
		status: 'Source'
	});
	const screens = ['ios', 'macos', 'web'];
	const rows: Placement[] = [
		...Array.from({ length: 13 }, (_, i) => ({
			part: part(`Page${i + 1}`, 'Pages'),
			kind: 'Pages' as const,
			on: screens
		})),
		...Array.from({ length: 50 }, (_, i) => ({
			part: part(`Component${i + 1}`, 'Components'),
			kind: 'Components' as const,
			on: screens
		})),
		...Array.from({ length: 21 }, (_, i) => ({
			part: part(`App${i + 1}Factory`, 'Factories'),
			kind: 'App factories' as const,
			on: screens
		})),
		...Array.from({ length: 29 }, (_, i) => ({
			part: part(`Server${i + 1}Factory`, 'Factories'),
			kind: 'Server factories' as const,
			on: i < 2 ? ['worker', 'cli'] : ['worker']
		})),
		...['DesignFactory', 'BuildFactory', 'PlanFactory', 'TestFactory'].map((id) => ({
			part: part(id, 'Factories'),
			kind: 'Build tools' as const,
			on: ['cli']
		}))
	];
	const adapters = (platform: string, n: number) =>
		Array.from({ length: n }, (_, i) => ({
			id: `${platform}Adapter${i + 1}`,
			name: `${platform} adapter ${i + 1}`,
			description: '',
			path: platform
		}));
	const webSha = '07c9a3d1234567890abcdef1234567890abcdef1';
	const workerSha = 'b86e1f51234567890abcdef1234567890abcdef2';
	const dec18 = '2026-12-18T12:00:00Z';
	const dec21 = '2026-12-21T12:00:00Z';
	const mk = (
		id: string,
		name: string,
		technology: string,
		status: string,
		version: string | null,
		build: string | null,
		at: string | null,
		n: number
	): Platform => ({
		id,
		name,
		description: name,
		path: id,
		status,
		technology,
		version,
		build,
		recordedAt: at,
		adapters: adapters(id, n)
	});
	const platforms: Platform[] = [
		mk('ios', 'iOS', 'Capacitor', 'Update ready', '4.31.2', 'Build 431, TestFlight', dec18, 4),
		mk('macos', 'macOS', 'Electron', 'Up to date', '4.32.0', 'Build 432, signed', dec21, 6),
		mk('web', 'Web', 'SvelteKit on Cloudflare Pages', 'Live', '4.31.2', webSha, dec18, 3),
		mk(
			'worker',
			'Cloudflare Worker',
			'Workers and Durable Objects',
			'Live',
			'4.32.0',
			workerSha,
			dec21,
			3
		),
		mk('cli', 'Command line', 'Node', 'Up to date', '4.32.0', workerSha, dec21, 4),
		mk('android', 'Android', 'Capacitor, when it is added', 'Not set up', null, null, null, 0)
	];
	for (const platform of platforms) {
		for (const adapter of platform.adapters) {
			rows.push({
				kind: 'Adapters',
				on: [platform.id],
				part: {
					id: adapter.id,
					title: adapter.name,
					summary: adapter.description,
					category: 'Components',
					status: 'Source',
					usedBy: [platform.name]
				}
			});
		}
	}
	const noop = () => {};
	const branches: OpenBranch[] = before
		? []
		: [
				{
					branch: 'hub/parts-history',
					partsChanged: 9,
					lastTestedSha: '6ed8e66',
					testingNow: true
				},
				{
					branch: 'hub/prototype-page',
					partsChanged: 1,
					lastTestedSha: 'b4846b2',
					notTested: 1,
					commitsBehind: 1
				},
				{
					branch: 'hub/task-card-computer',
					partsChanged: 1,
					lastTestedSha: 'fcdcdcb',
					notTested: 1,
					commitsBehind: 2
				},
				{
					branch: 'hub/prototype-canvas',
					partsChanged: 1,
					lastTestedSha: '540c73c',
					notTested: 1,
					commitsBehind: 2
				},
				...Array.from({ length: 13 }, (_, i) => ({
					branch: `hub/mock-${i + 1}`,
					partsChanged: 1,
					lastTestedSha: `${(0xa000000 + i).toString(16)}`,
					notTested: i < 8 ? 1 : 0,
					commitsBehind: i < 8 ? 1 : 0
				}))
			];
</script>

<main class="pf-design-catalog oh-page" data-harness-component="app-shell">
	<hx-div class="pf-made"
		>How this page is made<span>38 components · 13 app factories · 23 server factories</span
		><hx-span aria-hidden="true">›</hx-span></hx-div
	>
	<hx-div class="pf-title-row">
		<hx-div>
			<hx-strong class="pf-title">Projects</hx-strong>
			<hx-span class="pf-subtitle">Harness runs on 5 platforms</hx-span>
		</hx-div>
		<hx-button type="button" class="pf-open-app" onclick={noop}>Open app</hx-button>
	</hx-div>
	<hx-div class="pf-chips" role="group" aria-label="Choose a project">
		{#each ['Harness', 'BuildFlexity', 'Harbor', 'Nudge', 'RNG', 'Boating', 'Email Router'] as name, i (name)}
			<hx-span class="pf-chip" class:on={i === 0}>{name}</hx-span>
		{/each}
	</hx-div>
	<BuildProgress
		data={{
			title: 'Harness Hub',
			percent: 46,
			builtCount: 58,
			totalCount: 125,
			matchPercent: 76
		}}
		variant="card"
	/>
	<OpenBranches {branches} onOpen={noop} />
	<hx-div class="pf-tabs" role="group" aria-label="Project sections">
		{#each ['Pages', 'Components', 'Factories', 'Platforms', 'Overview'] as tab (tab)}
			<hx-span class="pf-tab" class:on={tab === 'Platforms'}>{tab}</hx-span>
		{/each}
	</hx-div>
	<PlatformsPage
		platforms={state === 'empty' ? [] : platforms}
		{rows}
		counts={new Map([['ios', 1]])}
		loading={!before && state === 'loading'}
		error={!before && state === 'error' ? 'Platforms unavailable.' : null}
		onRetry={noop}
		onOpen={noop}
	/>
</main>
