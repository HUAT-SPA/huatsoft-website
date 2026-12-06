#!/usr/bin/env bash
# 把 issues/<版本>/*.md 批量导入 GitHub Issues。
# 需要先安装并登录 gh（gh auth login），并在仓库目录下运行。
#
# 用法：
#   bash scripts/create-issues.sh                 # 预览 v0.1，不创建任何东西
#   bash scripts/create-issues.sh --apply         # 真正创建标签、里程碑和 issue
#   bash scripts/create-issues.sh v0.2 --apply    # 导入其他版本
#
# 任务卡文件格式：开头是 --- 包起来的 title / labels，后面是正文。

set -euo pipefail

VERSION="v0.1"
APPLY=0
for arg in "$@"; do
  case "$arg" in
    --apply) APPLY=1 ;;
    v*) VERSION="$arg" ;;
    *) echo "未知参数：$arg"; exit 1 ;;
  esac
done

DIR="issues/$VERSION"
[ -d "$DIR" ] || { echo "找不到目录 $DIR"; exit 1; }

label_color() {
  case "$1" in
    v0.*) echo "1d76db" ;;
    热身) echo "c5def5" ;;
    全员) echo "bfdadc" ;;
    A组) echo "f9d0c4" ;;
    B组) echo "fef2c0" ;;
    C组) echo "d4c5f9" ;;
    入门) echo "7057ff" ;;
    验收) echo "b60205" ;;
    进行中) echo "2b62e3" ;;
    待验收) echo "c98a06" ;;
    *) echo "ededed" ;;
  esac
}

field() { # field <文件> <字段名>
  sed -n '2,/^---$/p' "$1" | grep -m1 "^$2:" | sed "s/^$2:[[:space:]]*//"
}

body() { # 去掉开头的 --- 头部
  awk 'BEGIN{n=0} /^---$/ && n<2 {n++; next} n>=2 {print}' "$1"
}

ALL_LABELS=""
for f in "$DIR"/*.md; do
  ALL_LABELS="$ALL_LABELS,$(field "$f" labels)"
done
UNIQUE_LABELS=$(echo "$ALL_LABELS,进行中,待验收" | tr ',' '\n' | sed '/^$/d' | sort -u)

echo "== 版本：$VERSION"
echo "== 标签：$(echo "$UNIQUE_LABELS" | tr '\n' ' ')"
echo "== Issue："
for f in "$DIR"/*.md; do
  echo "   - $(field "$f" title)   [$(field "$f" labels)]"
done

if [ "$APPLY" -ne 1 ]; then
  echo
  echo "以上为预览。确认无误后加 --apply 真正创建。"
  exit 0
fi

command -v gh >/dev/null || { echo "未安装 gh"; exit 1; }

echo
echo "== 创建标签"
while IFS= read -r l; do
  gh label create "$l" --color "$(label_color "$l")" --force >/dev/null
  echo "   ✓ $l"
done <<< "$UNIQUE_LABELS"

echo "== 创建里程碑 $VERSION"
if ! gh api "repos/{owner}/{repo}/milestones?state=all" --jq '.[].title' | grep -qx "$VERSION"; then
  gh api "repos/{owner}/{repo}/milestones" -f title="$VERSION" >/dev/null
fi
echo "   ✓ $VERSION"

echo "== 创建 issue"
for f in "$DIR"/*.md; do
  title=$(field "$f" title)
  labels=$(field "$f" labels)
  tmp=$(mktemp)
  body "$f" > "$tmp"
  url=$(gh issue create --title "$title" --body-file "$tmp" --label "$labels" --milestone "$VERSION")
  rm -f "$tmp"
  echo "   ✓ $title → $url"
done
