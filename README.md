# Editor 3D local desde fotografías

## Propósito

Crear una aplicación de escritorio que convierta una o varias fotografías en un modelo 3D editable y permita inspeccionarlo, modificarlo y exportarlo sin enviar las imágenes a un servicio en la nube.

El nombre del producto sigue pendiente. El repositorio actual se llama `compost`.

## Prioridades del resultado

1. Fidelidad de la silueta, las proporciones y los detalles visibles en las fotografías.
2. Conservación de colores parecidos a los originales.
3. Texturas de alta resolución y materiales PBR, como mejoras opcionales.

La primera versión debe favorecer colores por vértice y una malla utilizable. El horneado de texturas complejas no es un requisito inicial.

## Flujo principal

1. Importar una o varias fotos del mismo objeto o personaje.
2. Revisar y preparar las imágenes, con recorte y eliminación opcional del fondo.
3. Generar una malla 3D coloreada en el equipo del usuario.
4. Revisar el resultado en un visor 3D con rotación, zoom, iluminación y modos de visualización.
5. Editar las partes reconocidas y exportar el modelo.

Una imagen debe permitir una reconstrucción rápida, cuyas zonas no visibles serán estimadas. El modo de varias vistas debe combinar las fotos del mismo sujeto dentro de una sola reconstrucción. Procesar cada foto por separado y entregar modelos independientes no cuenta como reconstrucción multivista.

## Edición prevista

- Seleccionar, ocultar, restaurar o retirar componentes separados, como una chaqueta u objeto sostenido en la mano.
- Reconstruir las zonas que quedan expuestas usando otras vistas cuando estén disponibles.
- Permitir cambiar la pose de personajes mediante un esqueleto editable cuando el modelo tenga una estructura compatible.
- Mantener una edición reversible con deshacer y rehacer.
- Distinguir entre geometría observada y detalles generados en zonas ocultas. Lo que no aparece en ninguna fotografía será una estimación y deberá revisarse.

La separación de prendas, cuerpo, accesorios y objetos depende de que el sistema pueda identificarlos y generar una malla por componente. No se debe asumir que todo modelo producido desde una imagen ya viene dividido correctamente.

## Privacidad y funcionamiento local

- El procesamiento de imágenes y la generación deben ejecutarse localmente.
- Los pesos de los modelos se pueden descargar durante la instalación inicial. Una vez disponibles, la generación debe poder funcionar sin conexión.
- La interfaz debe informar el uso estimado de memoria y ofrecer opciones de menor consumo cuando el equipo no pueda usar el modo de mayor calidad.
- Las fotos originales deben conservarse separadas del modelo generado y poder eliminarse desde el proyecto.
- La Víbora V2 con gráficos integrados y 4 GB de UMA será el primer objetivo de prueba. El programa debe permitir evaluar generación por CPU y aceleración compatible con la APU antes de exigir aumentar la UMA.
- Python 3.15 es el entorno disponible para desarrollo. Las dependencias de cada motor se deben validar en un entorno aislado y no deben modificar la instalación global de Python.

Aumentar la UMA reserva una parte mayor de la RAM del sistema para los gráficos. No crea memoria física adicional. El cambio se evaluará solo después de medir el consumo y confirmar la memoria total y el modelo exacto de la APU.

## Intercambio con otras herramientas

El primer formato objetivo será GLB, que conserva malla, materiales y colores en un solo archivo. Se evaluará la importación en Unity antes de declarar compatibilidad completa. La optimización de topología, rigging y formatos adicionales se incorporarán por etapas.

## Plan de desarrollo

### Etapa 1 — Generación y visor

- Importar una imagen.
- Comparar motores locales según fidelidad geométrica, color y uso de memoria.
- Mostrar el modelo en un visor interactivo.
- Exportar el resultado como GLB.
- Probar color por vértice y modo CPU en la Víbora V2.

### Etapa 2 — Varias vistas y control del resultado

- Importar varias fotografías del mismo sujeto.
- Evaluar un motor de reconstrucción multivista que las combine.
- Comparar el resultado con la reconstrucción de una sola imagen.
- Añadir controles de calidad, escala y densidad de malla.

### Etapa 3 — Edición por componentes

- Separar partes reconocibles.
- Ocultar o retirar objetos y prendas como componentes editables.
- Reconstruir y revisar las superficies expuestas.

### Etapa 4 — Pose y preparación para Unity

- Añadir esqueleto y controles de pose para personajes compatibles.
- Probar materiales, rigging y exportación dentro de Unity.
- Evaluar una versión de baja poligonización para tiempo real.

## Límite de reconstrucción

Una fotografía no contiene información de todas las caras del objeto ni de las zonas cubiertas. El modelo completa esos vacíos mediante inferencia. Las vistas adicionales reducen las conjeturas, pero no garantizan una copia exacta de lo que nunca se fotografió.
