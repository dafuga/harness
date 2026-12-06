# NUC module relay

Use one dedicated source queue with a canonical GitHub origin on the primary Mac and one dedicated checkout of the same repository on `dcnuc3`. Seed the exact source commit on both hosts. Prepare the queue only with coordinator-approved contracts under the parent item's current Opus-or-Neon policy, and set each task's assignee to its task ID. Freeze the dispatch queue after assigning the kit. The primary Mac issues dispatches and imports receipts. The NUC owns worker and review writes to its copy. Do not sync the NUC task ref back or launch these tasks with the older kit runner.

From a trusted Harness tools checkout on the primary Mac:

```sh
bun scripts/module-relay.ts issue "$primary_queue" "$owner_repo" "$task" "$dispatch_uuid" "$private_manifest"
bun scripts/module-relay.ts send "$primary_queue" "$private_manifest" "$nuc_queue" "$nuc_relay_script"
```

Reuse the same UUID and manifest on retry. On the NUC, run from the trusted Harness tools checkout as `harness`, using the coordinator's existing worker capacity and quota controls:

```sh
bun scripts/module-relay.ts start "$nuc_queue" "$task"
```

The start reservation is durable before the worker is invoked. Every attempt to commit the native claim rechecks the pinned task and queue ancestry against the snapshot it will replace. The worker runs with its environment set from the NUC's `harness` account. After a process or host failure, inspect the native queue before issuing a new task ID. A retry of a consumed dispatch reports the reservation and does not launch again.

On the NUC, verify the checkpoint and record the independent review using the built-in `harness task review` command with the native claim token, named reviewer and verification commit. The NUC checkout needs the applicable Harness verification baseline and local evidence store. From the primary Mac, retrieve the receipt and checkpoint:

```sh
bun scripts/module-relay.ts receive "$primary_queue" "$private_manifest" "$nuc_queue" "$nuc_relay_script"
```

Retrieval stages the checkpoint under `refs/harness/module-relay/checkpoints/<task>` with the receipt under `refs/harness/module-relay/receipts/<task>`. The receipt identifies the native attempt by SHA-256 digest. The raw claim token stays on the NUC. These refs preserve the exact checkpoint for coordinator review and landing. The approved primary SSH alias is shared with the existing NUC relay. The connection switches to the dedicated `harness` account before command and SFTP execution.

The local fixture uses two disposable Git repositories and the native worker with an injected deterministic runner. It exercises immutable intake, a single reservation, the real verification and review records, a reviewed checkpoint return, replay, and refusal of mismatches and extra receipt fields. The fixture uses the production transport interface with temporary local file copies and makes zero provider calls. A separate smoke on `dcnuc3` used the approved SSH and SFTP route to stage the exact synthetic queue and dispatch twice and verified that collection refused a checkpoint without a review.
