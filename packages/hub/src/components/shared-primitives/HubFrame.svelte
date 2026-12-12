<script lang="ts">
  import type { Snippet } from "svelte";

  let { children, section = "" }: { children: Snippet; section?: string } = $props();
</script>

<div class="hub-frame" data-part="HubFrame" data-section={section}>
  {@render children?.()}
</div>

<style>
  .hub-frame {
    display: block;
    width: 100%;
    min-height: 100%;
    background: #f7f4e8;
    color: #111827;
    box-sizing: border-box;
  }
</style>
