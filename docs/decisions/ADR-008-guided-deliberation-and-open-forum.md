# ADR-008: Separate Guided Deliberation from Open Forum

**Date:** 2026-08-07
**Status:** Accepted

## Context

Council Mode currently uses one sequential chat loop for both formal decision work and free-form multi-persona conversation. This lets turn order, named peer outputs, and a participating Chairman determine a result accidentally. It also obscures the true model-call cost of synthesis, retries, and any hidden moderation call.

The product must retain creative and conversational councils while offering a trustworthy, local-first decision workflow. It may not use parallel generation, server-side orchestration, hidden model calls, or a call budget above twelve.

## Decision

Council Mode has two explicit workflows. Guided Deliberation is the primary structured decision workflow: independent analysis, anonymous cross-examination, optional final stance, and a non-panel Chair verdict. Open Forum remains a manual, user-moderated sequential conversation mode.

All model inferences, including the Chair and repairs, count against the 12-call ceiling. Guided Deliberation requires a separate Chair and allows per-seat provider/model assignments. It only tallies votes when users supply stable decision candidates; otherwise it reports supported options, a split, or insufficient evidence.

## Alternatives considered

### One universal round-robin chat

- **Pros:** Smallest implementation change; familiar transcript UI.
- **Cons:** Cannot protect independent reasoning, make a Chair independent, or distinguish conversation from a decision outcome.
- **Why not:** The current behavior is already this alternative and is the source of the protocol failures.

### Copy the reference protocol unchanged

- **Pros:** Includes sophisticated panel selection, cross-examination, and synthesis rules.
- **Cons:** Assumes parallel execution, external provider routing, automated fallbacks, simulated seats, and sometimes very large panels.
- **Why not:** It violates the local-first sequential MVP and hides costs/identity behind automation the product does not support.

### Guided Deliberation only

- **Pros:** One rigorous protocol and a simpler mental model.
- **Cons:** Removes valid creative, educational, and exploratory uses that need user-controlled conversation rather than a verdict.
- **Why not:** The product brief explicitly includes those uses.

## Consequences and mitigations

- The Council UI and persistence model become more explicit: runs have phases, budgets, seat snapshots, and audit records.
- Guided Deliberation costs more than an ordinary chat, so setup must show a call plan and prevent configurations that exceed the limit.
- The new flow protects Phase 1 independence and Phase 2 anonymity while retaining sequential execution.
- Open Forum loses the hidden dynamic moderator call; user selection and deterministic queueing make sequencing auditable.
- Existing Council sessions migrate to Open Forum, so their history remains intact without trying to infer formal phases retroactively.

## Revisit trigger

Revisit if the open-source scope adds parallel execution, durable server-side orchestration, trustworthy persona capability metadata, or user research shows that Guided Deliberation should no longer be the primary Council workflow.
