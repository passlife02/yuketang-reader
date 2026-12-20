# Rebuild the Windows one-click launcher. No Visual Studio or .NET SDK required.
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File launcher\build.ps1
$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$cscCandidates = @(
    "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe",
    "$env:WINDIR\Microsoft.NET\Framework\v4.0.30319\csc.exe"
)
$csc = $cscCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $csc) {
    throw "csc.exe (.NET Framework 4.x) was not found. Run this on Windows with .NET Framework 4.8."
}

$source = Join-Path $PSScriptRoot "Program.cs"
$manifest = Join-Path $PSScriptRoot "app.manifest"
$icon = Join-Path $PSScriptRoot "app.ico"
$outExe = Join-Path $root "yuketang-reader.exe"

$cscArgs = @(
    "/nologo", "/target:winexe", "/platform:anycpu", "/optimize+", "/codepage:65001",
    "/win32manifest:$manifest",
    "/out:$outExe",
    "/r:System.dll", "/r:System.Core.dll", "/r:System.Drawing.dll",
    "/r:System.Windows.Forms.dll", "/r:System.Web.Extensions.dll"
)
if (Test-Path $icon) { $cscArgs += "/win32icon:$icon" }
$cscArgs += $source

& $csc @cscArgs
if ($LASTEXITCODE -ne 0) { throw "Compilation failed (csc exit code $LASTEXITCODE)" }
Get-Item $outExe | Select-Object Name, Length, LastWriteTime
