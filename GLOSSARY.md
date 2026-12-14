# Harness

Shared domain language for how Harness designs, plans, builds, and runs application modules.

## Language

### Modules and lines

**Module**:
The umbrella unit that Harness designs, plans, and builds (`harness design|plan|build`), with two types: **UI module** and **Factory**.
_Avoid_: Standalone "module" for non-visual work (supersedes map #973's `module` kind; use **Factory**).

**UI module**:
A visual **Module**—a page, component, or feature—managed with `harness design|plan|build ui <Name>`.

**Factory**:
A non-visual **Module** made of a line of **Step**s that do work in a **Context** under **Permission**s Daniel grants, managed with `harness design|plan|build factory <Name>`.
_Avoid_: Non-visual module, module (when referring to map #973's `module` kind).

**Step**:
One registered unit in a **Factory**'s line, declaring its inputs, outputs, **Placement**, **Permission**s, **Failure policy**, and whether it is a **Code step** or an **AI-powered step**.
_Avoid_: Part (supersedes map #973's "part").

**Code step**:
A **Step** implemented as plain deterministic code, also used as a named tool that an **AI-powered step** may call.

**AI-powered step**:
A **Step** run by a declared model and effort (with a fallback order, approved prompt, named **Code step** tools, spend caps, and timeout) whose tool calls pass through the **Guard**.

**Parallel group and join**:
Concurrent **Step** branches (fixed or fanned out at run time under a concurrency cap) that converge at a join receiving each branch's result or failure.

**Placement**:
Where a **Step** runs: `client` (the user's browser or app), `server` (the app's server, including per-key server objects), or `host:<name>` (a named computer over SSH with a resource lease, native or Docker).

**Context**:
The scope a **Factory** operates in: the app, environment (`mock`, `test`, `live`), who it acts for, and the data it may read.

### Permissions and safety

**Permission**:
An outside action a **Factory** may take—such as calling, messaging, spending, network access, or external file writes—bounded by a scope and **Limit**s; anything unlisted is refused.

**Grant**:
Daniel's per-environment (`mock`, `test`, `live`) approval of a **Factory**'s **Permission**s, stored in the app's existing consent store where revoking applies on the next action (`mock` needs no grant).

**Limit**:
A quantitative cap on a **Permission** (such as calls per day, duration, or spend), counted in the app's database so multiple servers share one count.

**Guard**:
A function in the **Runtime** that every outside action and **AI-powered step** tool call passes through, enforcing **Grant**s and **Limit**s and recording an **Audit entry**.

**Audit entry**:
A durable record written by the **Guard** for every allowed or refused outside action, capturing time, **Factory**, **Step**, action, target, **Grant**, result, reason, and cost.

### Execution and testing

**Runtime**:
The small Harness package imported by an app (or the Harness CLI) that runs a **Factory**'s line—handling order, **Parallel group and join**, retries, timeouts, out-of-order events, **Receipt**s, and the **Guard**—with no separate service.

**Failure policy**:
A per-**Step** rule for a failed branch: stop the line and cancel siblings (default), continue with the branch marked failed at the join, or retry up to N times.

**Receipt**:
A per-**Step** record kept by the **Runtime** so a **Factory** run can resume after interruption without repeating completed work.

**Scripted fake model**:
A deterministic mock-mode model that replays fixture conversations (success, refused action, model failure) so tests judge tools called, inputs, and output shape rather than wording.
