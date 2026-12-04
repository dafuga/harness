<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_gqyz5xdqjr -->
<script lang="ts">
	import type { PageHeaderVariant } from './PageHeader.types';

	let { variant }: { variant: PageHeaderVariant } = $props();
</script>

{#if variant === 'notification-settings'}
	<hx-div class="page-header-mark" aria-hidden="true">
		<hx-svg
			width="16"
			height="16"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="2"
			stroke-linecap="round"
			stroke-linejoin="round"
		>
			<hx-svg-path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"></hx-svg-path>
			<hx-svg-path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"></hx-svg-path>
		</hx-svg>
	</hx-div>
{:else if variant === 'confirm-answer-dialog'}
	<hx-div class="page-header-mark" aria-hidden="true">
		<hx-svg
			width="16"
			height="16"
			viewBox="0 0 16 16"
			fill="none"
			stroke="currentColor"
			stroke-width="1.8"
			stroke-linecap="round"
			stroke-linejoin="round"
		>
			<hx-svg-circle cx="8" cy="8" r="6.2"></hx-svg-circle>
			<hx-svg-path d="M5.3 8.2l1.8 1.8 3.6-3.8"></hx-svg-path>
		</hx-svg>
	</hx-div>
{/if}
