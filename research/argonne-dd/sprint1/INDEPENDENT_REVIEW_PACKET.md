# Sprint 1 independent review packet — EX-ARG-001

**Project:** Argonne / ALCF Director's Discretionary preparation  
**Lead candidate:** Crux / Eagle checkpoint recovery and authorization
traceability  
**Current review status:** READY FOR INDEPENDENT REVIEW WITH EVIDENCE GAPS  
**Acceptance authority:** Not assigned  

## Review boundary

This packet asks for a scientific evidence review of a local CPU baseline. It
does not request or establish:

- ALCF or facility execution;
- an allocation, award, or submission decision;
- facility fit acceptance;
- production, safety, or operational readiness;
- scientific acceptance by any party other than the signed reviewer.

## Candidate evidence

Review the identities and limits in [EVIDENCE_MANIFEST.md](EVIDENCE_MANIFEST.md).
The reviewer must verify the archive from the supplied files:

```sh
cd research/argonne-dd/sprint1/evidence
sha256sum -c alcf-lammps-baseline-2026-11-22.tar.gz.sha256
tar -xzf alcf-lammps-baseline-2026-11-22.tar.gz
cd alcf-lammps-baseline-2026-11-22
sha256sum -c SHA256SUMS
```

The archive is evidence for local structural repeatability. The sampled energy
deviation is explicitly reported-only and remains a scientific review question.
The separate D4 archive verifies as a reporting-convention comparison:
`0.00021194343357704232`, with D1 and D4 final states matching. It is not a
replacement reference or evidence of improved dynamics.

## Review questions

Record exactly one disposition for each question:

1. Is the synthetic/local reference fixture acceptable for the bounded review
   scope?
2. Is the modeled/total-energy reporting convention scientifically
   interpretable for that fixture?
3. Is the sampling cadence sufficient for the claimed repeatability question?
4. Are the `1e-10 + 1e-10 * magnitude` repeatability tolerances justified?
5. Does the measured deviation
   `0.0019341015825138006` prevent acceptance, require revision, or fall within
   a justified boundary?
6. Is 3 repetitions sufficient for this preparation claim, or must the
   protocol require more?
7. Is the recovered November 20 D4 reporting-convention set material to this
   decision, and how should its Nov 20 narrative/report link gap be
   dispositioned?

## Required reviewer output

For every question, provide:

- disposition: ACCEPT / REVISE / DECLINE / HOLD;
- evidence citation and exact artifact hash;
- rationale and uncertainty;
- any correction or rerun condition;
- review scope and eligibility basis;
- reviewer identity, date, and signature or attributable approval.

## Acceptance boundary

Sprint 1 may close only when:

- the exact Nov 22 inputs and outputs are retrievable;
- archive and internal manifests verify;
- D4 archive checks are verified and the missing Nov 20 narrative/report link is
  recovered or explicitly dispositioned;
- an eligible independent reviewer signs a criterion-level verdict;
- any revise/decline disposition carries rationale and the next authorized
  action.

Scientific acceptance of this packet does not authorize Sprint 2 scored runs,
ALCF outreach, submission, facility access, resource spending, or execution.
