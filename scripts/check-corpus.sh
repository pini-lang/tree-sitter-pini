#!/usr/bin/env bash
# scripts/check-corpus.sh — 合法语料无 ERROR 门禁：解析三组语料，出现 ERROR/MISSING 即失败。
set -uo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
bootstrap="${PINI_BOOTSTRAP_DIR:-$root/../pini-bootstrap}"
swift="${PINI_SWIFT_DIR:-$root/../pini-swift}"

if ! command -v tree-sitter >/dev/null 2>&1; then
    echo "行不通  缺 tree-sitter CLI" >&2
    exit 1
fi
for dir in "$bootstrap" "$swift"; do
    if [ ! -d "$dir" ]; then
        echo "行不通  缺语料目录 $dir" >&2
        exit 1
    fi
done
if [ ! -d "$bootstrap/packages" ] || [ ! -d "$bootstrap/lsp" ] || [ ! -d "$swift/examples" ]; then
    echo "行不通  语料目录结构不符，检查 PINI_BOOTSTRAP_DIR 与 PINI_SWIFT_DIR" >&2
    exit 1
fi

cd "$root" || exit 1
tmp="$(mktemp)"
trap 'rm -f "$tmp"' EXIT
: > "$tmp"

# 合法语料：conformance 中 category=legal 且 kind=pass 的用例目录下全部 .pini。
for toml in "$bootstrap"/tests/conformance/cases/*/case.toml; do
    [ -f "$toml" ] || continue
    if grep -q -E '^category = "legal"' "$toml" && grep -q -E '^kind = "pass"' "$toml"; then
        find "$(dirname "$toml")" -name '*.pini' -type f | sort >> "$tmp"
    fi
done
# 70 个顶层示例与自举仓自身源文件。
find "$swift/examples" -maxdepth 1 -name '*.pini' -type f | sort >> "$tmp"
find "$bootstrap/packages" "$bootstrap/stdlib" "$bootstrap/lsp" -name '*.pini' -type f | sort >> "$tmp"

total=0
failed=0
while IFS= read -r file; do
    total=$((total + 1))
    if ! tree-sitter parse -q "$file" >/dev/null 2>&1; then
        failed=$((failed + 1))
        echo "ERROR  $file" >&2
    fi
done < "$tmp"

if [ "$failed" -ne 0 ]; then
    echo "行不通  合法语料解析失败 $failed/$total 个" >&2
    exit 1
fi
echo "通过  合法语料 $total 个全部无 ERROR"
