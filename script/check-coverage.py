#!/usr/bin/env python3
"""Fail CI when a production source file has missing or incomplete Foundry coverage."""

import re
import sys
from pathlib import Path

root = Path(__file__).resolve().parent.parent
sources = {str(path.relative_to(root)) for path in (root / "src").rglob("*.sol")}
report = Path(sys.argv[1]).read_text(encoding="utf-8")
covered = set()
failures = []

for line in report.splitlines():
    if not line.startswith("|"):
        continue
    name, *metrics = (part.strip() for part in line.strip("|").split("|"))
    if name not in sources:
        continue
    coverages = [re.search(r"\((\d+)/(\d+)\)", metric) for metric in metrics]
    if len(coverages) != 4 or any(value is None for value in coverages):
        failures.append(f"{name} is missing a coverage metric")
        continue
    covered.add(name)
    for label, counts in zip(("lines", "statements", "branches", "functions"), coverages):
        hit, total = map(int, counts.groups())
        if hit != total:
            failures.append(f"{name} {label}: {hit}/{total}")

for name in sorted(sources - covered):
    failures.append(f"{name} is missing from the report")

if not sources or failures:
    raise SystemExit("\n".join(failures) or "No production sources found")

print(f"Full measured line, statement, branch, and function coverage for {len(covered)} production files.")
