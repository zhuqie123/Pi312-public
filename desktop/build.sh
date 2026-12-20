#!/bin/bash
set -euo pipefail
# macOS host. Supply extracted runtime directories and a clean, platform-specific npm ci dependency tree.
: "${MAC_RUNTIME:?}" "${WIN_RUNTIME:?}" "${WIN_DEPS:?}" "${STAGE:?}"
M="$STAGE/Mac/Pi312.app/Contents"
W="$STAGE/Windows/Pi312"
mkdir -p "$M/MacOS" "$M/Resources/core" "$W/core"
swiftc -O -target arm64-apple-macos14.0 -module-cache-path "${TMPDIR:-/tmp}/pi312swift" desktop/Mac.swift -o "$M/MacOS/Pi312"
cp desktop/Info.plist "$M/"
cp "$MAC_RUNTIME/bin/node" "$M/MacOS/"
cp "$WIN_RUNTIME/bin/node.exe" "$W/"
cp "$MAC_RUNTIME/LICENSE" "$W/Node-LICENSE.txt"
cp "$MAC_RUNTIME/LICENSE" "$M/Resources/Node-LICENSE.txt"
awk '{printf "%s\r\n",$0}' desktop/Pi312.cmd > "$W/Pi312.cmd"
for dst in "$M/Resources/core" "$W/core"; do
 mkdir -p "$dst/ios/Sources/StudyCore"
 cp ios/Sources/StudyCore/InterviewBank.json "$dst/ios/Sources/StudyCore/"
 cp shiye.mjs reading-progress.mjs interview.mjs teaching.mjs admissions.mjs vault-sync.mjs course-briefs.mjs course-registry.mjs kb-compiler.mjs exam-profiles.mjs mistakes.mjs agent.mjs item-check.mjs calendar.mjs course.mjs drills.mjs harness*.mjs learning.mjs lesson.mjs network.mjs outline.json package.json qbank.mjs scheduler.mjs updates.mjs server.mjs study.mjs "$dst/"
 cp -R web agent-kit shiye-clipper "$dst/"
done
cp -R node_modules "$M/Resources/core/"
cp -R "$WIN_DEPS" "$W/core/node_modules"
find "$STAGE" -name .DS_Store -delete
cp desktop/START.txt desktop/Pi312.command "$STAGE/Mac/"
cp desktop/START.txt "$W/"
codesign --force --sign - "$M/MacOS/node"
codesign --force --sign - "$M/.."
codesign --verify --strict "$M/.."
(cd "$STAGE/Mac" && COPYFILE_DISABLE=1 zip -q -X -y -r -3 "$STAGE/Pi312-v0.9.0-Mac-arm64.zip" Pi312.app START.txt Pi312.command)
(cd "$STAGE/Windows" && COPYFILE_DISABLE=1 zip -q -X -r -3 "$STAGE/Pi312-v0.9.0-Windows-x64.zip" Pi312)
