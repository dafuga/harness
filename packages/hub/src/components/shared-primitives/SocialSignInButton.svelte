<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Sign in with Google' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-button type="button" class="social-sign-in" data-harness-component="social-sign-in-button">
	<hx-svg class="google-icon" viewBox="0 0 18 18" aria-hidden="true">
		<hx-svg-path
			class="g-blue"
			d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.716v2.259h2.908c1.702-1.567 2.684-3.875 2.684-6.615z"
		/>
		<hx-svg-path
			class="g-green"
			d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z"
		/>
		<hx-svg-path
			class="g-yellow"
			d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332z"
		/>
		<hx-svg-path
			class="g-red"
			d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z"
		/>
	</hx-svg>
	<hx-span class="label">{label}</hx-span>
</hx-button>

<style>
	.social-sign-in {
		box-sizing: border-box;
		width: 100%;
		max-width: 342px;
		height: 46px;
		margin: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 12px;
		padding: 12px 20px;
		font-family: inherit;
		font-size: 15px;
		font-weight: 600;
		line-height: 20px;
		letter-spacing: 0.1px;
		color: var(--hx-color-text);
		background: var(--hx-color-control);
		border: 1px solid var(--hx-color-border-strong);
		border-radius: 8px;
		cursor: pointer;
	}

	.social-sign-in:focus-visible {
		outline: 2px solid var(--hx-color-info);
		outline-offset: 2px;
	}

	.google-icon {
		width: 20px;
		height: 20px;
		flex: none;
		display: block;
	}

	.label {
		display: block;
		white-space: nowrap;
	}

	.g-blue {
		fill: var(--hx-color-info);
	}

	.g-green {
		fill: var(--hx-color-success);
	}

	.g-yellow {
		fill: var(--hx-color-primary);
	}

	.g-red {
		fill: var(--hx-color-error);
	}
</style>
