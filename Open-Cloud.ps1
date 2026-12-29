# Local launcher. SSH asks for credentials directly in the user's terminal if needed.
$ErrorActionPreference = 'Stop'
$target = (Get-Content -LiteralPath (Join-Path $PSScriptRoot '.ecs-target') -Raw).Trim()
if ($target -notmatch '^[a-z_][a-z0-9_-]*@[a-z0-9][a-z0-9.-]*$') {
    throw '请在 .ecs-target 中填写已核对的 用户名@服务器地址。'
}
$address = 'http://127.0.0.1:18000'
function Get-MakeupCloudStatus {
    try {
        $client = New-Object System.Net.WebClient
        $client.Proxy = $null
        $state = $client.DownloadString("$address/api/health") | ConvertFrom-Json
        return ($state.status -eq 'ok' -and $state.runtime -eq 'ecs')
    } catch { return $false }
    finally { if ($client) { $client.Dispose() } }
}
if (Get-MakeupCloudStatus) {
    Write-Host '云端接口已连接。'
    Start-Process "$address/"
    exit 0
}
Write-Host '正在连接阿里云。请保持此窗口打开，结束使用时按 Ctrl+C。'
Write-Host "云端试妆页  $address/"
Write-Host "运行位置    $address/api/health"
Write-Host '若系统提示输入 SSH 密码，请仅在这个终端中输入。'
$watch = Start-Job -ArgumentList $address -ScriptBlock {
    param($address)
    $client = New-Object System.Net.WebClient
    $client.Proxy = $null
    try {
        for ($attempt = 0; $attempt -lt 90; $attempt++) {
            Start-Sleep -Seconds 1
            try {
                $state = $client.DownloadString("$address/api/health") | ConvertFrom-Json
                if ($state.status -eq 'ok' -and $state.runtime -eq 'ecs') {
                    Start-Process "$address/"
                    return
                }
            } catch { continue }
        }
    } finally { $client.Dispose() }
}
try {
    & "$env:WINDIR\System32\OpenSSH\ssh.exe" -F NUL -N -T -o ForwardAgent=no -o StrictHostKeyChecking=yes -o ExitOnForwardFailure=yes -o ConnectTimeout=12 -o ServerAliveInterval=30 -o ServerAliveCountMax=3 -L 127.0.0.1:18000:127.0.0.1:8000 $target
    if ($LASTEXITCODE -ne 0) {
        Write-Host '连接中断。请检查实例是否仍在运行、地址是否变更，以及本机 18000 端口是否已被占用。'
        exit 1
    }
} finally {
    Remove-Job -Job $watch -Force -ErrorAction SilentlyContinue
}
