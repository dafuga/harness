<!-- @harness-tier molecule -->
<!-- @harness-uid u_ojypl7vd5g -->
<!-- Loaded by CardFrame.svelte after its base rules; the new-device-code rules are keyed by the data attribute and the new-device-code class so they outrank the scoped base rule. -->
<script lang="ts">
	// Style-only component: this empty TS script gives the file a typed module so Hub (allowJs: false) can import it.
</script>

<style>
	:global {
		/* The NewDeviceCodePage frame: 638x118 desktop with 24px 16px padding, radius 12, raised surface and no border. Children are centred. At 600px or less it takes the approved phone .code-card surface (28px 16px padding, radius 16, surface with the border line) and releases its height; the top margin stays with the caller. */
		[data-harness-component='card-frame'].card-frame.new-device-code {
			align-items: center;
			justify-content: center;
			text-align: center;
			width: 638px;
			max-width: 100%;
			height: 118px;
			padding: 24px 16px;
			background: var(--hx-color-surface-raised);
			border: 0;
			border-radius: 12px;
		}
		@media (max-width: 600px) {
			[data-harness-component='card-frame'].card-frame.new-device-code {
				height: auto;
				padding: 28px 16px;
				background: var(--hx-color-surface);
				border: 1px solid var(--hx-color-border);
				border-radius: 16px;
			}
		}
	}
</style>
