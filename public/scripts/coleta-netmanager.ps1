<#
.SYNOPSIS
    Coleta os dados deste computador para cadastrá-lo no NetManager.

.DESCRIPTION
    Lê hostname, processador, memória, sistema operacional, discos e placas de
    rede e gera um texto (JSON) no formato "netmanager-coleta" versão 1.

    - NÃO precisa de administrador.
    - NÃO conecta em nenhum servidor nem na internet: só lê este computador.
    - Copia o texto para a área de transferência (para colar em "Importar
      coleta") e salva coleta-<hostname>.json na pasta atual.

.PARAMETER SomenteMostrar
    Modo de teste: mostra os dados e o texto na tela, sem copiar nem salvar.

.EXAMPLE
    powershell -NoProfile -ExecutionPolicy Bypass -File .\coleta-netmanager.ps1
#>
[CmdletBinding()]
param(
    [switch]$SomenteMostrar
)

$ErrorActionPreference = 'Stop'

# Números e datas sempre no formato invariante (ponto decimal), seja qual for
# o idioma do Windows
[System.Threading.Thread]::CurrentThread.CurrentCulture = [System.Globalization.CultureInfo]::InvariantCulture

$FormatoVersao = 1
$avisos = New-Object System.Collections.ArrayList

function Add-Aviso([string]$texto) {
    [void]$script:avisos.Add($texto)
}

# Texto sem espaços repetidos, no tamanho máximo que o NetManager aceita;
# $null se vazio
function ConvertTo-TextoLimpo($valor, [int]$max) {
    if ($null -eq $valor) { return $null }
    $texto = ([string]$valor -replace '\s+', ' ').Trim()
    if ($texto.Length -eq 0) { return $null }
    if ($texto.Length -gt $max) { $texto = $texto.Substring(0, $max) }
    return $texto
}

function Test-Ipv4([string]$texto) {
    return ($texto -match '^\d{1,3}(\.\d{1,3}){3}$')
}

# --- Hostname ---------------------------------------------------------------
$hostname = ConvertTo-TextoLimpo $env:COMPUTERNAME 255

# --- Processador ------------------------------------------------------------
$processador = $null
try {
    $cpu = Get-CimInstance -ClassName Win32_Processor | Select-Object -First 1
    $processador = ConvertTo-TextoLimpo $cpu.Name 200
}
catch {
    Add-Aviso "Não foi possível ler o processador: $($_.Exception.Message)"
}

# --- Memória (soma dos módulos instalados, em GB) -----------------------------
$memoriaGB = $null
try {
    $bytes = (Get-CimInstance -ClassName Win32_PhysicalMemory | Measure-Object -Property Capacity -Sum).Sum
    if (-not $bytes) {
        $bytes = (Get-CimInstance -ClassName Win32_ComputerSystem).TotalPhysicalMemory
    }
    if ($bytes) {
        $memoriaGB = [math]::Round(([double]$bytes / 1GB), 1)
    }
}
catch {
    Add-Aviso "Não foi possível ler a memória: $($_.Exception.Message)"
}

# --- Sistema operacional ----------------------------------------------------
$sistema = $null
try {
    $so = Get-CimInstance -ClassName Win32_OperatingSystem
    $nomeSo = ConvertTo-TextoLimpo $so.Caption 200
    $build = ConvertTo-TextoLimpo $so.BuildNumber 50
    $versaoSo = $null
    try {
        $reg = Get-ItemProperty -Path 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion'
        $versaoSo = ConvertTo-TextoLimpo $reg.DisplayVersion 50
        if (-not $versaoSo) { $versaoSo = ConvertTo-TextoLimpo $reg.ReleaseId 50 }
    }
    catch {
        Add-Aviso 'Não foi possível ler a versão do Windows (ex.: 23H2); o nome e o build foram coletados.'
    }
    if ($nomeSo) {
        $sistema = [ordered]@{ nome = $nomeSo }
        if ($versaoSo) { $sistema['versao'] = $versaoSo }
        if ($build) { $sistema['build'] = $build }
    }
}
catch {
    Add-Aviso "Não foi possível ler o sistema operacional: $($_.Exception.Message)"
}

# --- Discos -----------------------------------------------------------------
$discos = New-Object System.Collections.ArrayList
try {
    # Disco do sistema (onde está o C:), pela associação unidade -> partição -> disco
    $indiceSistema = $null
    try {
        $unidade = $env:SystemDrive
        $logico = Get-CimInstance -ClassName Win32_LogicalDisk -Filter "DeviceID='$unidade'"
        $particao = Get-CimAssociatedInstance -InputObject $logico -ResultClassName Win32_DiskPartition
        $fisico = Get-CimAssociatedInstance -InputObject $particao -ResultClassName Win32_DiskDrive
        $indiceSistema = [int](@($fisico)[0].Index)
    }
    catch {
        Add-Aviso 'Não foi possível identificar o disco do sistema (C:); escolha o disco no formulário.'
    }

    # Tipo (SSD, HDD, NVMe) vem da camada de armazenamento do Windows
    $tipos = @{}
    try {
        $armazenamento = Get-CimInstance -Namespace 'root/Microsoft/Windows/Storage' -ClassName MSFT_PhysicalDisk
        foreach ($p in @($armazenamento)) {
            $tipos[[string]$p.DeviceId] = $p
        }
    }
    catch {
        Add-Aviso 'Não foi possível ler o tipo dos discos (SSD ou HDD); eles serão enviados como "tipo desconhecido".'
    }

    foreach ($d in @(Get-CimInstance -ClassName Win32_DiskDrive)) {
        # Discos externos (USB) e removíveis não fazem parte do inventário do computador
        if (($d.MediaType -like 'Removable*') -or ($d.MediaType -like 'External*') -or ($d.InterfaceType -eq 'USB')) { continue }
        if (-not $d.Size) { continue }

        $tipo = 'DESCONHECIDO'
        $info = $tipos[[string]$d.Index]
        if ($info) {
            if ($info.BusType -eq 17) { $tipo = 'NVME' }
            elseif ($info.MediaType -eq 4) { $tipo = 'SSD' }
            elseif ($info.MediaType -eq 3) { $tipo = 'HDD' }
        }
        elseif (($d.Model -match 'NVMe') -or ($d.PNPDeviceID -match 'NVME')) {
            $tipo = 'NVME'
        }

        $ehSistema = ($null -ne $indiceSistema) -and ([int]$d.Index -eq $indiceSistema)
        [void]$discos.Add([ordered]@{
                tipo      = $tipo
                tamanhoGB = [math]::Round(([double]$d.Size / 1000000000), 2)
                sistema   = [bool]$ehSistema
            })
    }
}
catch {
    Add-Aviso "Não foi possível ler os discos: $($_.Exception.Message)"
}

# --- Placas de rede físicas com IPv4 ativo ----------------------------------
$placas = New-Object System.Collections.ArrayList
try {
    $excluir = 'Virtual Ethernet|VMware Virtual|VirtualBox|TAP-|VPN|Loopback|Bluetooth|WAN Miniport|Npcap'
    $configs = @(Get-CimInstance -ClassName Win32_NetworkAdapterConfiguration -Filter 'IPEnabled = True')
    foreach ($cfg in $configs) {
        $adaptador = Get-CimInstance -ClassName Win32_NetworkAdapter -Filter "Index = $($cfg.Index)"
        if (-not $adaptador) { continue }
        if (-not $adaptador.PhysicalAdapter) { continue }
        if ($adaptador.PNPDeviceID -like 'ROOT\*') { continue }
        $descricao = [string]$cfg.Description
        if ($descricao -match $excluir) { continue }

        $ipv4 = $null
        foreach ($ip in @($cfg.IPAddress)) {
            if ((Test-Ipv4 $ip) -and ($ip -notlike '169.254.*')) { $ipv4 = $ip; break }
        }
        if (-not $ipv4) { continue }

        $mac = ConvertTo-TextoLimpo $cfg.MACAddress 17
        if (-not $mac) { continue }

        $temGateway = $false
        foreach ($g in @($cfg.DefaultIPGateway)) {
            if (Test-Ipv4 $g) { $temGateway = $true }
        }

        [void]$placas.Add([ordered]@{
                nome    = (ConvertTo-TextoLimpo $descricao 200)
                ipv4    = $ipv4
                mac     = $mac
                dhcp    = [bool]$cfg.DHCPEnabled
                gateway = $temGateway
            })
    }
}
catch {
    Add-Aviso "Não foi possível ler as placas de rede: $($_.Exception.Message)"
}
if ($placas.Count -eq 0) {
    Add-Aviso 'Nenhuma placa de rede física com IPv4 foi encontrada; o IP e o MAC precisarão ser digitados.'
}
if ($discos.Count -eq 0) {
    Add-Aviso 'Nenhum disco foi encontrado; o disco precisará ser escolhido no formulário.'
}

# --- Dados indispensáveis ---------------------------------------------------
$faltando = @()
if (-not $hostname) { $faltando += 'hostname' }
if (-not $processador) { $faltando += 'processador' }
if (-not $memoriaGB) { $faltando += 'memória' }
if (-not $sistema) { $faltando += 'sistema operacional' }
if ($faltando.Count -gt 0) {
    Write-Host ''
    Write-Host ('ERRO: não foi possível coletar: ' + ($faltando -join ', ') + '.') -ForegroundColor Red
    foreach ($a in $avisos) { Write-Host ('  - ' + $a) -ForegroundColor Yellow }
    Write-Host 'Nada foi copiado nem salvo. Cadastre este computador digitando os dados.'
    exit 1
}

# --- Texto da coleta (JSON) ---------------------------------------------------
$coleta = [ordered]@{
    formato     = 'netmanager-coleta'
    versao      = $FormatoVersao
    coletadoEm  = (Get-Date).ToString('o')
    hostname    = $hostname
    processador = $processador
    memoriaGB   = $memoriaGB
    sistema     = $sistema
    discos      = @($discos)
    placas      = @($placas)
}
$json = $coleta | ConvertTo-Json -Depth 6 -Compress

# --- Resumo na tela ---------------------------------------------------------
function Format-Tamanho([double]$gb) {
    if ($gb -ge 1000) { return ('{0:N2} TB' -f ($gb / 1000)) }
    return ('{0:N0} GB' -f $gb)
}

Write-Host ''
Write-Host 'NetManager - coleta deste computador' -ForegroundColor Cyan
Write-Host '------------------------------------'
Write-Host ('Hostname ........ ' + $hostname)
Write-Host ('Processador ..... ' + $processador)
Write-Host ('Memória ......... ' + $memoriaGB + ' GB')
$textoSo = $sistema['nome']
if ($sistema.Contains('versao')) { $textoSo += ' ' + $sistema['versao'] }
if ($sistema.Contains('build')) { $textoSo += ' (build ' + $sistema['build'] + ')' }
Write-Host ('Sistema ......... ' + $textoSo)
Write-Host 'Discos:'
foreach ($d in $discos) {
    $marca = ''
    if ($d['sistema']) { $marca = '  <- disco do sistema (vai para o cadastro)' }
    Write-Host ('  - ' + $d['tipo'] + ' ' + (Format-Tamanho $d['tamanhoGB']) + $marca)
}
Write-Host 'Placas de rede:'
foreach ($p in $placas) {
    $extra = @()
    if ($p['dhcp']) { $extra += 'DHCP (o IP pode mudar)' } else { $extra += 'IP fixo' }
    if ($p['gateway']) { $extra += 'gateway padrão' }
    Write-Host ('  - ' + $p['nome'])
    Write-Host ('      IP ' + $p['ipv4'] + '   MAC ' + $p['mac'] + '   ' + ($extra -join ', '))
}
if ($avisos.Count -gt 0) {
    Write-Host ''
    Write-Host 'Avisos:' -ForegroundColor Yellow
    foreach ($a in $avisos) { Write-Host ('  - ' + $a) -ForegroundColor Yellow }
}
Write-Host ''

if ($SomenteMostrar) {
    Write-Host 'Modo de teste (-SomenteMostrar): nada foi copiado nem salvo.' -ForegroundColor Cyan
    Write-Host 'Texto da coleta:'
    Write-Host $json
    exit 0
}

# --- Área de transferência e arquivo ----------------------------------------
try {
    Set-Clipboard -Value $json
    Write-Host 'Copiado para a área de transferência: no NetManager, use "Importar coleta" e cole (Ctrl+V).' -ForegroundColor Green
}
catch {
    Write-Host ('Não foi possível copiar para a área de transferência: ' + $_.Exception.Message) -ForegroundColor Yellow
}

$nomeArquivo = 'coleta-' + ($hostname -replace '[^A-Za-z0-9._-]', '_') + '.json'
$utf8SemBom = New-Object System.Text.UTF8Encoding($false)
$destino = Join-Path -Path (Get-Location).Path -ChildPath $nomeArquivo
try {
    [System.IO.File]::WriteAllText($destino, $json, $utf8SemBom)
}
catch {
    # Pasta sem permissão de escrita (ex.: pendrive protegido): usa a pasta temporária
    $destino = Join-Path -Path $env:TEMP -ChildPath $nomeArquivo
    try {
        [System.IO.File]::WriteAllText($destino, $json, $utf8SemBom)
    }
    catch {
        $destino = $null
        Write-Host ('Não foi possível salvar o arquivo: ' + $_.Exception.Message) -ForegroundColor Yellow
    }
}
if ($destino) {
    Write-Host ('Arquivo salvo: ' + $destino) -ForegroundColor Green
    Write-Host '(Se preferir, escolha este arquivo em "Importar coleta".)'
}
exit 0
