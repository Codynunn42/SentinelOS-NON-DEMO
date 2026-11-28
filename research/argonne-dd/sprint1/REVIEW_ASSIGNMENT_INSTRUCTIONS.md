# Sprint 1 independent reviewer assignment instructions

**Review state:** Packet ready; independent reviewer unassigned  
**Target review date:** 2026-12-11  
**Assignment channel:** GitHub pull request

## Reviewer eligibility

The assigned reviewer must be:

- a human reviewer other than the packet preparer and code author;
- technically qualified to assess LAMMPS execution evidence, energy reporting,
  sampling cadence, and numerical tolerances;
- able to disclose relevant conflicts or limitations; and
- willing to record an attributable, criterion-level accept/revise/decline/hold
  verdict.

An automated Copilot review is useful preparation but does not satisfy this
independence requirement.

## Request text

> Please review the EX-ARG-001 Sprint 1 packet at its pinned head and complete
> `research/argonne-dd/sprint1/REVIEWER_DISPOSITION_TEMPLATE.md`.
>
> Confirm archive integrity and independently reproduce the documented checks.
> Record accept, revise, decline, or hold separately for the reference fixture,
> energy convention, sampling cadence, numerical tolerance, repetition count,
> and D4 gap. Identify your eligibility and any conflicts.
>
> This request covers local scientific evidence only. It does not authorize
> scored recovery runs, ALCF outreach, submission, resource spending, facility
> access, or execution.

## Assignment steps

1. Confirm the reviewer's GitHub username and eligibility.
2. Request that reviewer on the dedicated pull request.
3. Verify the review request is pending and record the reviewer's identity.
4. When the review arrives, pin its verdict to the exact PR head, archive hash,
   and disposition file.
5. Keep Sprint 1 `Review required` until the reviewer signs a criterion-level
   disposition.

## Current blocker

No eligible human reviewer identity was supplied. The packet therefore remains
ready for review but unassigned.

## Sprint 1 acceptance tracker

| Check | Status |
|---|---|
| Nov 22 archive located | Complete |
| Original Nov 22 sidecar located/replaced with portable verified sidecar | Complete |
| Nov 22 SHA-256 verified | Complete |
| D4 archive located | Complete |
| D4 original/checksum evidence verified | Complete |
| Exact experimental inputs and outputs indexed | Complete |
| Durable repository/PR retention confirmed | Complete — draft PR branch published |
| Reviewer retrieval confirmed | Pending reviewer |
| Independent scientific reviewer assigned | Pending identity |

Current result: **7/9 complete**. The remaining two checks are human assignment
and retrieval confirmation, not missing archive bytes.
