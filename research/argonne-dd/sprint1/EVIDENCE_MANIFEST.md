# Sprint 1 evidence manifest — EX-ARG-001

**Prepared:** 2026-11-28  
**Scope:** Scientific evidence and reference only  
**Disposition:** Independent review required; no scientific acceptance

## Evidence set A — November 22 local CPU baseline

| Item | Identity | Verification |
|---|---|---|
| Archive | `evidence/alcf-lammps-baseline-2026-11-22.tar.gz` | Present; byte-identical to retained Nov 22 session artifact |
| Archive SHA-256 | `eb2d150c96bee25b30cc1d175692922a938bb9eb53e8b5e9d29a0efa5f758eda` | Sidecar check passed |
| Archive sidecar | `evidence/alcf-lammps-baseline-2026-11-22.tar.gz.sha256` | Portable path; check passed |
| Internal manifest | archive `SHA256SUMS` | Every archived entry passed |
| Report | `../../../benchmarks/alcf-lammps-cpu-baseline/RESULTS_2026-11-22.md` | Reported 3/3 structural repeatability; scientific acceptance pending |
| Protocol manifest SHA-256 | `db221523fb736558d24c5af06ade2fe05cd9e1c3b4dbc0bf440afd5b929a2bd1` | Recorded in run metadata and report |
| Input SHA-256 | `e9f49494eb5c3d6d5e9cdddd56f97a14ce4836df445906107cc75d22e79c0bb5` | Recorded in run metadata and report |
| Executable SHA-256 | `74b22e2fc3bf5da5e08f6d27ff04d76e3b0c093db31248e647a25d63a0d85b39` | Recorded in run metadata and report |
| Pinned source commit | `c7ae612a9497437412cb787b78769570f48653dd` | Recorded in protocol report |
| Run layout | 1 MPI rank, 1 thread, 3 repetitions, 600-second timeout, CPU 0 | Recorded in `run-metadata.txt` |
| Thermo repeatability | 11 rows; absolute/relative tolerance `1e-10` | `PASS` in retained validation result |
| Energy convention | Reported only; sampled relative deviation `0.0019341015825138006` | Scientific disposition open |

**Evidence classification:** VERIFIED for archive byte identity and checksum
integrity; REPORTED for the original execution and its scientific meaning.

## Evidence set B — November 20 D4

No artifact identifiable as the November 20 D4 bundle was found in the
repository or retained local session artifacts during the 2026-11-28 Sprint 1
inventory.

| Required item | Status | Consequence |
|---|---|---|
| D4 archive/snapshot | MISSING | Cannot bind source, digest, or contents |
| D4 checksum sidecar | MISSING | Cannot verify byte identity |
| D4 result/report | MISSING | Cannot compare with Nov 22 evidence |
| D4 provenance mapping | MISSING | Cannot attribute its relation to the baseline |

The D4 set remains distinct from Nov 22. Do not substitute the Nov 22 archive
for D4 and do not reconstruct D4 from later summaries.

## Intake gaps

1. Locate and retain the original D4 archive or record an explicit D4 retrieval
   gap.
2. Assign an eligible independent reviewer.
3. Obtain the reviewer's accept/revise/decline verdict for fixture, energy
   convention, sampling cadence, and tolerances.
4. Preserve each evidence set's provenance and do not combine their results.
