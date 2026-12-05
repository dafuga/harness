<!-- @harness-tier molecule -->
<!-- @harness-uid u_ojypl7vd5g -->
<!-- Loaded by CardFrame.svelte after its base rules; the about rules are keyed by the data attribute and the about class so they outrank the scoped base rule. -->
<script lang="ts">
	// Style-only component: this empty TS script gives the file a typed module so Hub (allowJs: false) can import it.
</script>

<style>
	:global {
		/* The HubAboutPage frame: 562x123 desktop with 22px padding, radius 10, on the surface with the card line. At 600px or less it takes the approved phone .feature surface (12px 14px padding, radius 12, background with the border line) and releases its height. */
		[data-harness-component='card-frame'].card-frame.about {
			width: 562px;
			max-width: 100%;
			height: 123px;
			padding: 22px;
			background: var(--hx-color-surface);
			border: 1px solid var(--hx-color-surface-card-line);
			border-radius: 10px;
		}
		@media (max-width: 600px) {
			[data-harness-component='card-frame'].card-frame.about {
				height: auto;
				padding: 12px 14px;
				background: var(--hx-color-background);
				border: 1px solid var(--hx-color-border);
				border-radius: 12px;
			}
		}
	}
</style>
