<#
  vdocmd.ps1 - open a .vdocmd file in the browser. Needs only Windows PowerShell 5.1.
  Usage: vdocmd.cmd <file.vdocmd> [--browser brave|chrome|edge|firefox|<path-to-exe>] [--no-open] [--out <file.html>]
  Writes a self-contained viewer page (vdocmd-viewer.html with the document embedded)
  to %TEMP%\vdocmd-open\ and opens it in the default browser. No Node, no server.
#>
param(
  [Parameter(Position = 0)][string]$File,
  [string]$Browser,
  [string]$Out,
  [switch]$NoOpen,
  [Parameter(ValueFromRemainingArguments = $true)][string[]]$Rest
)

$ErrorActionPreference = 'Stop'
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$NL = [string][char]10

function Fail([string]$msg, [int]$code = 2) {
  [Console]::Error.WriteLine("vdocmd: $msg")
  exit $code
}

# Options may arrive as remaining arguments (vdocmd.cmd file --browser brave).
$all = @()
if ($Rest) { $all += $Rest }
for ($i = 0; $i -lt $all.Count; $i++) {
  $a = [string]$all[$i]
  if ($a -eq '--browser' -and $i + 1 -lt $all.Count) { $Browser = [string]$all[$i + 1]; $i++ }
  elseif ($a -like '--browser=*') { $Browser = $a.Substring(10) }
  elseif ($a -eq '--no-open') { $NoOpen = $true }
  elseif ($a -eq '--out' -and $i + 1 -lt $all.Count) { $Out = [string]$all[$i + 1]; $i++ }
  elseif (-not $File -and -not $a.StartsWith('-')) { $File = $a }
  else { Fail "unknown option or extra argument: $a" }
}

if (-not $File) {
  Write-Output 'usage: vdocmd <file.vdocmd> [--browser brave|chrome|edge|firefox|<exe>] [--no-open] [--out <file.html>]'
  exit 2
}
if (-not (Test-Path -LiteralPath $File -PathType Leaf)) { Fail "cannot read $File" }
$DocPath = (Resolve-Path -LiteralPath $File).ProviderPath
$DocDir = Split-Path -Parent $DocPath
$DocName = Split-Path -Leaf $DocPath

$Template = Join-Path $Here 'vdocmd-viewer.html'
if (-not (Test-Path -LiteralPath $Template)) { Fail "viewer template not found: $Template" }

$Utf8 = New-Object System.Text.UTF8Encoding($false)
$Src = [IO.File]::ReadAllText($DocPath, [Text.Encoding]::UTF8)
$Viewer = [IO.File]::ReadAllText($Template, [Text.Encoding]::UTF8)

# Same embedding escape as scripts/build-viewer.js: "<" + U+E000 before
# "/script" or "!--", which the viewer removes again. "</script>" inside the
# document can then never end the script tag.
$Mark = [string][char]0xE000
if ($Src.Contains($Mark)) { Fail "$DocName contains the reserved character U+E000" }
function Protect-Embedded([string]$text) {
  return [regex]::Replace($text, '<(/script|!--)', ('<' + $Mark + '$1'), 'IgnoreCase')
}
function Html-Attr([string]$text) {
  return $text.Replace('&', '&amp;').Replace('"', '&quot;').Replace('<', '&lt;').Replace('>', '&gt;')
}

# Theme files the document names: front matter "theme:" and "theme=" on ::: section openers.
$Refs = New-Object System.Collections.Generic.List[string]
$DocLines = $Src -split "\r?\n"
if ($DocLines.Count -gt 0 -and $DocLines[0].Trim() -eq '---') {
  for ($i = 1; $i -lt $DocLines.Count; $i++) {
    if ($DocLines[$i].Trim() -eq '---' -or $DocLines[$i].Trim() -eq '...') { break }
    $m = [regex]::Match($DocLines[$i], '^theme:\s*(.+?)\s*$')
    if ($m.Success) { $Refs.Add($m.Groups[1].Value.Trim('"', "'")) }
  }
}
foreach ($m in [regex]::Matches($Src, '(?m)^\s*:{3,}.*?\btheme\s*=\s*("[^"]*"|''[^'']*''|[^\s}]+)')) {
  $Refs.Add($m.Groups[1].Value.Trim('"', "'"))
}

