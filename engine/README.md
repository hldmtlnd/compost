# TripoSR — configuración de desarrollo del prototipo

> Este documento es para desarrollo y pruebas internas del prototipo 0.1.0. No es una guía de instalación para la persona usuaria final. La aplicación terminada debe preparar automáticamente su motor y sus pesos. Tomás no debería tener que seguir estos pasos para usar Compost.

## Alcance

La integración experimental actual invoca el `run.py` de TripoSR desde el servidor local. El prototipo solo entrega la primera foto al motor. Las fotos restantes se guardan como referencia y no se fusionan.

TripoSR reconstruye un objeto desde una sola imagen. Esta prueba no resuelve por sí sola la segmentación semántica de ropa y accesorios, la reconstrucción de las zonas tapadas, el rigging, los cambios de pose ni el guardado de ediciones hechas en Compost.

## Preparación manual del prototipo

Estos pasos sirven solo para reproducir la integración mientras se desarrolla:

1. Clonar el repositorio oficial de TripoSR desde https://github.com/VAST-AI-Research/TripoSR.
2. Crear un entorno Python aislado compatible con sus dependencias.
3. Instalar PyTorch de acuerdo con el dispositivo disponible. La ejecución en CPU es posible, aunque puede ser lenta. La aceleración depende de que la GPU/APU y las bibliotecas instaladas sean compatibles.
4. Instalar las dependencias indicadas por el repositorio de TripoSR.
5. Configurar `COMPOST_TRIPOSR_HOME` y, si corresponde, `COMPOST_TRIPOSR_PYTHON` antes de ejecutar `start_windows.bat`.

La primera generación puede descargar los pesos del modelo. No cambies la UMA del equipo solo para habilitar Compost. La capacidad real se debe medir en la Víbora V2 con la configuración actual.

## Requisitos para retirar esta integración manual

Antes de que Compost se considere lista para uso final, el instalador deberá administrar automáticamente el entorno y mostrar progreso y errores recuperables. La interfaz no debe pedir a la persona usuaria que clone TripoSR, instale Python, edite variables del sistema o localice archivos del motor.

El motor definitivo se decidirá después de validar instalación, licencia, compatibilidad con Windows, uso de memoria, soporte de varias vistas y calidad de la malla en el equipo objetivo. TripoSR puede mantenerse como respaldo de una sola imagen, pero no se debe describir como reconstrucción multivista.
