#!/usr/bin/env bash
# Plan B for the live AI segment: drop in the payroll contract written during rehearsal.
# It lives in deck/, outside contracts/, so the live Claude Code run can't find it.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
contracts="$here/../../contracts"
cp "$here/ConfidentialPayroll.sol" "$contracts/src/"
cp "$here/ConfidentialPayroll.t.sol" "$contracts/test/"
echo "Restored ConfidentialPayroll into contracts/src/ and contracts/test/"
