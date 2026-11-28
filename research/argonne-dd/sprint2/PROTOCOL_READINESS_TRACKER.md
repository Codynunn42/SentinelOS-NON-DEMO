# EX-ARG-001 Sprint 2 readiness tracker

**Current status:** 0/10 preparation gates complete for execution readiness

| # | Gate | Status | Evidence / blocker |
| ---: | --- | --- | --- |
| 1 | Accepted scientific reference | HOLD | Independent scientific verdict pending |
| 2 | Pinned LAMMPS source and executable | IDENTITY VERIFIED / acceptance pending | Nov 22 source `c7ae612a9497437412cb787b78769570f48653dd` and executable SHA-256 `74b22e2fc3bf5da5e08f6d27ff04d76e3b0c093db31248e647a25d63a0d85b39`; future binary not accepted |
| 3 | Frozen input fixture and configuration | IDENTITY VERIFIED / acceptance pending | Nov 22 input SHA-256 `e9f49494eb5c3d6d5e9cdddd56f97a14ce4836df445906107cc75d22e79c0bb5`; D4 kept separate; scientific convention unresolved |
| 4 | MPI rank and thread layout | Historical value only / future freeze missing | Nov 22: 1 rank, 1 thread, CPU 0, 600-second timeout; not an approved recovery layout |
| 5 | Checkpoint cadence | Historical reference / approval missing | Nov 22 retains steps 50 and 100; cadence and PBS/Eagle behavior not approved |
| 6 | Scientific numerical tolerances | HOLD / historical value recorded | Nov 22 used `1e-10` absolute/relative local thermo tolerance; future scientific/state/timing tolerances unset |
| 7 | Human authorization record | Missing | Approver, scope, and window unassigned |
| 8 | Expected and observed outcome definitions | Drafted / NOT RUN | ARG-R01 through ARG-R05 defined; no observations |
| 9 | Invalid-run and HOLD criteria | Drafted / unapproved | Defined in protocol; requires reviewer/authority disposition |
| 10 | Evidence retention and checksum requirements | Drafted / unapproved | Archive manifests required; destination and retrievability pending |

Identity verification does not advance execution readiness. The score remains
0/10 because no gate is accepted as an approved execution prerequisite. No
scored recovery trial may start while any required gate remains unresolved.
