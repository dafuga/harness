<!-- @harness-uid u_yl54eycmwo -->
<script module lang="ts">
	export const example = {
		text: 'Atlas · Weekly'
	};
</script>

<script lang="ts">
	let { text }: { text: string } = $props();
</script>

<span class="reminder-meta-tag">{text}</span>

<style>
	.reminder-meta-tag {
		display: inline-block;
		color: inherit;
		font-size: 0.75rem;
		line-height: 1.25;
		white-space: nowrap;
		overflow-wrap: normal;
	}
</style>
