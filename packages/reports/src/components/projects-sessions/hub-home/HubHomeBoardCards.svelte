<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_hyu4ymw66r -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import type {
		HomeChatReceipt,
		SendHomeChat
	} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
	import { askKey } from './hubHomeChatContext.svelte';
	import HubHomeAsk from './HubHomeAsk.svelte';
	import HubHomeBoardCard from './HubHomeBoardCard.svelte';
	import { boardCardOffsets, boardCardWindow } from './boardCardWindow';
	import type { BoardViewCard } from './hubHomeBoardView.types';

	let {
		cards,
		label,
		now,
		answers,
		show
	}: {
		cards: BoardViewCard[];
		label: string;
		now: number;
		answers?: { send: SendHomeChat; receipt: (id: string) => Promise<HomeChatReceipt> };
		show: (key: string, trigger: HTMLElement) => void;
	} = $props();
	const windowed = $derived(cards.length > 24);
	let viewport = $state.raw({ top: 0, height: 550, visible: true });
	let gap = $state(8);
	let heights = $state.raw(new Map<string, number>());
	const offsets = $derived(windowed ? boardCardOffsets(cards, heights, gap) : [0]);
	const range = $derived(
		windowed
			? viewport.visible
				? boardCardWindow(offsets, viewport.top, viewport.height)
				: { start: 0, end: 0 }
			: { start: 0, end: cards.length }
	);
	const before = $derived(windowed ? Math.max(0, offsets[range.start] - gap) : 0);
	const after = $derived(
		windowed && viewport.visible ? Math.max(0, offsets[cards.length] - offsets[range.end] - gap) : 0
	);
	const visible = $derived(windowed ? cards.slice(range.start, range.end) : cards);

	// Keep the confirmation and written answer dialogs outside the scrolling list.
	let detail = $state<{ key: string; content: Snippet } | null>(null);
	$effect(() => {
		if (detail && !visible.some(({ ask }) => ask && askKey(ask) === detail?.key)) detail = null;
	});

	function updateHeights(entries: ResizeObserverEntry[]) {
		let next: Map<string, number> | undefined;
		for (const { target, borderBoxSize } of entries) {
			const key = (target as HTMLElement).dataset.boardKey;
			if (!key) continue;
			const height = borderBoxSize?.[0]?.blockSize ?? target.getBoundingClientRect().height;
			if (height > 0 && heights.get(key) !== height) {
				next ??= new Map(heights);
				next.set(key, height);
			}
		}
		if (next) heights = next;
	}

	function observe(list: HTMLUListElement) {
		if (!windowed) return;
		let frame = 0;
		let width = 0;
		const read = () => {
			const box = list.getBoundingClientRect();
			const style = getComputedStyle(list);
			const contained = style.overflowY === 'auto';
			if (box.width && width && box.width !== width) heights = new Map();
			if (box.width) width = box.width;
			gap = Number.parseFloat(style.rowGap) || 0;
			viewport = {
				top: contained ? list.scrollTop : Math.max(0, -box.top),
				height: contained ? list.clientHeight : Math.max(0, innerHeight - Math.max(0, box.top)),
				visible: box.width > 0
			};
		};
		const schedule = () => {
			if (frame) return;
			frame = requestAnimationFrame(() => {
				frame = 0;
				read();
			});
		};
		const scroll = ({ target }: Event) => {
			if (target === document || (target instanceof Element && target.contains(list))) schedule();
		};
		const resized = new ResizeObserver((entries) => {
			updateHeights(entries);
			schedule();
		});
		const observeRows = () => {
			resized.disconnect();
			resized.observe(list);
			for (const row of list.children) {
				if ((row as HTMLElement).dataset.boardKey) resized.observe(row);
			}
		};
		const mutations = new MutationObserver(observeRows);
		mutations.observe(list, { childList: true });
		observeRows();
		read();
		window.addEventListener('scroll', scroll, true);
		window.addEventListener('resize', schedule);
		return () => {
			cancelAnimationFrame(frame);
			mutations.disconnect();
			resized.disconnect();
			window.removeEventListener('scroll', scroll, true);
			window.removeEventListener('resize', schedule);
		};
	}
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex (Keyboard users need to scroll each desktop column.) -->
<hx-ul class="hb-cards" aria-label={label} tabindex="0" {@attach observe}>
	{#if before}
		<hx-li aria-hidden="true" style={`block-size: ${before}px`}></hx-li>
	{/if}
	{#each visible as card, index (card.row.key)}
		{@const ask = card.ask}
		{#snippet answer()}
			{#if ask && answers}
				{#key askKey(ask)}
					<HubHomeAsk
						{ask}
						send={answers.send}
						receipt={answers.receipt}
						present={(content) => (detail = content ? { key: askKey(ask), content } : null)}
					/>
				{/key}
			{/if}
		{/snippet}
		<HubHomeBoardCard
			answers={answers && ask ? answer : undefined}
			{card}
			{now}
			{show}
			position={windowed ? { index: range.start + index + 1, total: cards.length } : undefined}
		/>
	{/each}
	{#if after}
		<hx-li aria-hidden="true" style={`block-size: ${after}px`}></hx-li>
	{/if}
</hx-ul>
{@render detail?.content()}
