<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_rwyjhp4g5i -->
<script lang="ts">
	import WayfinderMap from './WayfinderMap.svelte';
	import TimelineCard from './TimelineCard.svelte';
	import StepList from './StepList.svelte';
	import ScreenGallery from './ScreenGallery.svelte';
	import { planOwner, planPictures } from '$reports/lib/projects-sessions/hub-home/PlansFactory';
	import DetailPanel from './DetailPanel.svelte';
	import TrackerPlanningDetails from '$reports/components/projects-sessions/TrackerPlanningDetails.svelte';
	import type { HomeAgent, HomePlan } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
	import { planLabels } from './hubHomePresentation';

	let {
		plan,
		close,
		mac = false,
		agents,
		discuss
	}: {
		plan: HomePlan;
		close: () => void;
		mac?: boolean;
		agents?: HomeAgent[] | null;
		discuss?: (id: string) => void;
	} = $props();
	const agent = $derived(planOwner(plan, agents ?? []));
	const active = $derived(
		plan.state === 'in-progress' ? plan.steps.findIndex((step) => !step.done) : -1
	);
	function present(node: HTMLDialogElement) {
		const focus = document.activeElement;
		function nested(event: KeyboardEvent) {
			if (
				event.key === 'Escape' &&
				event.target instanceof Element &&
				event.target.closest('dialog') !== node
			)
				event.stopPropagation();
		}
		node.addEventListener('keydown', nested);
		node.showModal();
		return {
			destroy() {
				node.removeEventListener('keydown', nested);
				node.close();
				if (focus instanceof HTMLElement && focus.isConnected) focus.focus();
			}
		};
	}
</script>

<hx-dialog class="plan-dialog" aria-label={plan.title} use:present oncancel={close}>
	<DetailPanel
		kind="plan"
		title={plan.title}
		subtitle={[plan.project, planLabels[plan.state]].filter(Boolean).join(' · ')}
		onBack={close}
		onClose={close}
	>
		{#snippet actions()}
			{#if agent && discuss}
				<hx-button class="po-action" type="button" onclick={() => discuss?.(agent.id)}
					>Discuss</hx-button
				>
			{/if}
		{/snippet}
		<hx-div class="content">
			{#key plan.id}
				<StepList
					label="Plan steps"
					steps={plan.steps.map((step, index) => ({
						id: step.id,
						label: step.title,
						status: step.done ? 'done' : index === active ? 'current' : 'pending'
					}))}
				/>
				<ScreenGallery pictures={planPictures(plan)} />
			{/key}
			<TimelineCard {plan} />
			{#if !mac && plan.project}
				{#key JSON.stringify([plan.id, plan.project, plan.updatedAt])}
					<WayfinderMap plan={{ id: plan.id, project: plan.project }} />
				{/key}
			{/if}
			<TrackerPlanningDetails
				inlineImages={false}
				stage={plan.stage}
				planning={plan.planning}
				linkTarget={mac ? 'tracker-artifact' : '_blank'}
			/>
		</hx-div></DetailPanel
	></hx-dialog
>

<style>
	.plan-dialog {
		--hx-color-surface: #212121;
		--hx-color-border: #31312e;
		--hx-color-border-strong: #5c5b55;
		--hx-color-text: #f5f4f1;
		--hx-color-text-muted: #a3a19a;
		--bg: #191919;
		position: fixed;
		inset: 0 0 0 auto;
		margin: 0;
		padding: 0;
		border: 0;
		width: min(440px, 100vw);
		max-width: 100vw;
		height: 100dvh;
		max-height: 100dvh;
		background: var(--bg);
		color: var(--hx-color-text);
	}
	:global([data-theme='light']) .plan-dialog {
		--hx-color-surface: #f1f0ed;
		--hx-color-border: #dedcd6;
		--hx-color-text: #191919;
		--hx-color-text-muted: #65645e;
		--bg: #fbfaf8;
	}
	.plan-dialog::backdrop {
		background: #0004;
	}
	.plan-dialog :global(.hx-detail-panel) {
		width: 100%;
		background: var(--bg);
	}
	.plan-dialog :global(.hx-detail-panel-head) {
		padding: calc(10px + env(safe-area-inset-top)) 12px 10px 20px;
		gap: 6px;
	}
	.plan-dialog :global(.hx-detail-panel-icon) {
		border: 0;
	}
	.plan-dialog :global(.hx-detail-panel-body) {
		padding: 18px 20px calc(22px + env(safe-area-inset-bottom));
	}
	.content {
		display: grid;
		gap: 14px;
		grid-template-columns: minmax(0, 1fr);
	}
	@media (max-width: 640px) {
		.plan-dialog {
			width: 100vw;
		}
	}
</style>
