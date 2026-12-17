#Requires -Version 5.1
$ErrorActionPreference = "Stop"
$ProgressPreference = "Continue"
if ($PSVersionTable.PSEdition -eq "Desktop") { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12 }

$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$InstallRoot = Join-Path $env:LOCALAPPDATA "Compost"
$ToolsRoot = Join-Path $InstallRoot "tools"
$EngineRoot = Join-Path $InstallRoot "engine"
$TriposrHome = Join-Path $EngineRoot "TripoSR"
$VenvRoot = Join-Path $InstallRoot "runtime"
$Python = Join-Path $VenvRoot "Scripts\python.exe"
$UvExe = Join-Path $ToolsRoot "uv.exe"
$CacheRoot = Join-Path $InstallRoot "cache"
$SetupMarker = Join-Path $InstallRoot "setup-v0.1.0.ok"
$TriposrCommit = "107cefdc244c39106fa830359024f6a2f1c78871"
$PythonVersion = "3.11"
$RuntimeStamp = "compost-runtime-0.1.0-python-$PythonVersion-triposr-$TriposrCommit"

New-Item -ItemType Directory -Force -Path $InstallRoot, $ToolsRoot, $EngineRoot, $CacheRoot | Out-Null
$env:UV_CACHE_DIR = Join-Path $CacheRoot "uv"
$env:HF_HOME = Join-Path $CacheRoot "huggingface"
$env:HUGGINGFACE_HUB_CACHE = Join-Path $env:HF_HOME "hub"
$env:U2NET_HOME = Join-Path $CacheRoot "u2net"
New-Item -ItemType Directory -Force -Path $env:UV_CACHE_DIR, $env:HF_HOME, $env:U2NET_HOME | Out-Null

function Invoke-Uv {
    param([Parameter(Mandatory = $true)][string[]]$Arguments)
    & $script:UvExe @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "Falló la preparación automática del entorno (uv $($Arguments -join ' '))."
    }
}

