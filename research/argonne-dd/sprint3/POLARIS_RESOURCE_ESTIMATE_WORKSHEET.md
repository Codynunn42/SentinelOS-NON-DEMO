# EX-ARG-001 Polaris resource-estimate worksheet

**Research path:** B — GPU numerical portability and performance
**Status:** Planning worksheet / quantity undetermined
**Relationship:** Separate from Crux/Eagle; never reuse its 40 node-hour or
25 GiB estimate

## Scientific question

Can the reviewed CPU reference and exact tolerances be reproduced on a
one-node Polaris GPU/Kokkos/MPI path, and what facility-specific performance and
portability evidence is needed for a bounded comparison?

## Calculator inputs

| Input | Value | Status / required source |
| --- | ---: | --- |
| Build/setup node-hours | Unknown | Author-approved estimate or measured one-node setup; value includes node count as stated |
| Calibration node-hours | Unknown | Authorized measured/calculated calibration plan; node-hours unit |
| Number of trial runs | Unknown | Scientific reviewer decision |
| Minutes per trial | Unknown | Pinned executable benchmark measurement |
| Node count | 1 | Proposed initial scope only |
| Planning contingency | 25% | Illustrative only; reviewer/owner must confirm |
| Separate storage requirement | Unknown | Polaris scratch/transfer policy and output retention |
| GPU software versions | Unknown | Pinned MPI/Kokkos/CUDA/compiler stack |
| Input source/date | Unknown | Required for every entered estimate; no inherited Crux value |

## Formula

`trial node-hours = node count × trial count × minutes per trial ÷ 60`

`subtotal node-hours = build/setup node-hours + calibration node-hours + trial node-hours`

`planning total = subtotal × (1 + contingency rate)`

Current computed total: **undetermined** because the source inputs are unknown.
Build/setup and calibration inputs must already be expressed in node-hours; the
trial term is the only value converted from minutes.

Every populated input requires a source, date, owner, and qualification basis.
No default from the Crux/Eagle worksheet may be copied into this calculator.

## Facility-fit outputs

The worksheet must eventually retain:

- CPU/GPU fixture identity and expected scientific equivalence;
- exact build and executable hashes;
- one-node scheduler command and charging interpretation;
- trial count and actual duration;
- numerical difference metrics and accepted tolerances;
- storage and retention need;
- performance result with explicit comparability limits;
- reviewer verdict and expansion conditions.

Multi-node expansion remains conditional on an independently reviewed
one-node result and separate facility/resource justification.

No unverified input, changed GPU stack, or unresolved numerical-tolerance
question may be converted into a facility requirement. Outreach, submission,
spending, access, and execution remain unauthorized.
