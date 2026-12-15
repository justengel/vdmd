<#
  install.ps1 - associate .vdmd files with this vdmd-windows folder, for this user only.
  Called by install.cmd. Writes only under HKCU\Software\Classes (no admin).
  Double-clicking a .vdmd runs vdmd-open.exe, compiled here from vdmd-open.cs with
  the built-in C# compiler. Fallback: wscript.exe with vdmd-open.vbs, which starts
  vdmd.ps1 hidden. Either way no console window flashes.
  -AddToPath also adds this folder to your user PATH, so "vdmd file.vdmd" works in a new terminal.
#>
param([switch]$AddToPath, [string]$ClassesRoot = 'Software\Classes')
$ErrorActionPreference = 'Stop'
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$Manifest = Join-Path $Here 'install-manifest.json'
$ProgId = 'vdmd.Document'
$ExtKey = 'HKCU\Software\Classes\.vdmd'
$ProgKey = 'HKCU\Software\Classes\' + $ProgId

foreach ($f in 'vdmd.ps1', 'vdmd-viewer.html') {
  if (-not (Test-Path -LiteralPath (Join-Path $Here $f))) { Write-Host "vdmd install: $f is missing from $Here"; exit 2 }
}

# Shim: absolute path to this folder's vdmd.ps1, run hidden (window style 0).
$ps1 = Join-Path $Here 'vdmd.ps1'
$vbs = Join-Path $Here 'vdmd-open.vbs'
$cmdLine = 'powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + $ps1 + '" '
$vbsCmd = '"' + $cmdLine.Replace('"', '""') + '"'
# built outside @( ): inside an array literal the commas would split the expression
$runLine = '  sh.Run ' + $vbsCmd + ' & Chr(34) & WScript.Arguments(0) & Chr(34), 0, False'
$lines = @(
  "' vdmd file association shim: opens a .vdmd file with vdmd.ps1, no console window.",
  "' Written by install.cmd; removed by uninstall.cmd.",
  'If WScript.Arguments.Count > 0 Then',
  '  Set sh = CreateObject("WScript.Shell")',
  $runLine,
  'End If',
  ''
)
[IO.File]::WriteAllText($vbs, [string]::Join([string][char]13 + [char]10, $lines), [Text.Encoding]::Unicode)

function Get-Default([string]$sub) {
  $k = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($sub)
  if (-not $k) { return $null }
  try { return $k.GetValue('', $null) } finally { $k.Close() }
}
$previousManifest = $null
if (Test-Path -LiteralPath $Manifest) { try { $previousManifest = Get-Content -LiteralPath $Manifest -Raw | ConvertFrom-Json } catch {} }
$current = Get-Default ($ClassesRoot + '\.vdmd')
if ($previousManifest) { $previous = $previousManifest.previous }
elseif ($current -and $current -ne $ProgId) { $previous = [string]$current }
else { $previous = $null }

$icon = Join-Path $Here 'vdmd.ico'
$classes = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey($ClassesRoot)
$k = $classes.CreateSubKey($ProgId); $k.SetValue('', 'vdoc markdown document'); $k.Close()
if (Test-Path -LiteralPath $icon) { $k = $classes.CreateSubKey($ProgId + '\DefaultIcon'); $k.SetValue('', $icon + ',0'); $k.Close() }
# Fast path: compile vdmd-open.exe from vdmd-open.cs with the C# compiler that
# ships with the .NET Framework on Windows 10/11. A double-click then runs one
# small exe (no wscript, no PowerShell). If csc.exe is missing, use the shim.
$exe = Join-Path $Here 'vdmd-open.exe'
$cs = Join-Path $Here 'vdmd-open.cs'
$csc = $null
foreach ($c in @("$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe", "$env:WINDIR\Microsoft.NET\Framework\v4.0.30319\csc.exe")) { if (Test-Path -LiteralPath $c) { $csc = $c; break } }
$openCmd = 'wscript.exe //B //Nologo "' + $vbs + '" "%1"'
if ($csc -and (Test-Path -LiteralPath $cs) -and (Test-Path -LiteralPath (Join-Path $Here 'vdmd-page.html'))) {
  if (Test-Path -LiteralPath $exe) { Remove-Item -LiteralPath $exe -Force -ErrorAction SilentlyContinue }
  $null = & $csc /nologo /target:winexe /optimize+ /r:System.Windows.Forms.dll "/out:$exe" $cs 2>&1
  if (Test-Path -LiteralPath $exe) { $openCmd = '"' + $exe + '" "%1"'; Write-Host 'Built vdmd-open.exe (fast double-click launcher).' }
  else { Write-Host 'Could not build vdmd-open.exe; double-click uses the PowerShell shim.' }
}
$k = $classes.CreateSubKey($ProgId + '\shell\open\command')
$k.SetValue('', $openCmd)
$k.Close()
$k = $classes.CreateSubKey('.vdmd'); $k.SetValue('', $ProgId); $k.Close()
$k = $classes.CreateSubKey('.vdmd\OpenWithProgids'); $k.SetValue($ProgId, '', [Microsoft.Win32.RegistryValueKind]::String); $k.Close()
$classes.Close()

$pathAdded = $false
if ($previousManifest -and $previousManifest.pathAdded) { $pathAdded = $true }
if ($AddToPath) {
  $envKey = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment', $true)
  $kind = [Microsoft.Win32.RegistryValueKind]::ExpandString
  try { $kind = $envKey.GetValueKind('Path') } catch {}
  $userPath = [string]$envKey.GetValue('Path', '', [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
  $parts = @($userPath -split ';' | Where-Object { $_ -ne '' })
  $norm = $Here.TrimEnd('\')
  $has = $parts | Where-Object { [Environment]::ExpandEnvironmentVariables($_).TrimEnd('\') -ieq $norm }
  if (-not $has) {
    $newPath = if ($userPath.Trim() -eq '') { $Here } elseif ($userPath.EndsWith(';')) { $userPath + $Here } else { $userPath + ';' + $Here }
    $envKey.SetValue('Path', $newPath, $kind)
    $pathAdded = $true
    Write-Host "Added $Here to your user PATH. Open a new terminal to use: vdmd file.vdmd"
  } else { Write-Host "$Here is already on your user PATH." }
  $envKey.Close()
}

[ordered]@{ previous = $previous; folder = $Here; pathAdded = $pathAdded; installed = (Get-Date).ToString('s') } |
  ConvertTo-Json | Set-Content -LiteralPath $Manifest -Encoding UTF8

try {
  Add-Type -Namespace Vdmd -Name Shell -MemberDefinition '[DllImport("shell32.dll")] public static extern void SHChangeNotify(int e, uint f, IntPtr a, IntPtr b);'
  [Vdmd.Shell]::SHChangeNotify(0x08000000, 0, [IntPtr]::Zero, [IntPtr]::Zero)
} catch {}

Write-Host 'Done: double-clicking a .vdmd file now opens it rendered in your default browser.'
if ($previous) { Write-Host "(.vdmd was previously associated with '$previous'; uninstall.cmd restores that.)" }
Write-Host 'If Windows still opens .vdmd with another app, right-click a .vdmd > Open with > Choose another app > vdoc markdown document > Always.'
