<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_yt3hm5xklj -->
<script lang="ts">
	import type { LabelOverlayToggleProps } from './LabelOverlayToggle.types';
	import './LabelOverlayToggle.css';

	let { labelsOn = false, disabled = false, onToggle }: LabelOverlayToggleProps = $props();
</script>

<hx-button
	type="button"
	class="lbb"
	class:on={labelsOn}
	{disabled}
	aria-pressed={labelsOn}
	aria-label="Part labels"
	title="Show component and factory labels. Tap a part to see what it is."
	data-part="LabelOverlayToggle"
	data-harness-component="label-overlay-toggle"
	onclick={() => onToggle?.(!labelsOn)}
>
	<hx-svg
		width="17"
		height="17"
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		stroke-width="1.8"
		stroke-linecap="round"
		stroke-linejoin="round"
		aria-hidden="true"
	>
		<hx-svg-path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V4h9l8.6 8.6a2 2 0 0 1 0 .8z" />
		<hx-svg-circle cx="7.5" cy="8.5" r="1.2" />
	</hx-svg>
	<hx-span>Labels</hx-span>
</hx-button>
