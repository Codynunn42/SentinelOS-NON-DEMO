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

## Evidence set B — November 20 D4 candidate

| Item | Identity | Verification |
|---|---|---|
| Archive | `evidence/alcf-lammps-energy-diagnostics-evidence.tar.gz` | Present; sidecar check passed |
| Archive SHA-256 | `cf32524a9a6884c46ef7140d116c0935e6cd2ca1e039f1f062a9963fee86f834` | Sidecar check passed |
| Archive sidecar | `evidence/alcf-lammps-energy-diagnostics-evidence.tar.gz.sha256` | Portable path; check passed |
| Diagnostic kit manifest | archive `alcf-energy-diagnostics.xCbYbR/alcf-energy-diagnostics/SHA256SUMS` | 13/13 entries passed |
| Per-trial outputs | archive `alcf-energy-diagnostics-run1/*/outputs.sha256` | 15/15 trial manifests passed |
| D4 input SHA-256 | `2193b8c75c505db24d8909572d9fe49ab575daac1b36f1775c76c6753d5879d4` | Matched in all three D4 runs |
| D4 result SHA-256, run 1 | `33f4d05c0da571c7445c91952013d155096d64f1e3ab7f8893eca7ae2349b84b` | Exact retained result verified |
| D4 repeatability | D4-r1/r2/r3 completed with identical sampled relative result `0.00021194343357704232` | Reported 3/3 structural repeatability |
| State comparison | D1 versus D4: zero position/velocity differences; non-energy thermo matched in 3/3 | Reporting-convention sensitivity, not improved dynamics |

The retained diagnostic runs are dated November 2 inside the archive and are
carried into a November 20 D4 report candidate. The
`ALCF_LAMMPS_CPU_Baseline_Report_2026-11-20.md` narrative file itself was not
found in the local packet. Its absence is non-blocking for byte-level archive
verification but remains a provenance/document-link gap.

The D4 set remains distinct from Nov 22. The lower reported energy value must
not be interpreted as improved physical dynamics; the archive records a changed
energy-reporting convention while D1 and D4 final states remained identical.

## Intake gaps

1. Link or formally gap the Nov 20 D4 narrative report.
2. Assign an eligible independent reviewer.
3. Confirm reviewer retrieval of the exact PR head and both archives.
4. Obtain the reviewer's accept/revise/decline verdict for fixture, energy
   convention, sampling cadence, and tolerances.
5. Preserve each evidence set's provenance and do not combine their results.
