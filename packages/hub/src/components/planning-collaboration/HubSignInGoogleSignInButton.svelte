<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Sign in with Google' };
</script>

<script lang="ts">
	import SocialSignInButton from '../shared-primitives/SocialSignInButton.svelte';

	let { label }: { label: string } = $props();
</script>

<hx-div class="sign-in-frame" data-harness-component="hub-sign-in-google-sign-in-button">
	<SocialSignInButton {label} />
</hx-div>

<style>
	.sign-in-frame {
		width: 100%;
	}

	/* Phone artboard: a 308px button centred in 390px, with 16px text. */
	@media (max-width: 600px) {
		.sign-in-frame {
			width: 308px;
			max-width: 100%;
			margin: 0 auto;
		}

		.sign-in-frame :global(.social-sign-in) {
			height: 48px;
		}

		.sign-in-frame :global(.label) {
			font-size: 16px;
			letter-spacing: normal;
		}
	}
</style>
