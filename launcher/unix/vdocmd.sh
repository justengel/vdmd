#!/bin/sh
# vdocmd.sh - open a .vdocmd file in the browser on macOS or Linux.
# Needs only POSIX sh plus awk (macOS and virtually every Linux ship awk).
# Usage: ./vdocmd.sh <file.vdocmd> [--browser <app-or-exe>] [--no-open] [--out <file.html>]
# Writes a self-contained viewer page (vdocmd-viewer.html with the document embedded)
# to the temp folder and opens it in the default browser. No Node, no server.
set -eu
HERE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)

die() { echo "vdocmd: $*" >&2; exit 2; }
usage() { echo 'usage: vdocmd.sh <file.vdocmd> [--browser <app-or-exe>] [--no-open] [--out <file.html>]'; }

FILE=""; BROWSER=""; OUT=""; NOOPEN=0
while [ $# -gt 0 ]; do
  case "$1" in
    --browser) [ $# -ge 2 ] || die '--browser needs a value'; BROWSER=$2; shift ;;
    --browser=*) BROWSER=${1#--browser=} ;;
    --out) [ $# -ge 2 ] || die '--out needs a value'; OUT=$2; shift ;;
    --out=*) OUT=${1#--out=} ;;
    --no-open) NOOPEN=1 ;;
    -h|--help) usage; exit 0 ;;
    -*) die "unknown option: $1" ;;
    *) [ -z "$FILE" ] || die "extra argument: $1"; FILE=$1 ;;
  esac
  shift
done
[ -n "$FILE" ] || { usage; exit 2; }
[ -f "$FILE" ] || die "cannot read $FILE"
TEMPLATE="$HERE/vdocmd-viewer.html"
[ -f "$TEMPLATE" ] || die "viewer template not found: $TEMPLATE"
command -v awk >/dev/null 2>&1 || die 'needs awk'

case "$FILE" in
  /*) DOC=$FILE ;;
  *) DOC=$(pwd)/$FILE ;;
esac
DOCDIR=$(dirname -- "$DOC")
DOCNAME=$(basename -- "$DOC")

WORK=$(mktemp -d "${TMPDIR:-/tmp}/vdocmd-build.XXXXXX")
trap 'rm -rf "$WORK"' EXIT
MARK=$(printf '\356\200\200')

strip_bom() {
  if [ "$(head -c 3 -- "$1" | od -An -tx1 | tr -d ' \n')" = "efbbbf" ]; then tail -c +4 -- "$1"; else cat -- "$1"; fi
}
ends_nl() { if [ -s "$1" ] && [ "$(tail -c 1 -- "$1" | od -An -tx1 | tr -d ' \n')" = "0a" ]; then echo 1; else echo 0; fi; }
cat -- "$DOC" > "$WORK/src"   # a BOM is kept, as the Node builder keeps it
if LC_ALL=C grep -q "$MARK" "$WORK/src" 2>/dev/null; then die "$DOCNAME contains the reserved character U+E000"; fi
LASTNL=$(ends_nl "$WORK/src")

# Protect-Embedded: insert U+E000 after "<" before "/script" or "!--" (any case),
# the same escape as scripts/build-viewer.js. The viewer removes it again.
cat > "$WORK/protect.awk" <<'AWK'
function prot(s,   out, i, n, low) {
  out = ""; n = length(s); i = 1
  while (i <= n) {
    if (substr(s, i, 1) == "<") {
      low = tolower(substr(s, i + 1))
      if (index(low, "/script") == 1 || index(low, "!--") == 1) { out = out "<" MARK; i++; continue }
    }
    out = out substr(s, i, 1); i++
  }
  return out
}
{ printf "%s%s", (NR > 1 ? "\n" : ""), prot($0) }
END { if (NR > 0 && LASTNL == "1") printf "\n" }
AWK
LC_ALL=C awk -v MARK="$MARK" -v LASTNL="$LASTNL" -f "$WORK/protect.awk" "$WORK/src" > "$WORK/src.prot"

html_attr() { printf '%s' "$1" | sed -e 's/&/\&amp;/g' -e 's/"/\&quot;/g' -e 's/</\&lt;/g' -e 's/>/\&gt;/g'; }

# Theme refs: front matter "theme:" and "theme=" on ::: section openers.
{
  awk 'NR == 1 { sub(/\r$/, ""); if ($0 != "---") exit; next } { sub(/\r$/, "") } $0 == "---" || $0 == "..." { exit } /^theme:[ \t]*/ { sub(/^theme:[ \t]*/, ""); sub(/[ \t]+$/, ""); print }' "$WORK/src"
  grep -E '^[[:space:]]*:{3,}' "$WORK/src" 2>/dev/null | grep -oE '(^|[[:space:]])theme[[:space:]]*=[[:space:]]*("[^"]*"|'"'"'[^'"'"']*'"'"'|[^[:space:]"}]+)' | sed -E 's/^[[:space:]]*theme[[:space:]]*=[[:space:]]*//' || true
} | sed -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'\$/\1/" > "$WORK/refs"

