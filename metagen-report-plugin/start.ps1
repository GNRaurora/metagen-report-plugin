$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$venvScripts = Join-Path $projectRoot ".venv\Scripts"
$pythonExe = Join-Path $venvScripts "python.exe"
$jupyterExe = Join-Path $venvScripts "jupyter.exe"

if (-not (Test-Path $pythonExe)) {
    throw "未找到虚拟环境 Python：$pythonExe"
}

if (-not (Test-Path $jupyterExe)) {
    throw "未找到 Jupyter 可执行文件：$jupyterExe"
}

function Start-ToolWindow {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Title,
        [Parameter(Mandatory = $true)]
        [string]$Command
    )

    $escapedRoot = $projectRoot.Replace("'", "''")
    $escapedTitle = $Title.Replace("'", "''")
    $encodedCommand = @"
`$Host.UI.RawUI.WindowTitle = '$escapedTitle'
Set-Location '$escapedRoot'
$Command
"@

    Start-Process `
        -FilePath "powershell.exe" `
        -WorkingDirectory $projectRoot `
        -ArgumentList @(
            "-NoExit",
            "-ExecutionPolicy", "Bypass",
            "-Command", $encodedCommand
        ) | Out-Null
}

$backendCommand = "& '$pythonExe' -m uvicorn apps.backend.main:app --reload --port 8787"
$jupyterPath = Join-Path $projectRoot ".venv\share\jupyter"
$jupyterCommand = @"
`$env:JUPYTER_PATH = '$($jupyterPath.Replace("'", "''"))'
& '$jupyterExe' lab
"@

Write-Host "正在启动宏基因组项目报告工作台..."
Start-ToolWindow -Title "Metagen Backend" -Command $backendCommand
Start-Sleep -Seconds 2
Start-ToolWindow -Title "Metagen JupyterLab" -Command $jupyterCommand

Write-Host ""
Write-Host "已启动两个窗口："
Write-Host "1. Metagen Backend"
Write-Host "2. Metagen JupyterLab"
Write-Host ""
Write-Host "如果浏览器没有自动打开，可手动访问：http://127.0.0.1:8888/lab"
