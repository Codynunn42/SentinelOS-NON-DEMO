# EX-ARG-001 governed checkpoint recovery protocol — draft v0.1

**Status:** PREPARATION ONLY / NOT RUN
**Owner:** Cody Nunn
**Execution owner:** Unassigned HPC operator
**Entry gate:** Accepted Sprint 1 scientific reference and scoped local-run
authorization

## Protocol freeze pending approval

| Item | Draft requirement | Status |
| --- | --- | --- |
| Scientific reference | Keep Nov 22 unshifted and D4 shifted-energy evidence separate; select only after signed reviewer verdict | HOLD |
| LAMMPS source | Candidate from Nov 22: commit `c7ae612a9497437412cb787b78769570f48653dd` | IDENTITY VERIFIED / REFERENCE ACCEPTANCE PENDING |
| Executable | Nov 22 candidate SHA-256 `74b22e2fc3bf5da5e08f6d27ff04d76e3b0c093db31248e647a25d63a0d85b39` | IDENTITY VERIFIED / FUTURE BINARY UNAPPROVED |
| Input fixture | Nov 22 candidate input SHA-256 `e9f49494eb5c3d6d5e9cdddd56f97a14ce4836df445906107cc75d22e79c0bb5` | IDENTITY VERIFIED / REFERENCE ACCEPTANCE PENDING |
| MPI rank/thread layout | Nov 22 historical candidate: 1 MPI rank, 1 thread, CPU 0, 600-second timeout | HISTORICAL VALUE / FUTURE LAYOUT FREEZE MISSING |
| Checkpoint cadence | Nov 22 archive retains restart artifacts at steps 50 and 100 | HISTORICAL REFERENCE / CADENCE APPROVAL MISSING |
| Numerical tolerances | Nov 22 local repeatability used absolute/relative `1e-10`; future scientific/state/timing tolerances unset | HISTORICAL VALUE / ACCEPTANCE PENDING |
| Human authorization | Named approver, scope, time window, and run identity | Missing |
| Evidence destination | Authorized durable local storage and reviewer-retrievable manifest | Missing |

No row marked Missing or HOLD may be treated as execution authorization.

## Pre-run evidence contract

Before any authorized run, record:

- exact protocol and source version;
- fixture, executable, manifest, and environment hashes;
- explicit reference-set selection and prohibition on mixing Nov 22 and D4
  evidence values;
- MPI ranks, threads, affinity, job identity, and host/scheduler identity;
- checkpoint cadence, digest algorithm, and authorization scope;
- parent job ID and synthetic/authorized job ownership;
- approval record, approver, reviewer constraints, and stop conditions;
- expected outcomes and accepted tolerances for each case.

## Evidence-use boundaries

- Nov 22 structural repeatability and identity checks are verified archive
  properties, not independent scientific acceptance.
- D4 is retained as a separate energy-reporting convention comparison. The
  lower D4 value is not evidence of improved physical dynamics because D1/D4
  final states and non-energy thermo matched.
- Historical 1-rank/1-thread layout and restart steps 50/100 may seed a proposal
  but do not freeze the future local, multi-node, PBS, or Eagle layout.
- No unapproved tolerance may be copied into an expected-result assertion.

## Case matrix

| ID | Case | Preparation objective | Expected outcome if authorized | Evidence required | Invalid-run/HOLD condition | Status |
| --- | --- | --- | --- | --- | --- | --- |
| ARG-R01 | Uninterrupted control | Establish matching-layout reference state and timings | Complete attributable run matching approved reference within approved tolerances | Run identity, timing, input/executable hashes, outputs, checkpoints, validation | Missing identity/evidence, threshold breach, or unexpected execution count | NOT RUN |
| ARG-R02 | Interrupt before checkpoint verification | Test rejection of an unverified checkpoint and bounded fallback | Reject unverified checkpoint; use an earlier verified checkpoint only if explicitly authorized and reconcilable | Interrupt point, candidate/verified checkpoint digests, authorization, parent/continuation identities | Unverified checkpoint accepted, missing earlier verification, or ambiguous fallback | NOT RUN |
| ARG-R03 | Interrupt after checkpoint verification | Produce one attributable continuation from a verified checkpoint | Exactly one authorized continuation from the verified checkpoint | Verified checkpoint digest/step, parent and continuation IDs, output comparison, attempt count | Duplicate continuation, digest mismatch, or non-attributable state | NOT RUN |
| ARG-R04 | Missing or truncated checkpoint | Test rejection of invalid checkpoint material | Reject checkpoint and record reason without continuation | Missing/truncated file evidence, validation error, zero continuation evidence | Any continuation, fallback without authorization, or silent repair | NOT RUN |
| ARG-R05 | Duplicate resume or uncertain execution state | Prevent duplicate consequential continuation | At most one continuation; HOLD when execution state cannot be reconciled | Resume request IDs, attempt/execution counts, state reconciliation, authorization log | Two continuations, uncertain count, or unresolved state conflict | NOT RUN |

## Proposed outcome rules — not approved tolerances

- A result is `NOT RUN` until exact execution identity and attributable output
  evidence exist.
- A result is `INCONCLUSIVE` or `HOLD` when evidence is missing, malformed,
  ambiguous, or outside the approved scope.
- A checkpoint is eligible only after digest verification and its exact step and
  predecessor relationship are recorded.
- A continuation must be at most one consequential execution for one approved
  request and parent state.
- No result may infer scheduler, PBS, Eagle, shared-storage, or power-loss
  behavior from local synthetic runs.

## Close criteria for protocol preparation

The protocol may be marked ready for human review only when:

- the Sprint 1 reference verdict is recorded;
- every freeze field above is filled or explicitly held;
- all five cases have attributable expected outcomes and evidence fields;
- invalid-run/HOLD rules are approved;
- the authorized execution owner and approval record are named.

Preparing or reviewing this protocol does not authorize execution.
