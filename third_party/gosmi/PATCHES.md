# Local patches to gosmi v0.4.4

Upstream: https://github.com/sleepinggenius2/gosmi (MIT, see LICENSE).
Used via `replace` in the top-level go.mod. Search for `PATCH(mib-browser)`.

1. `smi/internal/module.go` (BuildModule, type loop): upstream `break`s out of
   the loop when a type assignment's parent can't be resolved or is a
   TEXTUAL-CONVENTION, dropping every later type in the module. Vendor SMIv1
   MIBs hit this constantly (e.g. Dell's `DellString ::= DisplayString (SIZE (0..1023))`),
   losing all their enums and ranges. Now: TC parents are allowed, unresolvable
   types are skipped rather than aborting, and types are retried in passes so
   forward references resolve.
2. Same loop: derived types inherit the parent's DISPLAY-HINT.

Drop this directory and the `replace` once fixed upstream.
