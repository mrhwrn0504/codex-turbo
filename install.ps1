param(
  [ValidateSet('install', 'uninstall', 'status', 'doctor')][string]$Command = 'install',
  [Parameter(ValueFromRemainingArguments = $true)][string[]]$ExtraArgs
)

$ErrorActionPreference = 'Stop'
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  throw 'Node.js >= 20 is required. Install it from https://nodejs.org/'
}

$nodeMajor = [int]((& node -p "process.versions.node.split('.')[0]").Trim())
if ($nodeMajor -lt 20) {
  throw "Node.js >= 20 is required (found $(& node -v))."
}

$scriptRoot = if ($PSScriptRoot) { $PSScriptRoot } else { '' }
$localInstaller = if ($scriptRoot) { Join-Path $scriptRoot 'plugins\codex-turbo\scripts\install.mjs' } else { '' }

if ($localInstaller -and (Test-Path -LiteralPath $localInstaller)) {
  & node $localInstaller $Command @ExtraArgs
  exit $LASTEXITCODE
}

$repoUrl = if ($env:CODEX_TURBO_REPO) { $env:CODEX_TURBO_REPO } else { 'https://github.com/mrhwrn0504/codex-turbo.git' }
if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
  throw 'git is required for remote installation.'
}

$tmpClone = Join-Path ([System.IO.Path]::GetTempPath()) ("codex-turbo-" + [System.Guid]::NewGuid().ToString('N'))
try {
  & git clone --depth 1 -- $repoUrl $tmpClone
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
  & node (Join-Path $tmpClone 'plugins\codex-turbo\scripts\install.mjs') $Command @ExtraArgs
  exit $LASTEXITCODE
} finally {
  if (Test-Path -LiteralPath $tmpClone) {
    Remove-Item -LiteralPath $tmpClone -Recurse -Force -ErrorAction SilentlyContinue
  }
}
