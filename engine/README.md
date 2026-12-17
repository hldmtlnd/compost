# Motor local TripoSR

Compost separa la interfaz local del motor de inteligencia artificial. El visor y la importación de GLB funcionan sin instalar TripoSR. La generación se habilita cuando se configura una copia local del motor.

## Instalar el motor

1. Clona el repositorio oficial de TripoSR desde https://github.com/VAST-AI-Research/TripoSR.
2. Crea un entorno virtual dentro de esa carpeta para mantener sus dependencias aisladas.
3. Instala PyTorch para el dispositivo que usarás. Para CPU, sigue las instrucciones oficiales de PyTorch y elige la instalación CPU. Para aceleración AMD, primero confirma que la APU y el sistema operativo aparecen en la matriz oficial de ROCm.
4. Instala las dependencias del archivo requirements.txt del repositorio TripoSR.
5. Ejecuta start_windows.bat en la carpeta Compost.

La primera generación puede descargar los pesos del modelo. Después de completar esa descarga, TripoSR puede trabajar localmente.

Python 3.15 está disponible para desarrollar Compost. La compatibilidad de PyTorch no garantiza por sí sola que todas las dependencias compiladas de TripoSR funcionen con esa versión. Si una dependencia falla, instala un Python compatible en paralelo y úsalo únicamente para el entorno virtual de TripoSR. No es necesario reemplazar ni modificar el Python global del equipo.

## Configurar las rutas

Antes de abrir Compost, configura estas variables en una ventana de comandos. Cambia las rutas por las de tu instalación.

    set "COMPOST_TRIPOSR_HOME=C:\ruta\TripoSR"
    set "COMPOST_TRIPOSR_PYTHON=C:\ruta\TripoSR\.venv\Scripts\python.exe"
    set "COMPOST_CHUNK_SIZE=2048"
    start_windows.bat

El tamaño de bloque reduce el uso máximo de memoria a cambio de más tiempo de procesamiento. Puedes cambiarlo entre 256 y 8192. Para la Víbora V2 conviene comenzar en 2048 y medir antes de subir la UMA.

## Alcance de la integración

- Compost manda la primera fotografía a TripoSR.
- Las demás fotografías quedan guardadas en la carpeta local del proyecto como referencias.
- TripoSR crea una reconstrucción individual por imagen. Esta integración no combina varios ángulos.
- La salida se solicita como GLB con colores por vértice. No se solicita horneado de textura.
- Si la APU no aparece como dispositivo compatible, TripoSR usa CPU cuando PyTorch no detecta un dispositivo CUDA/ROCm disponible.
- El visor permite ocultar primitivas GLB separadas. No divide automáticamente una malla fusionada en ropa, cuerpo y accesorios.
- La edición de pose requiere rigging y no está implementada en esta entrega.

## Datos locales

Las fotos y los modelos se guardan dentro de la carpeta data, que está excluida del control de versiones. El servidor escucha solo en 127.0.0.1 y no transmite archivos a servicios remotos.
