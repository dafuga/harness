<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { importLabel: 'Import with Face ID', denyLabel: 'Deny' };
</script>

<script lang="ts">
	import FaceIDImportButton from '../shared-primitives/FaceIDImportButton.svelte';
	import DenyButton from '../shared-primitives/DenyButton.svelte';

	let { importLabel, denyLabel }: { importLabel: string; denyLabel: string } = $props();
</script>

<hx-section data-harness-component="vault-import-dialog-request-actions">
	<hx-div class="request-actions">
		<FaceIDImportButton label={importLabel} />
		<DenyButton label={denyLabel} />
	</hx-div>
</hx-section>

<style>
	.request-actions {
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 10px;
		margin: 0;
		padding: 0;
	}

	@media (max-width: 600px) {
		.request-actions {
			align-items: stretch;
			padding: 0 17px;
		}
	}
</style>