$ThemeTags = ''
$Seen = @{}
foreach ($ref in $Refs) {
  if (-not $ref -or $Seen.ContainsKey($ref)) { continue }
  $Seen[$ref] = $true
  $candidates = @()
  if ($ref -match '[\\/]') {
    $rel = $ref -replace '/', '\'
    $candidates += (Join-Path $DocDir $rel)
    if (-not $rel.EndsWith('.json')) { $candidates += (Join-Path $DocDir ($rel + '.theme.json')) }
  } elseif ($ref -match '^[\w-]+$') {
    $candidates += (Join-Path $DocDir ($ref + '.theme.json'))
    $candidates += (Join-Path $DocDir ($ref.ToLowerInvariant() + '.theme.json'))
  }
  foreach ($c in $candidates) {
    if (Test-Path -LiteralPath $c -PathType Leaf) {
      $full = (Resolve-Path -LiteralPath $c).ProviderPath
      if (-not $full.StartsWith($DocDir, [StringComparison]::OrdinalIgnoreCase)) { break }
      $json = [IO.File]::ReadAllText($full, [Text.Encoding]::UTF8)
      if ($json.Length -gt 0 -and $json[0] -eq [char]0xFEFF) { $json = $json.Substring(1) }
      $parsed = $null
      try { $parsed = $json | ConvertFrom-Json } catch { break }
      # compact like JSON.stringify: drop whitespace outside strings
      $sb = New-Object System.Text.StringBuilder
      $inStr = $false; $esc = $false
      foreach ($ch in $json.ToCharArray()) {
        if ($inStr) {
          [void]$sb.Append($ch)
          if ($esc) { $esc = $false } elseif ($ch -eq '\') { $esc = $true } elseif ($ch -eq '"') { $inStr = $false }
        } elseif ($ch -eq '"') { $inStr = $true; [void]$sb.Append($ch) }
        elseif ($ch -ne ' ' -and $ch -ne [char]9 -and $ch -ne [char]10 -and $ch -ne [char]13) { [void]$sb.Append($ch) }
      }
      $json = $sb.ToString()
      $safeRef = ($ref -replace '[^\w./-]', '')
      $ThemeTags += '<script type="application/json" data-vd-theme-ref="' + (Html-Attr $safeRef) + '">' + (Protect-Embedded $json) + '</script>' + $NL
      break
    }
  }
}

$SourceTag = '<script type="text/vdocmd" id="vdocmd-src" data-name="' + (Html-Attr $DocName) + '">' + $NL + (Protect-Embedded $Src) + '</script>'
$Insert = $ThemeTags + $SourceTag
$MermaidTag = '<script type="text/plain" id="vdocmd-mermaid">'
if ($Viewer.Contains('<!--VDOCMD_SOURCE-->')) {
  $Page = $Viewer.Replace('<!--VDOCMD_SOURCE-->', $Insert)
} elseif (([regex]::Matches($Viewer, [regex]::Escape($MermaidTag))).Count -eq 1) {
  $at = $Viewer.IndexOf($MermaidTag)
  # the built viewer kept one empty line where the placeholder was; drop it
  $pre = $at
  if ($at -ge 2 -and $Viewer.Substring($at - 2, 2) -eq ($NL + $NL)) { $pre = $at - 1 }
  $Page = $Viewer.Substring(0, $pre) + $Insert + $NL + $Viewer.Substring($at)
} else { Fail 'viewer template: cannot find where to embed the document' }

# Output folder: %TEMP%\vdocmd-open\<name>-<hash of full path>\
$sha = [Security.Cryptography.SHA1]::Create()
$hash = (($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($DocPath.ToLowerInvariant())) | ForEach-Object { $_.ToString('x2') }) -join '').Substring(0, 10)
$stem = [IO.Path]::GetFileNameWithoutExtension($DocName) -replace '[^\w.-]+', '_'
if (-not $stem) { $stem = 'document' }
if ($Out) {
  if ([IO.Path]::IsPathRooted($Out)) { $OutPath = [IO.Path]::GetFullPath($Out) }
  else { $OutPath = [IO.Path]::GetFullPath((Join-Path (Get-Location).ProviderPath $Out)) }
  $OutDir = Split-Path -Parent $OutPath
} else {
  $OutDir = Join-Path ([IO.Path]::GetTempPath()) ("vdocmd-open\" + $stem + '-' + $hash)
  $OutPath = Join-Path $OutDir ($stem + '.html')
}
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
[IO.File]::WriteAllText($OutPath, $Page, $Utf8)

# Copy local images the document references next to the page.
$imgRefs = New-Object System.Collections.Generic.List[string]
foreach ($m in [regex]::Matches($Src, '!\[[^\]]*\]\(\s*<?([^)\s>]+)>?')) { $imgRefs.Add($m.Groups[1].Value) }
foreach ($m in [regex]::Matches($Src, '<img\b[^>]*\bsrc=["'']([^"'']+)["'']', 'IgnoreCase')) { $imgRefs.Add($m.Groups[1].Value) }
foreach ($r in $imgRefs) {
  if ($r -match '^[a-z][a-z0-9+.-]*:' -or $r.StartsWith('//') -or $r.StartsWith('/') -or $r.StartsWith('\')) { continue }
  $rel = $r
  try { $rel = [Uri]::UnescapeDataString($r) } catch {}
  $rel = $rel -replace '/', '\'
  # checked again after unescaping: %5C%5Cserver or C%3A would otherwise name a network share or another drive
  if ($rel.Contains('..') -or $rel.Contains(':') -or $rel.StartsWith('\') -or [IO.Path]::IsPathRooted($rel)) { continue }
  $from = Join-Path $DocDir $rel
  if (Test-Path -LiteralPath $from -PathType Leaf) {
    $to = Join-Path $OutDir $rel
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $to) | Out-Null
    Copy-Item -LiteralPath $from -Destination $to -Force
  }
}

Write-Output $OutPath
if ($NoOpen) { exit 0 }

function Find-Browser([string]$name) {
  $pf = $env:ProgramFiles
  $px = [Environment]::GetEnvironmentVariable('ProgramFiles(x86)')
  $la = $env:LOCALAPPDATA
  $map = @{
    brave   = @("$pf\BraveSoftware\Brave-Browser\Application\brave.exe", "$px\BraveSoftware\Brave-Browser\Application\brave.exe", "$la\BraveSoftware\Brave-Browser\Application\brave.exe")
    chrome  = @("$pf\Google\Chrome\Application\chrome.exe", "$px\Google\Chrome\Application\chrome.exe", "$la\Google\Chrome\Application\chrome.exe")
    edge    = @("$px\Microsoft\Edge\Application\msedge.exe", "$pf\Microsoft\Edge\Application\msedge.exe")
    firefox = @("$pf\Mozilla Firefox\firefox.exe", "$px\Mozilla Firefox\firefox.exe")
  }
  $key = $name.ToLowerInvariant()
  if ($map.ContainsKey($key)) {
    foreach ($p in $map[$key]) { if ($p -and (Test-Path -LiteralPath $p)) { return $p } }
    return $key
  }
  return $name
}

if ($Browser) {
  Start-Process -FilePath (Find-Browser $Browser) -ArgumentList ('"' + $OutPath + '"') | Out-Null
} else {
  Start-Process -FilePath $OutPath | Out-Null
}
exit 0
