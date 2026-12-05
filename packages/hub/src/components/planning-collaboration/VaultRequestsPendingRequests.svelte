<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_drwrnkuldw -->
<script module lang="ts">
	export const example = {
		heading: 'Pending requests',
		rows: [
			{
				title: 'Sign in to github.com',
				detail: 'Atlas-Mac, tracker item TRK-2041, needs a verification code',
				time: '42s'
			},
			{
				title: 'Open AWS console',
				detail: 'dcnuc3, approval only',
				time: '180s'
			},
			{
				title: 'Import 14 passwords from Chrome',
				detail: 'Waiting for confirmation',
				time: '95s'
			}
		]
	};
</script>

<script lang="ts">
	import SectionHeading from '../shared-primitives/SectionHeading.svelte';
	import PendingRequestList from '../shared-primitives/PendingRequestList.svelte';

	let {
		heading,
		rows
	}: {
		heading: string;
		rows: { title: string; detail: string; time: string }[];
	} = $props();
</script>

<hx-section class="pending-requests" data-harness-component="vault-requests-pending-requests">
	<hx-div class="pending-head">
		<SectionHeading label={heading} />
	</hx-div>
	<hx-div class="pending-body">
		<PendingRequestList {rows} />
	</hx-div>
</hx-section>

<style>
	section.pending-requests {
		box-sizing: border-box;
		display: block;
		width: 100%;
		min-height: 237px;
		margin: 0;
		padding: 0;
		background: var(--hx-color-surface);
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: 10px;
		color: var(--hx-color-text);
	}

	div.pending-head {
		box-sizing: border-box;
		display: block;
		margin: 0;
		padding: 12px 16px;
		border-bottom: 1px solid var(--hx-color-surface-card-line);
	}

	.pending-requests .pending-head :global(h2) {
		width: auto;
		height: 18px;
		margin: 0;
		padding: 0;
		font-size: 13px;
		font-weight: 700;
		line-height: 18px;
		color: var(--hx-color-text);
		white-space: nowrap;
	}

	div.pending-body {
		display: block;
		margin: 0;
		padding: 0;
	}

	.pending-body :global(li.pending-request-item) {
		box-sizing: border-box;
		margin: 0;
		padding: 0;
		border-bottom: 1px solid var(--hx-color-surface-card-line);
	}

	.pending-body :global(li.pending-request-item:last-child) {
		border-bottom: 0;
	}

	.pending-body :global(button.pending-request-row) {
		box-sizing: border-box;
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: center;
		column-gap: 16px;
		width: 100%;
		margin: 0;
		padding: 12px 16px;
		border: 0;
		border-radius: 0;
		background: transparent;
		color: var(--hx-color-text);
		font-family: inherit;
		text-align: left;
		cursor: pointer;
	}

	.pending-body :global(.pending-main) {
		display: block;
		grid-column: 1;
		min-width: 0;
	}

	.pending-body :global(.pending-time) {
		grid-column: 2;
		justify-self: end;
	}

	.pending-body :global(.pending-title) {
		display: block;
		font-size: 13px;
		font-weight: 600;
		line-height: 18px;
		color: var(--hx-color-text);
		white-space: nowrap;
	}

	.pending-body :global(.pending-detail) {
		display: block;
		margin-top: 2px;
		font-size: 11px;
		font-weight: 400;
		line-height: 15px;
		color: var(--hx-color-text-muted);
		white-space: normal;
		overflow-wrap: break-word;
	}

	.pending-body :global(.pending-time) {
		flex: 0 0 auto;
		font-size: 12px;
		font-weight: 400;
		line-height: 16px;
		color: var(--hx-color-text-muted);
		white-space: nowrap;
	}

	@media (max-width: 600px) {
		section.pending-requests {
			width: auto;
			min-height: 0;
			margin: 0 17px;
		}

		.pending-body :global(.pending-detail) {
			margin-top: 6px;
			line-height: 17px;
		}
	}
</style>
