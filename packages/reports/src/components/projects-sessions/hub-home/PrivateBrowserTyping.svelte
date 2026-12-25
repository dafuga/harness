<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import {
		browserLimits,
		type RemoteBrowserField,
		type RemoteBrowserInput
	} from '../../../../../remote/src/index';

	let {
		field,
		taps,
		onInput
	}: {
		/** The field on the page that has the cursor. */
		field?: RemoteBrowserField;
		/** How often this person tapped the page, so the same field opens the keyboard again. */
		taps: number;
		onInput: (event: RemoteBrowserInput) => void;
	} = $props();

	let input = $state<HTMLInputElement>();
	let typed = $state('');
	const at = $derived(field && `${taps}:${field.top}:${field.bottom}`);

	/** A phone or tablet gets its keyboard when a field on the page gets the cursor. */
	$effect(() => {
		if (!input) return;
		if (at) input.focus({ preventScroll: true });
		else input.blur();
	});
	function enter(event: SubmitEvent) {
		event.preventDefault();
		for (let from = 0; from < typed.length; from += browserLimits.textLength)
			onInput({ type: 'text', text: typed.slice(from, from + browserLimits.textLength) });
		typed = '';
	}
	/** With nothing typed here, these two keys go to the page itself. */
	function press(event: KeyboardEvent) {
		const { key } = event;
		if (typed || event.isComposing || (key !== 'Backspace' && key !== 'Enter')) return;
		event.preventDefault();
		onInput({ type: 'key', key });
	}
</script>

<hx-form class="pb-type" onsubmit={enter} data-part="PrivateBrowserTyping">
	<hx-input
		bind:this={input}
		type={field?.secret ? 'password' : 'text'}
		value={typed}
		oninput={(event: Event) => (typed = (event.currentTarget as HTMLInputElement).value)}
		onkeydown={press}
		autocomplete="off"
		autocapitalize="off"
		aria-label="Type into the page"
		placeholder={field ? 'Type here' : 'Tap a field above, then type'}
	/>
	<hx-button type="submit" disabled={!typed}>Enter text</hx-button>
</hx-form>