try {
    Write-Host ""
    Write-Host "Compost está preparando su entorno local." -ForegroundColor Cyan
    Write-Host "La primera vez descargará Python, el motor y los pesos del modelo."
    Write-Host "No se modificará el Python que ya tienes instalado."
    Write-Host ""

    if (-not (Test-Path $UvExe)) {
        $UvArchive = Join-Path $env:TEMP "compost-uv-windows.zip"
        $UvExtract = Join-Path $env:TEMP "compost-uv-extract"
        Remove-Item $UvExtract -Recurse -Force -ErrorAction SilentlyContinue
        Invoke-WebRequest -Uri "https://github.com/astral-sh/uv/releases/latest/download/uv-x86_64-pc-windows-msvc.zip" -OutFile $UvArchive
        Expand-Archive -LiteralPath $UvArchive -DestinationPath $UvExtract -Force
        $UvFound = Get-ChildItem -LiteralPath $UvExtract -Filter "uv.exe" -Recurse | Select-Object -First 1
        if ($null -eq $UvFound) {
            throw "No se encontró uv.exe en la descarga."
        }
        Copy-Item -LiteralPath $UvFound.FullName -Destination $UvExe -Force
        Remove-Item $UvArchive -Force -ErrorAction SilentlyContinue
        Remove-Item $UvExtract -Recurse -Force -ErrorAction SilentlyContinue
    }

    $InstalledPythonVersion = ""
    if (Test-Path $Python) {
        $InstalledPythonVersion = (& $Python -c "import sys; print(f'{sys.version_info.major}.{sys.version_info.minor}')").Trim()
    }
    if ($InstalledPythonVersion -ne $PythonVersion) {
        Write-Host "Instalando un Python aislado para Compost..."
        Remove-Item $VenvRoot -Recurse -Force -ErrorAction SilentlyContinue
        Invoke-Uv -Arguments @("python", "install", $PythonVersion)
        Invoke-Uv -Arguments @("venv", "--python", $PythonVersion, $VenvRoot)
    }

    if (-not (Test-Path (Join-Path $TriposrHome "run.py"))) {
        Write-Host "Descargando el motor local..."
        $EngineZip = Join-Path $env:TEMP "compost-triposr.zip"
        $EngineExtract = Join-Path $env:TEMP "compost-triposr-extract"
        Remove-Item $EngineExtract -Recurse -Force -ErrorAction SilentlyContinue
        Invoke-WebRequest -Uri "https://github.com/VAST-AI-Research/TripoSR/archive/$TriposrCommit.zip" -OutFile $EngineZip
        Expand-Archive -LiteralPath $EngineZip -DestinationPath $EngineExtract -Force
        $EngineSource = Get-ChildItem -LiteralPath $EngineExtract -Directory | Select-Object -First 1
        if ($null -eq $EngineSource -or -not (Test-Path (Join-Path $EngineSource.FullName "run.py"))) {
            throw "La descarga del motor no contiene run.py."
        }
        Remove-Item $TriposrHome -Recurse -Force -ErrorAction SilentlyContinue
        Move-Item -LiteralPath $EngineSource.FullName -Destination $TriposrHome
        Remove-Item $EngineZip -Force -ErrorAction SilentlyContinue
        Remove-Item $EngineExtract -Recurse -Force -ErrorAction SilentlyContinue
    }

    Copy-Item -LiteralPath (Join-Path $ProjectRoot "engine\torchmcubes.py") -Destination (Join-Path $TriposrHome "torchmcubes.py") -Force

    $ExpectedMarker = (Test-Path $SetupMarker) -and ((Get-Content -LiteralPath $SetupMarker -Raw).Trim() -eq $RuntimeStamp)
    if (-not $ExpectedMarker) {
        Write-Host "Instalando el motor de inferencia local. Esto puede tardar..."
        Invoke-Uv -Arguments @("pip", "install", "--python", $Python, "torch==2.6.0", "torchvision==0.21.0", "--index-url", "https://download.pytorch.org/whl/cpu")

        $RequirementsPath = Join-Path $InstallRoot "triposr-requirements.txt"
        $Requirements = @(Get-Content -LiteralPath (Join-Path $TriposrHome "requirements.txt") | Where-Object {
            $_.Trim() -and $_ -notmatch "torchmcubes" -and $_ -notmatch "^gradio" -and $_ -notmatch "^xatlas" -and $_ -notmatch "^rembg(?:$|\[)" -and $_ -notmatch "^huggingface-hub"
        })
        $Requirements += @("numpy==1.26.4", "PyMCubes==0.1.6", "xatlas==0.0.11", "huggingface-hub==0.17.3", "rembg[cpu]")
        Set-Content -LiteralPath $RequirementsPath -Value $Requirements -Encoding ASCII
        Invoke-Uv -Arguments @("pip", "install", "--python", $Python, "--requirement", $RequirementsPath)

        Write-Host "Comprobando componentes y descargando los pesos del modelo..."
        & $Python -c "import torch, mcubes, xatlas, rembg, transformers; print('PyTorch CPU:', torch.__version__)"
        if ($LASTEXITCODE -ne 0) {
            throw "La comprobación de los componentes locales no se completó."
        }
        & $Python -c "from huggingface_hub import snapshot_download; print(snapshot_download(repo_id='stabilityai/TripoSR'))"
        if ($LASTEXITCODE -ne 0) {
            throw "No se pudieron descargar los pesos del modelo. Revisa la conexión y vuelve a abrir Compost."
        }
        & $Python -c "import rembg; rembg.new_session()"
        if ($LASTEXITCODE -ne 0) {
            throw "No se pudieron preparar los pesos locales de eliminación de fondo."
        }
        Set-Content -LiteralPath $SetupMarker -Value $RuntimeStamp -Encoding ASCII
    }

    if ($env:COMPOST_SETUP_ONLY -eq "1") {
        Write-Host "Probando una generación 3D local de control en CPU..."
        $SmokeOutput = Join-Path $env:TEMP "compost-engine-smoke"
        Remove-Item $SmokeOutput -Recurse -Force -ErrorAction SilentlyContinue
        $SmokeImage = Join-Path $TriposrHome "examples\chair.png"
        & $Python (Join-Path $TriposrHome "run.py") $SmokeImage --output-dir $SmokeOutput --device cpu --chunk-size 256 --mc-resolution 64 --model-save-format glb --no-remove-bg
        if ($LASTEXITCODE -ne 0) {
            throw "La generación 3D de control en CPU falló."
        }
        $SmokeMesh = Join-Path $SmokeOutput "0\mesh.glb"
        if (-not (Test-Path $SmokeMesh) -or (Get-Item -LiteralPath $SmokeMesh).Length -lt 1024) {
            throw "La prueba del motor no produjo un archivo GLB válido."
        }
        Write-Host "Generación de control completada. Se omite el inicio del servidor."
        exit 0
    }

    $env:COMPOST_TRIPOSR_HOME = $TriposrHome
    $env:COMPOST_TRIPOSR_PYTHON = $Python
    $env:COMPOST_CHUNK_SIZE = "256"
    $env:COMPOST_DATA_DIR = Join-Path $ProjectRoot "data"

    Write-Host ""
    Write-Host "Compost está iniciando. El procesamiento inicial usa CPU."
    Write-Host "Las fotos y los modelos permanecen en este equipo."
    Write-Host "Cierra esta ventana para salir."
    Write-Host ""
    & $Python (Join-Path $ProjectRoot "server.py")
    if ($LASTEXITCODE -ne 0) {
        throw "El servidor de Compost se cerró con un error."
    }
}
catch {
    Write-Host ""
    Write-Host "Compost no pudo completar el inicio." -ForegroundColor Red
    Write-Host $_.Exception.Message -ForegroundColor Red
    Write-Host "La configuración se conserva para poder reintentar al abrir start_windows.bat."
    exit 1
}
