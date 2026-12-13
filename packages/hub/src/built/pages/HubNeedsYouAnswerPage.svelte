<script lang="ts">
	import './HubNeedsYouAnswerPage.css';
	import type { HubNeedsYouAnswerPageProps } from './HubNeedsYouAnswerPage.types';

	let {
		approveRecommendedUseThisLayoutOnRemainingPages,
		reviseRequestChangesBeforeWeContinue,
		otherGiveADifferentAnswer
	}: HubNeedsYouAnswerPageProps = $props();
</script>

<main class="ny hub-needs-you-answer-page" aria-labelledby="ny-title">
	<div class="ny-wrap">
		<a id="pg-needs-you" aria-label="Needs you" class="ny-back" href="/needs-you"
			><svg class="ny-ico" viewBox="0 0 24 24" aria-hidden="true"
				><path d="m15 18-6-6 6-6M9 12h11" /></svg
			>Needs you</a
		>
		<div class="ny-identity">
			<span class="ny-glyph ny-glyph--mark"
				><svg
					data-brand-mark="modular-h"
					aria-hidden="true"
					fill="currentColor"
					width="22"
					height="22"
					viewBox="0 0 32 32"
					><rect x="0" y="0" width="10" height="10" /><rect
						x="22"
						y="0"
						width="10"
						height="10"
					/><rect x="11" y="11" width="10" height="10" /><rect
						x="0"
						y="22"
						width="10"
						height="10"
					/><rect x="22" y="22" width="10" height="10" /></svg
				></span
			><span>Harness</span>
		</div>
		<h1 class="ny-title" id="ny-title">Approve the inbox design?</h1>
		<p class="ny-summary">Approval lets us use this layout on the remaining pages.</p>
		<ul class="ny-grid ny-answer-grid" role="list" aria-label="Choose your answer">
			<li>
				<article class="hx-card ny-tile ny-answer ny-tile--first">
					<button
						id="pg-approve-recommended-use-this-lay"
						aria-label="Approve Recommended Use this layout on remaining pages."
						class="ny-choice"
						type="button"
						data-action="approveRecommendedUseThisLayoutOnRemainingPages"
						onclick={approveRecommendedUseThisLayoutOnRemainingPages}
						><span class="ny-choice-title"
							>Approve <span class="ny-recommend">Recommended</span></span
						><span class="ny-choice-copy">Use this layout on remaining pages.</span></button
					>
				</article>
			</li>
			<li>
				<article class="hx-card ny-tile ny-answer">
					<button
						id="pg-revise-request-changes-before-we"
						aria-label="Revise Request changes before we continue."
						class="ny-choice"
						type="button"
						data-action="reviseRequestChangesBeforeWeContinue"
						onclick={reviseRequestChangesBeforeWeContinue}
						><span class="ny-choice-title">Revise</span><span class="ny-choice-copy"
							>Request changes before we continue.</span
						></button
					>
				</article>
			</li>
			<li>
				<article class="hx-card ny-tile ny-answer">
					<button
						id="pg-other-give-a-different-answer"
						aria-label="Other… Give a different answer."
						class="ny-choice"
						type="button"
						data-action="otherGiveADifferentAnswer"
						onclick={otherGiveADifferentAnswer}
						><span class="ny-choice-title">Other…</span><span class="ny-choice-copy"
							>Give a different answer.</span
						></button
					>
				</article>
			</li>
		</ul>
	</div>
</main>