: > "$WORK/themes"
: > "$WORK/seen"
while IFS= read -r ref || [ -n "$ref" ]; do
  [ -n "$ref" ] || continue
  if grep -qxF -- "$ref" "$WORK/seen"; then continue; fi
  printf '%s\n' "$ref" >> "$WORK/seen"
  found=""
  case "$ref" in
    *\\*) continue ;;
    */*)
      for c in "$DOCDIR/$ref" "$DOCDIR/$ref.theme.json"; do
        case "$ref" in *.json) [ "$c" = "$DOCDIR/$ref.theme.json" ] && continue ;; esac
        if [ -f "$c" ]; then found=$c; break; fi
      done ;;
    *)
      if printf '%s' "$ref" | grep -qE '^[A-Za-z0-9_-]+$'; then
        low=$(printf '%s' "$ref" | tr 'A-Z' 'a-z')
        for c in "$DOCDIR/$ref.theme.json" "$DOCDIR/$low.theme.json"; do
          if [ -f "$c" ]; then found=$c; break; fi
        done
      fi ;;
  esac
  [ -n "$found" ] || continue
  case "$(CDPATH= cd -- "$(dirname -- "$found")" && pwd -P)/" in "$(CDPATH= cd -- "$DOCDIR" && pwd -P)"/*) ;; *) continue ;; esac
  strip_bom "$found" > "$WORK/theme.json"
  head -c 64 -- "$WORK/theme.json" | grep -qE '^[[:space:]]*[\[{]' || continue
  if LC_ALL=C grep -q "$MARK" "$WORK/theme.json"; then continue; fi
  # compact the JSON the way JSON.stringify does (drop whitespace outside strings)
  LC_ALL=C awk '
    BEGIN { instr = 0; esc = 0 }
    {
      line = $0; sub(/\r$/, "", line); n = length(line)
      for (i = 1; i <= n; i++) {
        c = substr(line, i, 1)
        if (instr) {
          printf "%s", c
          if (esc) esc = 0
          else if (c == "\\") esc = 1
          else if (c == "\"") instr = 0
        } else if (c == "\"") { instr = 1; printf "%s", c }
        else if (c != " " && c != "\t" && c != "\n") printf "%s", c
      }
    }' "$WORK/theme.json" > "$WORK/theme.min" && mv "$WORK/theme.min" "$WORK/theme.json"
  TNL=0
  LC_ALL=C awk -v MARK="$MARK" -v LASTNL="$TNL" -f "$WORK/protect.awk" "$WORK/theme.json" > "$WORK/theme.prot"
  safe=$(printf '%s' "$ref" | tr -cd 'A-Za-z0-9_./-')
  printf '<script type="application/json" data-vd-theme-ref="%s">' "$(html_attr "$safe")" >> "$WORK/themes"
  cat "$WORK/theme.prot" >> "$WORK/themes"
  printf '</script>\n' >> "$WORK/themes"
done < "$WORK/refs"

{
  cat "$WORK/themes"
  printf '<script type="text/vdocmd" id="vdocmd-src" data-name="%s">\n' "$(html_attr "$DOCNAME")"
  cat "$WORK/src.prot"
  printf '</script>'
} > "$WORK/insert"

MERMAID='<script type="text/plain" id="vdocmd-mermaid">'
if grep -qF '<!--VDOCMD_SOURCE-->' "$TEMPLATE"; then MODE=placeholder
elif [ "$(grep -oF "$MERMAID" "$TEMPLATE" | wc -l | tr -d ' ')" = "1" ]; then MODE=mermaid
else die 'viewer template: cannot find where to embed the document'; fi

if command -v sha1sum >/dev/null 2>&1; then H=$(printf '%s' "$DOC" | sha1sum | cut -c1-10)
elif command -v shasum >/dev/null 2>&1; then H=$(printf '%s' "$DOC" | shasum | cut -c1-10)
else H=$(printf '%s' "$DOC" | cksum | tr -cd '0-9' | cut -c1-10); fi
STEM=$(printf '%s' "$DOCNAME" | sed -e 's/\.[^.]*$//' -e 's/[^A-Za-z0-9_.-]/_/g')
[ -n "$STEM" ] || STEM=document
if [ -n "$OUT" ]; then
  case "$OUT" in /*) OUTPATH=$OUT ;; *) OUTPATH=$(pwd)/$OUT ;; esac
  OUTDIR=$(dirname -- "$OUTPATH")
else
  OUTDIR="${TMPDIR:-/tmp}/vdocmd-open/$STEM-$H"
  OUTPATH="$OUTDIR/$STEM.html"
fi
mkdir -p -- "$OUTDIR"

LC_ALL=C awk -v mode="$MODE" -v ins="$WORK/insert" -v mer="$MERMAID" '
  function emit_insert(   line, first) {
    first = 1
    while ((getline line < ins) > 0) { if (!first) printf "\n"; printf "%s", line; first = 0 }
    close(ins)
  }
  function flush_prev() { if (have) printf "%s\n", prev; have = 0 }
  BEGIN { done = 0; have = 0 }
  {
    if (!done && mode == "placeholder" && index($0, "<!--VDOCMD_SOURCE-->")) {
      flush_prev()
      i = index($0, "<!--VDOCMD_SOURCE-->")
      printf "%s", substr($0, 1, i - 1); emit_insert()
      printf "%s\n", substr($0, i + length("<!--VDOCMD_SOURCE-->"))
      done = 1; next
    }
    if (!done && mode == "mermaid" && index($0, mer)) {
      # the built viewer kept one empty line where the placeholder was; drop it
      if (have && prev == "") have = 0
      flush_prev()
      emit_insert(); printf "\n"; done = 1
    }
    flush_prev()
    prev = $0; have = 1
  }
  END { flush_prev() }' "$TEMPLATE" > "$OUTPATH"

# Copy local images the document references next to the page.
{
  grep -oE '!\[[^]]*\]\([[:space:]]*<?[^)[:space:]>]+' "$WORK/src" 2>/dev/null | sed -E 's/^!\[[^]]*\]\([[:space:]]*<?//' || true
  grep -oiE "<img[^>]*[[:space:]]src=[\"'][^\"']+[\"']" "$WORK/src" 2>/dev/null | sed -E "s/^.*[sS][rR][cC]=[\"']//; s/[\"']\$//" || true
} | while IFS= read -r r; do
  [ -n "$r" ] || continue
  case "$r" in [A-Za-z]*:*) continue ;; //*) continue ;; /*) continue ;; *..*) continue ;; esac
  if [ -f "$DOCDIR/$r" ]; then
    mkdir -p -- "$OUTDIR/$(dirname -- "$r")"
    cp -- "$DOCDIR/$r" "$OUTDIR/$r"
  fi
done

printf '%s\n' "$OUTPATH"
[ "$NOOPEN" = 1 ] && exit 0

if [ -n "$BROWSER" ]; then
  case "$(uname -s)" in
    Darwin) open -a "$BROWSER" "$OUTPATH" ;;
    *) "$BROWSER" "$OUTPATH" >/dev/null 2>&1 & ;;
  esac
elif [ "$(uname -s)" = Darwin ]; then open "$OUTPATH"
elif command -v xdg-open >/dev/null 2>&1; then xdg-open "$OUTPATH" >/dev/null 2>&1 &
else echo "vdocmd: open this file in your browser: $OUTPATH" >&2
fi
exit 0
