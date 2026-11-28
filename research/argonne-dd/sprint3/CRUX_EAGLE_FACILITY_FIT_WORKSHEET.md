# EX-ARG-001 Crux / Eagle facility-fit worksheet

**Research path:** A — governed checkpoint recovery
**Status:** Preparation only / provisional
**Facility requirement:** NOT ESTABLISHED

## Research question

Which local recovery behavior still depends on Crux scheduler behavior and Eagle
shared storage when separate PBS jobs resume an authorized checkpoint, and what
native records can be retained?

## Provisional planning estimate

| Item | Node-hours | Status |
| --- | ---: | --- |
| Calibration | 3 | Provisional |
| Recovery trials | 24 | Provisional |
| Contingency | 13 | Provisional |
| **Total** | **40 CPU node-hours** | Not approved |

Provisional working storage: **25 GiB Eagle**. This is not a measured minimum,
allocation approval, facility charging claim, or transferable Polaris estimate.

## Required facility-fit questions

1. Does the two-node separate-PBS-job checkpoint-recovery question fit the DD
   program?
2. What native job, scheduler, storage, and restart records may be retained?
3. What minimum scale, job duration, and evidence does ALCF require?
4. Which project/PI/operator identities and applicable terms are required?
5. What storage quota, lifecycle, and data-disclosure constraints apply?

## Unknowns before resource calculation

- accepted scientific reference and tolerances;
- exact job duration and checkpoint I/O profile;
- required trial count after one clean control;
- minimum Eagle retention and transfer needs;
- PI/operator and project eligibility;
- facility charging rules and applicable terms.
- documentary source/date and reviewer/owner attribution for each estimate;
- exact connection between each provisional node-hour category and the
  approved two-node case matrix.

## Entry conditions

- accepted Sprint 1 reference;
- Sprint 2 local case results or a bounded facility-dependent gap;
- current, attributable facility guidance;
- authorized internal decision packet.

The 40 CPU node-hour / 25 GiB estimate is planning input only. It must be
recalculated from an accepted reference, authorized local case measurements,
and attributable facility guidance before decision use.

No outreach, submission, allocation, access, spending, or execution is
authorized.
