#!/bin/sh
# usage: tools/bump-version.sh  -> next version in js/version.js and sw.js (phones re-download the app)
set -e
cd "$(dirname "$0")/.."
next=$(( $(sed -n 's/^export const APP_VERSION = \([0-9]*\);/\1/p' js/version.js) + 1 ))
sed -i '' "s/^export const APP_VERSION = .*/export const APP_VERSION = $next;/" js/version.js
sed -i '' "s/^export const APP_DATE = .*/export const APP_DATE = '$(date +%Y-%m-%d)';/" js/version.js
sed -i '' "s/^const VERSION = 'pattern-deck-v[0-9]*';/const VERSION = 'pattern-deck-v$next';/" sw.js
echo "version $next"
