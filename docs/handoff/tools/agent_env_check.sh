#!/usr/bin/env bash
# Read-only check: is this Mac in good shape for a 3B or a 7B local model run?
# Thresholds are rules of thumb for an 8 GiB Apple Silicon Mac, not measured limits.
free_pct=$(memory_pressure 2>/dev/null | awk -F': ' '/free percentage/{gsub(/%/,"",$2); print $2+0}')
swap=$(sysctl -n vm.swapusage 2>/dev/null)
heavy=$(ps -axo comm= | grep -iE 'docker|xcode|simulator|android studio|qemu|chrome|firefox|safari|slack|zoom' | sed 's#.*/##' | sort -u | tr '\n' ' ')
echo "memory free: ${free_pct:-unknown}%   (higher is better)"
echo "swap:        ${swap:-unknown}"
echo "heavy apps running: ${heavy:-none}"
echo "disk (home): $(df -h "$HOME" | awk 'NR==2{print $4" free of "$2}')"
for v in /Volumes/*; do [ "$v" = "/Volumes/Macintosh HD" ] || echo "volume:      $v  $(df -h "$v" | awk 'NR==2{print $4" free of "$2}')"; done
echo "node:        $(node -v 2>/dev/null || echo missing)   (Mobile needs v24)"
echo "ollama:      $(command -v ollama || echo not installed)   OLLAMA_MODELS=${OLLAMA_MODELS:-unset}"
ok3=no; ok7=no
[ "${free_pct:-0}" -ge 35 ] && ok3=yes
[ "${free_pct:-0}" -ge 60 ] && [ -z "$heavy" ] && ok7=yes
echo "---"
echo "3B model OK now: $ok3"
echo "7B model OK now: $ok7   (needs about 60% free and no heavy apps; otherwise close apps or restart the Mac)"
