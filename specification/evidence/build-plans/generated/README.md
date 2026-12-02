# Lists page plan generation

Both acceptance runs used the worktree CLI and one page name. The checkouts contained no reference folder, per-page plan JSON, crop manifest, screenshots, per-page Markdown build request or output from an earlier run. The provider ran from a separate temporary directory with no filesystem tools. Model output is preserved in each proposal receipt. Chromium captured the selected nodes from the committed artboard with scripts and network access disabled.

| Page   | Exact command                                 | Routed model              | Wall minutes | Provider USD | Review                                                                                |
| ------ | --------------------------------------------- | ------------------------- | -----------: | -----------: | ------------------------------------------------------------------------------------- |
| Detail | `harness build page HubListDetailPage --plan` | claude-sonnet-5-5, medium |         0.38 |     0.056350 | [Plan and images](detail/plan.md) · [Table-by-table comparison](detail/comparison.md) |
| Index  | `harness build page HubListsPage --plan`      | claude-sonnet-5-5, medium |         0.34 |     0.049676 | [Plan and images](index/plan.md) · [Table-by-table comparison](index/comparison.md)   |

## Comparison

| Page   | Visual parts in reference → generated | Shared parts in reference → generated | Data modules in reference → generated |
| ------ | ------------------------------------- | ------------------------------------- | ------------------------------------- |
| Detail | 16 → 22                               | 11 → 13                               | 17 → 18                               |
| Index  | 10 → 10                               | 7 → 7                                 | 15 → 16                               |

The detail plan found the three sidebar sections, item row, progress meter and agent chip. It split out the item checkbox, delete button, text input and Done subheader. It did not identify the distinct add-agent action or the settings-list wrapper. It bound the section heading to the registered Card and the “show more” link to ActivityList. Those two matches need review.

The index plan found the page, grid, card, summary, scope tag and due chip. It split out the Home chip and new-items indicator. It omitted the card frame and section heading, proposed a new button for New list, and marked the existing list card as reusable unchanged. The reference calls for adapting that card. Both generated plans independently proposed a shared progress meter.

The data inventory in each generated plan includes every reference module and one extra module, the mock fixture data read by the mock store. The comparison pages retain the proposed plain names, descriptions, callers, reuse decisions and crop links alongside the references.

## Provenance

Test host `dcnuc3`. Each run started at verification commit `b11b3c18a56bb2d91e30e153ccbf8f4a3ba23f50`, which removes the reference artifacts and Markdown requests from generator commit `cf865902081b9b9fe5388a7751e1744a735901ee`. Both pages were absent from that checkout’s application catalog. Page-name lookup found their registered implementation on a fetched application branch at `fdd1a10f7a9a24fbb43ba8b2e2e7aac09e134a03`. A checkout without that source revision or another ref containing the registered pages will have different inventory evidence.

Each run records the design blob, model, token usage, source revision, component graph, original CSS selectors and crop hashes in its `run.json`. The linked Markdown plans render the same rows as `plan.txt` with portable picture links. Absolute paths in the verbatim output identify files in the original verification checkout.

The two acceptance calls cost $0.106026 together. Eight live model calls, including two rejected duplicate-component proposals and four intermediate successful plans, cost $0.435890. Model IDs, costs and elapsed time for every command are recorded in the CMD notes on bwstjg. Only the design-planning model ran.

A separate Chromium render located all 32 recorded selectors on their original artboards and reproduced the SHA-256 of every saved PNG (22 detail and 10 index).
