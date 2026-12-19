<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_rwyjhp4g5i -->
<script lang="ts">
	import StepList from './StepList.svelte';
	import ScreenGallery from './ScreenGallery.svelte';
	import { planPictures } from '$reports/lib/projects-sessions/hub-home/PlansFactory';
	import Modal from '$reports/components/Modal.svelte';
	import TrackerPlanningDetails from '$reports/components/projects-sessions/TrackerPlanningDetails.svelte';
	import type { HomePlan } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
	import { planLabels } from './hubHomePresentation';

	let { plan, close, mac = false }: { plan: HomePlan; close: () => void; mac?: boolean } = $props();
</script>

<Modal
	isOpen
	title={plan.title}
	summary={[plan.project, planLabels[plan.state]].filter(Boolean).join(' · ')}
	variant="section"
	onClose={close}
>
	{#key plan.id}
		<StepList
			label="Plan steps"
			steps={plan.steps.map((step) => ({
				id: step.id,
				label: step.title,
				status: step.done ? 'done' : 'pending'
			}))}
		/>
		<ScreenGallery pictures={planPictures(plan)} />
	{/key}
	<TrackerPlanningDetails
		inlineImages={false}
		stage={plan.stage}
		planning={plan.planning}
		linkTarget={mac ? 'tracker-artifact' : '_blank'}
	/>
</Modal>
