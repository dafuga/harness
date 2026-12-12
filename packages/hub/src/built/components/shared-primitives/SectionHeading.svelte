<script lang="ts">
  let { title = "", groups = [] }: { title: string; groups: string[] } = $props();
</script>

<section class="section-heading" data-part="SectionHeading">
  <h2>{title}</h2>
  {#if groups.length > 0}
    <div class="groups">
      {#each groups as group}
        <span>{group}</span>
      {/each}
    </div>
  {/if}
</section>

<style>
  .section-heading{font-family:Inter,system-ui,sans-serif;color:#101f2d}h2{margin:0;font-size:32px;line-height:1.1;letter-spacing:-.04em;font-weight:700;overflow-wrap:anywhere}.groups{display:flex;flex-wrap:wrap;gap:8px 16px;margin-top:12px;color:#34465a;font-size:14px}.groups span{overflow-wrap:anywhere}
</style>