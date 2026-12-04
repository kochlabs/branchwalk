# Branchwalk's patches to gosmi

This folder is a copy of [gosmi](https://github.com/sleepinggenius2/gosmi)
**v0.4.4** (MIT, see `LICENSE`) with a small fix applied. gosmi is the library
Branchwalk uses to parse MIB files. Its `cmd/` folder was left out; nothing
else differs from upstream except what is listed here.

- **How it is used:** the top-level `go.mod` has
  `replace github.com/sleepinggenius2/gosmi => ./third_party/gosmi`, so the
  rest of the code imports gosmi as usual and gets this copy.
- **Where the changes are:** only `smi/internal/module.go`. Changed lines are
  marked `PATCH(branchwalk)`.
- **The exact change:** `branchwalk.patch`, a diff against untouched v0.4.4.
- **Tests:** `TestSMIv1Enum` in `internal/mib/repo_test.go` fails without the
  patch. It loads `internal/mib/testdata/TEST-V1-MIB.txt`, a small MIB built to
  reproduce the bug.

## Symptom

Vendor MIBs written in SMIv1 lost their enums and ranges. Values showed as raw
numbers: on a Dell VRTX, `drsServerMonitoringCapable` read `3` instead of
`basic(3)`. No error was reported; the types were silently missing.

## The bugs

All in `BuildModule`, in the loop that turns a MIB's type assignments
(`Foo ::= ...`) into gosmi types.

### 1. One unresolvable type dropped every type after it

For each type the loop looks up its parent type. When the parent wasn't found,
upstream did:

```go
if parentType == nil {
    // What do we do here?
    break
}
```

`break` leaves the whole loop, so every later type in the module was dropped.

**Fix:** set that type aside and carry on.

### 2. Forward references and textual-convention parents were refused

- Types were processed strictly top to bottom, so a type whose parent is
  defined later in the same file never resolved.
- Upstream also aborted when the parent was a TEXTUAL-CONVENTION:

  ```go
  if parentType.Decl == types.DeclTextualConvention {
      // This is invalid
      break
  }
  ```

  The SMIv2 rules discourage deriving a type from a textual convention, but
  real MIBs do it constantly. DELL-RAC-MIB's very first type is
  `DellString ::= DisplayString (SIZE (0..1023))`, and `DisplayString` is a
  textual convention, so this check discarded *every* type in that MIB.

**Fix:** textual-convention parents are accepted. Unresolved types are retried
in further passes until a pass resolves nothing new, so the order of
definitions in the file no longer matters. Types that never resolve are
skipped; the rest of the module still loads.

### 3. Derived types didn't inherit DISPLAY-HINT

A type derived from e.g. `DisplayString` or `MacAddress` lost the parent's
DISPLAY-HINT, which controls how values are formatted (text vs hex, MAC
layout).

**Fix:** a derived type takes its parent's hint unless it declares its own.

## Related workaround outside this folder

gosmi also classifies SMIv1 table columns as plain scalars, so its column
lookup returns nothing for tables in those MIBs, which meant tables with no
columns. That one is handled in Branchwalk's own code rather than here:
`nodeKind`, `rowColumns` and `rowIndex` in `internal/mib/tree.go` treat a
"scalar" whose parent is a table row as a column and walk the row's children
directly. Covered by `TestSMIv1Table`.

## Updating gosmi

1. Replace this folder's contents with the new release, leaving out `cmd/`.
2. Re-apply the fix: `patch -p1 < branchwalk.patch` (run inside this folder).
   If upstream has fixed the loop, the patch will fail or be unnecessary; check
   the tests instead.
3. Run `go test ./internal/...` from the repo root.

## Removing this copy

Once a gosmi release fixes the type loop, delete this folder and the `replace`
line in `go.mod`, run `go mod tidy`, and confirm `TestSMIv1Enum` still passes.
