#!/usr/bin/env bash
# Reel spec check — PostToolUse hook on Write|Edit.
# When Claude writes reels-factory/reels/<id>/reel.json, compile it with the
# factory's validator (`factory check <file> --hook`):
#   errors   -> stderr + exit 2, so Claude sees them and fixes the spec at once
#   warnings -> passed to Claude as additional context (nothing is blocked)
#   fine     -> silent
set -u
input=$(cat)
file=$(printf '%s' "$input" | jq -r '.tool_input.file_path // .tool_response.filePath // empty' 2>/dev/null)

case "$file" in
  */reels-factory/reels/*/reel.json) ;;
  *) exit 0 ;;
esac
reel_dir=$(dirname "$file")
factory=$(dirname "$(dirname "$reel_dir")")
# exactly reels-factory/reels/<id>/reel.json, not something nested deeper
[ "$(basename "$(dirname "$reel_dir")")" = reels ] && [ "$(basename "$factory")" = reels-factory ] || exit 0
[ -f "$file" ] || exit 0

tsx="$factory/node_modules/.bin/tsx"
if [ ! -x "$tsx" ]; then
  jq -cn '{systemMessage: "reel.json 검증을 건너뜀: reels-factory 의존성이 없습니다 (cd reels-factory && npm install)"}'
  exit 0
fi

cd "$factory" || exit 0
errf=$(mktemp)
trap 'rm -f "$errf"' EXIT
out=$("$tsx" --no-deprecation scripts/factory.ts check "$file" --hook 2>"$errf")
code=$?

if [ "$code" -eq 0 ]; then
  if [ -n "$out" ]; then
    jq -cn --arg ctx "$out" '{hookSpecificOutput: {hookEventName: "PostToolUse", additionalContext: $ctx}}'
  fi
  exit 0
fi

if [ "$code" -ne 2 ]; then
  # the validator itself crashed: still tell Claude, with the tail of its output
  printf 'reel.json 검증기 실행 실패 (종료 코드 %s):\n' "$code" >&2
fi
{ cat "$errf"; [ -n "$out" ] && printf '%s\n' "$out"; } | tail -n 40 >&2
exit 2
