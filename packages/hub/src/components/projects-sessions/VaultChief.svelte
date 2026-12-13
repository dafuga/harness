<script lang="ts">
	let { chiefLabel = "", phoneLabel = "" }: { chiefLabel: string; phoneLabel: string } = $props();
</script>

<div
	class="vault-chief-clearance"
	data-part="vault-chief"
	data-chief-label={chiefLabel}
	data-phone-label={phoneLabel}
	aria-hidden="true"
></div>

<style>
	.vault-chief-clearance {
		width: 100%;
		height: 64px;
		pointer-events: none;
	}

	@media (max-width: 600px) {
		.vault-chief-clearance {
			height: 76px;
		}
	}
</style>
