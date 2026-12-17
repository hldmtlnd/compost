# Compost — aplicación local para crear y editar modelos 3D

Compost está pensado como una aplicación lista para usar. El flujo de la persona usuaria debe ser directo: abrir Compost, cargar una o varias fotos, generar el modelo y empezar a editarlo desde el visor 3D.

La instalación, el motor de reconstrucción, sus dependencias y los pesos del modelo deberán gestionarse desde la propia aplicación con progreso y mensajes comprensibles. La persona usuaria no tendrá que instalar Python, clonar motores, elegir rutas ni configurar variables del sistema.

## Experiencia que debe entregar la versión lista

- Abrir una aplicación de escritorio en Windows con un instalador o paquete único.
- Cargar una o varias fotos del mismo sujeto desde distintos ángulos.
- Generar localmente una malla coloreada y mostrar el avance del proceso.
- Editar el modelo dentro de Compost, ocultar o retirar piezas identificables y ajustar la pose cuando exista rig.
- Reparar las zonas que queden visibles al retirar una pieza, indicando qué partes son estimadas por la reconstrucción.
- Guardar el proyecto y exportar el modelo editado en GLB.
- Mantener las fotos, los proyectos y los modelos en este equipo.

## Estado del repositorio

La rama actual contiene un prototipo técnico 0.1.0, no una aplicación terminada para uso diario. El prototipo ofrece un servidor local, carga de hasta cuatro fotos, visor GLB y una integración experimental opcional con TripoSR.

La generación actual usa solo la primera foto. Las demás quedan como referencias y no se combinan en una reconstrucción multivista. La integración de TripoSR requiere instalación manual y configuración de rutas. El visor permite rotar, acercar, ver malla y ocultar primitivas que ya estén separadas dentro del GLB. No segmenta por sí mismo una chaqueta, el cuerpo o un objeto sostenido, no reconstruye lo oculto y no guarda todavía esas ediciones en el archivo exportado.

Por eso, esta versión no satisface aún el flujo completo descrito arriba y no debe presentarse como una app lista para el usuario final.

## Criterios para declarar lista la aplicación

- El paquete se instala y abre en Windows sin preparar Python ni configurar rutas a mano.
- La primera ejecución prepara automáticamente el motor y sus archivos, con estado y errores legibles.
- Una sola foto y varias fotos se procesan con límites y resultados explicados en la interfaz.
- El flujo subir foto → generar → editar → guardar se completa dentro de Compost.
- Las herramientas de edición operan sobre la malla, se pueden deshacer y se conservan al guardar GLB.
- Se prueba en la Víbora V2 con UMA configurada en 4 GB, documentando duración, memoria y calidad. No se aumenta la UMA antes de medir.
- Los datos permanecen locales. La descarga inicial de componentes debe informarse claramente y no subir imágenes del usuario.

## Abrir la alpha en Windows

Descarga el [paquete ZIP del repositorio](https://github.com/hldmtlnd/compost/archive/refs/heads/main.zip), extráelo y abre `start_windows.bat`. Ese es el único lanzador que necesitas. No tienes que instalar Python, preparar entornos ni localizar motores.

La primera vez, el lanzador instala un Python aislado y prepara automáticamente el motor local. Descarga alrededor de 1,68 GB de pesos de TripoSR y 176 MB para quitar el fondo, además de sus dependencias. Requiere conexión a Internet y varios GB libres. No modifica el Python 3.15 del equipo. Las siguientes aperturas reutilizan lo descargado. Las fotos y los GLB se guardan localmente dentro de `data`.

Después del primer inicio, Compost abre su interfaz local en el navegador. En esta alpha subes una foto y pulsas **Generar modelo 3D**. La inferencia se ejecuta por CPU y puede tardar. La integración actual usa solo la primera foto, aunque permite guardar otras como referencia.

## Límites actuales de edición

El visor permite abrir GLB, rotar y acercar la vista, mostrar la malla, ocultar primitivas ya separadas y descargar el archivo. El modelo generado por TripoSR es una sola malla, así que la alpha todavía no puede seleccionar y retirar automáticamente una chaqueta u objeto de la mano, reconstruir lo que estaba cubierto, cambiar una pose mediante rig ni guardar una edición semántica. Esas capacidades siguen siendo parte del producto por construir.

La preparación automática y una generación de control se validaron en un runner Windows de GitHub Actions. La Víbora V2 aún no se ha probado, así que el tiempo de generación y el consumo de memoria en ese equipo siguen pendientes. La guía de [engine/README.md](engine/README.md) queda solo para desarrollo.

## Pruebas de desarrollo

Pruebas del servidor:

    python -m unittest discover -s tests -v

Comprobaciones de la interfaz:

    node --check web/app.js
    node tests/test_glb_parser.js

## Límites de reconstrucción

Una sola fotografía no muestra la espalda ni las zonas tapadas. El motor debe estimarlas. Varias fotos solo mejoran el resultado cuando la reconstrucción las combina de forma coherente. La eliminación de una prenda u objeto necesita segmentación de partes y reconstrucción de la superficie expuesta. No debe prometerse como resuelta hasta que el flujo esté implementado y probado.

## Equipo objetivo inicial

El primer equipo de prueba es la Víbora V2 con gráficos integrados y 4 GB de UMA. La ruta de ejecución y la calidad deben medirse en esa máquina antes de fijar requisitos. La reserva UMA comparte memoria del sistema y no agrega RAM física. Python 3.15 está instalado en el equipo, pero la aplicación final debe administrar una versión de ejecución compatible por sí sola.

## Privacidad

Las fotos y los modelos del prototipo se guardan en la carpeta local `data`, excluida del control de versiones. La aplicación final debe conservar ese comportamiento. El motor puede requerir una descarga inicial, pero las imágenes y los proyectos del usuario no deben enviarse a un servicio externo.
