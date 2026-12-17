# Compost — editor 3D local desde fotografías

Compost es un prototipo de escritorio local para reconstruir y revisar modelos 3D desde fotografías. La prioridad es conservar la forma visible y los colores. La primera versión usa colores por vértice y deja el horneado de texturas detalladas como una mejora futura.

El nombre comercial del proyecto sigue pendiente. compost es el nombre del repositorio.

## Prototipo 0.1.0

La aplicación actual incluye:

- Servidor local para Windows, iniciado con start_windows.bat.
- Selección de hasta cuatro fotos. Se guardan en este equipo dentro de data.
- Integración opcional con TripoSR para generar un GLB coloreado desde la primera foto.
- Visor WebGL para archivos GLB estáticos con geometría triangular y color por vértice.
- Órbita con el mouse, zoom con la rueda, vista de malla y descarga del GLB.
- Controles para ocultar primitivas que ya estén separadas dentro del GLB.

El motor TripoSR se instala aparte. Las fotos adicionales se conservan como referencias, pero esta integración aún no las fusiona en una reconstrucción multivista.

## Funciones pendientes

- Reconstrucción multivista que combine los ángulos de entrada.
- Segmentación automática de una malla en ropa, cuerpo, accesorios y objetos.
- Reconstrucción de zonas ocultas después de retirar una pieza.
- Rigging y cambio de pose.
- Guardado de las modificaciones realizadas dentro del GLB.
- Renderizado de mapas de textura y materiales PBR.
- Compatibilidad completa con escenas GLB que usen animación o transformaciones complejas de nodos.

Una sola foto no muestra las caras ocultas. El motor las estima. La aplicación debe presentar esas zonas como inferidas y permitir revisarlas.

## Iniciar

Se necesita Python 3.10 o superior para el servidor local. La interfaz no requiere Node ni librerías web externas.

En Windows, ejecuta start_windows.bat. Se abrirá http://127.0.0.1:8765. Para cerrar la aplicación, cierra la ventana del servidor.

Para iniciar manualmente:

    python server.py

Para comprobar el servidor y el lector de formularios:

    python -m unittest discover -s tests -v

Para revisar la sintaxis de la interfaz:

    node --check web/app.js
    node tests/test_glb_parser.js

## Activar la generación

Sigue las instrucciones de [engine/README.md](engine/README.md) para instalar TripoSR en un entorno virtual independiente. Configura COMPOST_TRIPOSR_HOME con la carpeta del motor y COMPOST_TRIPOSR_PYTHON con el ejecutable Python de ese entorno. La aplicación y el motor pueden usar instalaciones de Python distintas.

La primera ejecución de TripoSR puede descargar sus pesos. Las generaciones posteriores se ejecutan localmente. El servidor de Compost escucha solo en 127.0.0.1.

## Primer equipo de prueba

El objetivo inicial es la Víbora V2 con gráficos integrados y 4 GB de UMA. TripoSR puede usar color por vértice sin hornear una textura y su código permite usar CPU cuando PyTorch no detecta CUDA/ROCm. La configuración habitual de GPU ronda los 6 GB de VRAM, por lo que el rendimiento acelerado en la Víbora no está garantizado.

No se debe aumentar la UMA antes de probar. Esa reserva usa RAM del sistema y no agrega memoria física. Si la APU aparece como dispositivo compatible, se evaluará aceleración con el backend disponible. Python 3.15 es el entorno de desarrollo existente, y las dependencias compiladas del motor deben probarse de forma aislada.

## Privacidad

Las fotos y los modelos se guardan localmente en data, carpeta excluida del control de versiones. Compost no envía imágenes a servicios en línea. Solo la instalación inicial del motor puede necesitar conexión para descargar dependencias y pesos.
