<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_j5thpqrd4f -->
<script module lang="ts">
	export const example = {};
</script>

<script lang="ts">
	// The crop shows no text or state: the avatar is a fixed person icon.
	let {}: Record<string, never> = $props();
</script>

<hx-div class="avatar" data-harness-component="avatar">
	<hx-svg
		class="avatar-icon"
		viewBox="-2.4 -2.4 28.8 28.8"
		fill="none"
		stroke="currentColor"
		stroke-width="2"
		stroke-linecap="round"
		aria-hidden="true"
		><hx-svg-circle cx="12" cy="9" r="4" /><hx-svg-path d="M4.5 21a7.5 7.5 0 0 1 15 0" /></hx-svg
	>
</hx-div>

<style>
	.avatar {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 40px;
		height: 40px;
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-surface-raised);
		color: var(--hx-color-text-muted);
		box-sizing: border-box;
	}

	.avatar-icon {
		display: block;
		width: 24px;
		height: 24px;
	}
</style>
