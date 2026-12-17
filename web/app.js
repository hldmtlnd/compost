"use strict";

const byId = function (id) { return document.getElementById(id); };
const canvas = byId("renderCanvas");
const gl = canvas.getContext("webgl", { antialias: true, alpha: false });
const photosInput = byId("photosInput");
const modelInput = byId("modelInput");
const photoList = byId("photoList");
const toast = byId("toast");
let selectedPhotos = [];
let engineReady = false;
let currentModel = null;
let currentModelBlob = null;
let currentFilename = "compost-model.glb";
let toastTimer = null;
let wireframe = false;
let flatColorMode = false;
let yaw = 0.55;
let pitch = -0.16;
let cameraDistance = 3.1;
let dragPosition = null;
let shaderProgram = null;
let attributes = {};
let uniforms = {};
let uintIndexExtension = null;
let renderQueued = false;

function showToast(message, isError) {
  toast.textContent = message;
  toast.classList.toggle("error", Boolean(isError));
  toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { toast.classList.remove("visible"); }, 4200);
}

function setViewerError(message) {
  const box = byId("viewerError");
  if (!message) {
    box.hidden = true;
    box.textContent = "";
    return;
  }
  box.textContent = message;
  box.hidden = false;
}

function updateGenerateButton() {
  byId("generateButton").disabled = !engineReady || selectedPhotos.length === 0;
}

function updatePhotoNote() {
  const note = byId("multiViewNote");
  if (selectedPhotos.length > 1) {
    note.textContent = "Esta versión usará la primera foto para generar. Las demás se guardarán como referencias, sin fusionarse.";
  } else {
    note.textContent = "En esta versión, TripoSR genera desde una sola foto. La reconstrucción multivista queda para una etapa posterior.";
  }
}

function setPhotos(files) {
  const incoming = Array.from(files || []).filter(function (file) {
    return /^image\/(png|jpeg|webp)$/.test(file.type);
  });
  if (!incoming.length) {
    showToast("Elige archivos PNG, JPG o WEBP.", true);
    return;
  }
  const combined = selectedPhotos.slice();
  incoming.forEach(function (file) {
    const exists = combined.some(function (other) {
      return other.name === file.name && other.size === file.size && other.lastModified === file.lastModified;
    });
    if (!exists) combined.push(file);
  });
  if (combined.length > 4) {
    showToast("La primera versión admite hasta cuatro fotografías.", true);
    return;
  }
  const tooLarge = combined.find(function (file) { return file.size > 15 * 1024 * 1024; });
  if (tooLarge) {
    showToast("Cada fotografía debe ocupar 15 MB o menos.", true);
    return;
  }
  selectedPhotos = combined;
  renderPhotos();
}

function renderPhotos() {
  Array.from(photoList.querySelectorAll("img")).forEach(function (image) {
    URL.revokeObjectURL(image.src);
  });
  photoList.replaceChildren();
  selectedPhotos.forEach(function (file, index) {
    const wrapper = document.createElement("div");
    wrapper.className = "photo-thumb";
    const image = document.createElement("img");
    image.src = URL.createObjectURL(file);
    image.alt = "Vista " + (index + 1);
    const badge = document.createElement("span");
    badge.className = "photo-index";
    badge.textContent = index === 0 ? "PRINCIPAL" : "VISTA " + (index + 1);
    const remove = document.createElement("button");
    remove.type = "button";
    remove.setAttribute("aria-label", "Quitar foto " + (index + 1));
    remove.textContent = "×";
    remove.addEventListener("click", function () {
      selectedPhotos.splice(index, 1);
      renderPhotos();
    });
    wrapper.append(image, badge, remove);
    photoList.append(wrapper);
  });
  updatePhotoNote();
  updateGenerateButton();
}

async function checkStatus() {
  try {
    const response = await fetch("/api/status", { cache: "no-store" });
    const data = await response.json();
    engineReady = Boolean(data.engine_ready);
    byId("engineName").textContent = engineReady ? "TripoSR local listo" : "Motor local sin configurar";
    byId("engineMessage").textContent = data.engine_message || "Comprobación completada.";
    byId("engineLed").classList.toggle("ready", engineReady);
    byId("engineLed").classList.toggle("error", !engineReady);
    byId("systemStatus").textContent = data.local_only ? "Servidor local activo" : "Estado desconocido";
    updateGenerateButton();
  } catch (error) {
    engineReady = false;
    byId("engineName").textContent = "Servidor local no disponible";
    byId("engineMessage").textContent = "Cierra y vuelve a abrir start_windows.bat.";
    byId("engineLed").classList.add("error");
    byId("systemStatus").textContent = "Sin conexión local";
    updateGenerateButton();
  }
}

function componentCount(type) {
  const map = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
  return map[type] || 1;
}

function componentReader(view, componentType, offset) {
  switch (componentType) {
    case 5120: return view.getInt8(offset);
    case 5121: return view.getUint8(offset);
    case 5122: return view.getInt16(offset, true);
    case 5123: return view.getUint16(offset, true);
    case 5125: return view.getUint32(offset, true);
    case 5126: return view.getFloat32(offset, true);
    default: throw new Error("Tipo de componente GLB no compatible: " + componentType);
  }
}

function componentBytes(componentType) {
  const map = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
  return map[componentType] || 4;
}

function normalizeComponent(value, componentType) {
  if (componentType === 5120) return Math.max(value / 127, -1);
  if (componentType === 5121) return value / 255;
  if (componentType === 5122) return Math.max(value / 32767, -1);
  if (componentType === 5123) return value / 65535;
  if (componentType === 5125) return value / 4294967295;
  return value;
}

function readAccessor(gltf, binaryView, accessorIndex) {
  const accessor = gltf.accessors[accessorIndex];
  if (!accessor || accessor.bufferView === undefined) {
    throw new Error("El GLB incluye un accessor sin buffer integrado.");
  }
  const bufferView = gltf.bufferViews[accessor.bufferView];
  if (!bufferView || bufferView.buffer !== 0) {
    throw new Error("El GLB usa una vista binaria no compatible.");
  }
  const components = componentCount(accessor.type);
  const bytes = componentBytes(accessor.componentType);
  const stride = bufferView.byteStride || components * bytes;
  const baseOffset = (bufferView.byteOffset || 0) + (accessor.byteOffset || 0);
  const data = new DataView(binaryView.buffer, binaryView.byteOffset, binaryView.byteLength);
  const values = new Float32Array(accessor.count * components);
  let outputIndex = 0;
  for (let row = 0; row < accessor.count; row += 1) {
    for (let column = 0; column < components; column += 1) {
      const offset = baseOffset + row * stride + column * bytes;
      let value = componentReader(data, accessor.componentType, offset);
      if (accessor.normalized) value = normalizeComponent(value, accessor.componentType);
      values[outputIndex] = value;
      outputIndex += 1;
    }
  }
  return { values: values, components: components, accessor: accessor };
}

function makeSequentialIndices(count) {
  const values = new Uint32Array(count);
  for (let i = 0; i < count; i += 1) values[i] = i;
  return values;
}

function makeNormals(positions, indices) {
  const normals = new Float32Array(positions.length);
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const a = indices[i] * 3;
    const b = indices[i + 1] * 3;
    const c = indices[i + 2] * 3;
    const abx = positions[b] - positions[a];
    const aby = positions[b + 1] - positions[a + 1];
    const abz = positions[b + 2] - positions[a + 2];
    const acx = positions[c] - positions[a];
    const acy = positions[c + 1] - positions[a + 1];
    const acz = positions[c + 2] - positions[a + 2];
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    [a, b, c].forEach(function (offset) {
      normals[offset] += nx;
      normals[offset + 1] += ny;
      normals[offset + 2] += nz;
    });
  }
  for (let i = 0; i < normals.length; i += 3) {
    const length = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1;
    normals[i] /= length;
    normals[i + 1] /= length;
    normals[i + 2] /= length;
  }
  return normals;
}

function makeColors(colorData, vertexCount, factor) {
  const colors = new Float32Array(vertexCount * 4);
  for (let i = 0; i < vertexCount; i += 1) {
    const source = colorData ? colorData.values : null;
    const components = colorData ? colorData.components : 0;
    colors[i * 4] = Math.max(0, Math.min(1, (source ? source[i * components] : 1) * factor[0]));
    colors[i * 4 + 1] = Math.max(0, Math.min(1, (source ? source[i * components + 1] : 1) * factor[1]));
    colors[i * 4 + 2] = Math.max(0, Math.min(1, (source ? source[i * components + 2] : 1) * factor[2]));
    colors[i * 4 + 3] = Math.max(0, Math.min(1, (source && components > 3 ? source[i * components + 3] : 1) * factor[3]));
  }
  return colors;
}

function makeLineIndices(indices) {
  const lines = new Uint32Array(Math.floor(indices.length / 3) * 6);
  let cursor = 0;
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const a = indices[i];
    const b = indices[i + 1];
    const c = indices[i + 2];
    lines[cursor++] = a; lines[cursor++] = b;
    lines[cursor++] = b; lines[cursor++] = c;
    lines[cursor++] = c; lines[cursor++] = a;
  }
  return lines;
}

function maximumIndex(indices) {
  let maximum = 0;
  for (let i = 0; i < indices.length; i += 1) {
    if (indices[i] > maximum) maximum = indices[i];
  }
  return maximum;
}

function parseGlb(arrayBuffer) {
  const data = new DataView(arrayBuffer);
  if (data.byteLength < 20 || data.getUint32(0, true) !== 0x46546c67) {
    throw new Error("El archivo no parece ser un GLB válido.");
  }
  const version = data.getUint32(4, true);
  if (version !== 2) throw new Error("Solo se admite GLB versión 2.");
  const declaredLength = data.getUint32(8, true);
  if (declaredLength > arrayBuffer.byteLength) throw new Error("El GLB está incompleto.");

  let offset = 12;
  let gltf = null;
  let binary = null;
  while (offset + 8 <= declaredLength) {
    const chunkLength = data.getUint32(offset, true);
    const chunkType = data.getUint32(offset + 4, true);
    offset += 8;
    if (offset + chunkLength > declaredLength) throw new Error("El GLB contiene un bloque dañado.");
    const chunk = arrayBuffer.slice(offset, offset + chunkLength);
    if (chunkType === 0x4e4f534a) {
      const jsonText = new TextDecoder().decode(chunk).replace(/\u0000+$/g, "").trim();
      gltf = JSON.parse(jsonText);
    } else if (chunkType === 0x004e4942) {
      binary = new Uint8Array(chunk);
    }
    offset += chunkLength;
  }
  if (!gltf || !binary) throw new Error("El GLB debe incluir JSON y geometría binaria.");
  if (gltf.buffers && gltf.buffers.some(function (item) { return item.uri; })) {
    throw new Error("Este visor requiere un GLB autocontenido, sin archivos externos.");
  }

  const meshes = [];
  let triangleCount = 0;
  (gltf.meshes || []).forEach(function (mesh, meshIndex) {
    (mesh.primitives || []).forEach(function (primitive, primitiveIndex) {
      if (primitive.mode !== undefined && primitive.mode !== 4) return;
      if (primitive.attributes.POSITION === undefined) return;
      const positionData = readAccessor(gltf, binary, primitive.attributes.POSITION);
      const positions = positionData.values;
      let indices;
      if (primitive.indices !== undefined) {
        const indexData = readAccessor(gltf, binary, primitive.indices);
        indices = new Uint32Array(indexData.values.length);
        for (let i = 0; i < indexData.values.length; i += 1) indices[i] = indexData.values[i];
      } else {
        indices = makeSequentialIndices(positionData.accessor.count);
      }
      const normalData = primitive.attributes.NORMAL === undefined
        ? null
        : readAccessor(gltf, binary, primitive.attributes.NORMAL);
      const normals = normalData ? normalData.values : makeNormals(positions, indices);
      const colorData = primitive.attributes.COLOR_0 === undefined
        ? null
        : readAccessor(gltf, binary, primitive.attributes.COLOR_0);
      const material = gltf.materials && gltf.materials[primitive.material];
      const factor = material && material.pbrMetallicRoughness && material.pbrMetallicRoughness.baseColorFactor
        ? material.pbrMetallicRoughness.baseColorFactor
        : [1, 1, 1, 1];
      const colors = makeColors(colorData, positionData.accessor.count, factor);
      const meshName = mesh.name || ("Malla " + (meshIndex + 1));
      const partName = mesh.primitives.length > 1
        ? meshName + " · pieza " + (primitiveIndex + 1)
        : meshName;
      meshes.push({
        name: partName,
        positions: positions,
        normals: normals,
        colors: colors,
        indices: indices,
        visible: true
      });
      triangleCount += Math.floor(indices.length / 3);
    });
  });
  if (!meshes.length) throw new Error("No se encontraron mallas triangulares en el GLB.");

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  meshes.forEach(function (mesh) {
    for (let i = 0; i < mesh.positions.length; i += 3) {
      minX = Math.min(minX, mesh.positions[i]);
      minY = Math.min(minY, mesh.positions[i + 1]);
      minZ = Math.min(minZ, mesh.positions[i + 2]);
      maxX = Math.max(maxX, mesh.positions[i]);
      maxY = Math.max(maxY, mesh.positions[i + 1]);
      maxZ = Math.max(maxZ, mesh.positions[i + 2]);
    }
  });
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  const centerZ = (minZ + maxZ) / 2;
  const extent = Math.max(maxX - minX, maxY - minY, maxZ - minZ) || 1;
  const scale = 1.8 / extent;
  meshes.forEach(function (mesh) {
    for (let i = 0; i < mesh.positions.length; i += 3) {
      mesh.positions[i] = (mesh.positions[i] - centerX) * scale;
      mesh.positions[i + 1] = (mesh.positions[i + 1] - centerY) * scale;
      mesh.positions[i + 2] = (mesh.positions[i + 2] - centerZ) * scale;
    }
  });
  return { meshes: meshes, triangleCount: triangleCount };
}

function shader(type, source) {
  const item = gl.createShader(type);
  gl.shaderSource(item, source);
  gl.compileShader(item);
  if (!gl.getShaderParameter(item, gl.COMPILE_STATUS)) {
    const reason = gl.getShaderInfoLog(item) || "Error de shader";
    gl.deleteShader(item);
    throw new Error(reason);
  }
  return item;
}

function initRenderer() {
  if (!gl) {
    setViewerError("Este navegador no pudo iniciar WebGL. Prueba con Chrome o Firefox actualizado.");
    return false;
  }
  try {
    const vertexSource = [
      "attribute vec3 aPosition;",
      "attribute vec3 aNormal;",
      "attribute vec4 aColor;",
      "uniform mat4 uMvp;",
      "uniform mat4 uModel;",
      "varying vec3 vNormal;",
      "varying vec4 vColor;",
      "uniform float uFlatColor;",
      "void main(void) {",
      "  gl_Position = uMvp * vec4(aPosition, 1.0);",
      "  vNormal = normalize(mat3(uModel) * aNormal);",
      "  vColor = aColor;",
      "}"
    ].join("\n");
    const fragmentSource = [
      "precision mediump float;",
      "varying vec3 vNormal;",
      "varying vec4 vColor;",
      "void main(void) {",
      "  vec3 lightDir = normalize(vec3(-0.38, 0.72, 0.58));",
      "  float diffuse = max(dot(normalize(vNormal), lightDir), 0.0);",
      "  float light = 0.38 + 0.62 * diffuse;",
      "  float intensity = mix(light, 1.0, uFlatColor);",
      "  gl_FragColor = vec4(vColor.rgb * intensity, vColor.a);",
      "}"
    ].join("\n");
    shaderProgram = gl.createProgram();
    gl.attachShader(shaderProgram, shader(gl.VERTEX_SHADER, vertexSource));
    gl.attachShader(shaderProgram, shader(gl.FRAGMENT_SHADER, fragmentSource));
    gl.linkProgram(shaderProgram);
    if (!gl.getProgramParameter(shaderProgram, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(shaderProgram) || "No se pudo enlazar WebGL.");
    }
    attributes.position = gl.getAttribLocation(shaderProgram, "aPosition");
    attributes.normal = gl.getAttribLocation(shaderProgram, "aNormal");
    attributes.color = gl.getAttribLocation(shaderProgram, "aColor");
    uniforms.mvp = gl.getUniformLocation(shaderProgram, "uMvp");
    uniforms.model = gl.getUniformLocation(shaderProgram, "uModel");
    uniforms.flatColor = gl.getUniformLocation(shaderProgram, "uFlatColor");
    uintIndexExtension = gl.getExtension("OES_element_index_uint");
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(shaderProgram);
    requestAnimationFrame(drawScene);
    return true;
  } catch (error) {
    setViewerError("No se pudo iniciar el visor 3D: " + error.message);
    return false;
  }
}

function makeGpuMesh(mesh) {
  const maxIndex = maximumIndex(mesh.indices);
  if (!uintIndexExtension && maxIndex > 65535) {
    throw new Error("Este navegador no admite mallas de más de 65.535 vértices.");
  }
  const use32 = maxIndex > 65535;
  const indexArray = use32 ? mesh.indices : new Uint16Array(mesh.indices);
  return {
    name: mesh.name,
    visible: true,
    indexCount: indexArray.length,
    lineCount: 0,
    indexType: use32 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
    sourceIndices: mesh.indices,
    positionBuffer: createBuffer(gl.ARRAY_BUFFER, mesh.positions),
    normalBuffer: createBuffer(gl.ARRAY_BUFFER, mesh.normals),
    colorBuffer: createBuffer(gl.ARRAY_BUFFER, mesh.colors),
    indexBuffer: createBuffer(gl.ELEMENT_ARRAY_BUFFER, indexArray),
    lineBuffer: null
  };
}

function ensureLineBuffer(mesh) {
  if (mesh.lineBuffer) return;
  const lines = makeLineIndices(mesh.sourceIndices);
  const lineArray = mesh.indexType === gl.UNSIGNED_INT ? lines : new Uint16Array(lines);
  mesh.lineCount = lineArray.length;
  mesh.lineBuffer = createBuffer(gl.ELEMENT_ARRAY_BUFFER, lineArray);
  mesh.sourceIndices = null;
}

function createBuffer(target, data) {
  const buffer = gl.createBuffer();
  gl.bindBuffer(target, buffer);
  gl.bufferData(target, data, gl.STATIC_DRAW);
  return buffer;
}

function mat4Multiply(a, b) {
  const out = new Float32Array(16);
  for (let column = 0; column < 4; column += 1) {
    for (let row = 0; row < 4; row += 1) {
      out[column * 4 + row] =
        a[0 * 4 + row] * b[column * 4 + 0] +
        a[1 * 4 + row] * b[column * 4 + 1] +
        a[2 * 4 + row] * b[column * 4 + 2] +
        a[3 * 4 + row] * b[column * 4 + 3];
    }
  }
  return out;
}

function rotationX(angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]);
}

function rotationY(angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
}

function perspective(fov, aspect, near, far) {
  const f = 1 / Math.tan(fov / 2);
  const range = 1 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (near + far) * range, -1,
    0, 0, near * far * 2 * range, 0
  ]);
}

function resizeCanvas() {
  if (!gl) return;
  const rect = canvas.getBoundingClientRect();
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.max(1, Math.floor(rect.width * ratio));
  const height = Math.max(1, Math.floor(rect.height * ratio));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
    gl.viewport(0, 0, width, height);
  }
}

function bindAttribute(buffer, location, size) {
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.enableVertexAttribArray(location);
  gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
}

function drawScene() {
  if (!gl) return;
  resizeCanvas();
  gl.clearColor(0.055, 0.075, 0.067, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  if (!currentModel || !shaderProgram) {
    requestAnimationFrame(drawScene);
    return;
  }
  const modelMatrix = mat4Multiply(rotationY(yaw), rotationX(pitch));
  const viewMatrix = new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, -cameraDistance, 1
  ]);
  const projection = perspective(Math.PI / 4, canvas.width / canvas.height, 0.01, 100);
  const mvp = mat4Multiply(projection, mat4Multiply(viewMatrix, modelMatrix));
  gl.useProgram(shaderProgram);
  gl.uniformMatrix4fv(uniforms.mvp, false, mvp);
  gl.uniformMatrix4fv(uniforms.model, false, modelMatrix);
  gl.uniform1f(uniforms.flatColor, flatColorMode ? 1.0 : 0.0);

  currentModel.meshes.forEach(function (mesh) {
    if (!mesh.visible) return;
    bindAttribute(mesh.positionBuffer, attributes.position, 3);
    bindAttribute(mesh.normalBuffer, attributes.normal, 3);
    bindAttribute(mesh.colorBuffer, attributes.color, 4);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.indexBuffer);
    gl.drawElements(gl.TRIANGLES, mesh.indexCount, mesh.indexType, 0);
    if (wireframe) {
      ensureLineBuffer(mesh);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.lineBuffer);
      gl.drawElements(gl.LINES, mesh.lineCount, mesh.indexType, 0);
    }
  });
  requestAnimationFrame(drawScene);
}

function renderParts() {
  const list = byId("partsList");
  list.replaceChildren();
  if (!currentModel || !currentModel.meshes.length) {
    const empty = document.createElement("p");
    empty.className = "empty-parts";
    empty.textContent = "Carga un GLB para ver sus piezas.";
    list.append(empty);
    return;
  }
  currentModel.meshes.forEach(function (mesh, index) {
    const label = document.createElement("label");
    label.className = "part-row";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = mesh.visible;
    checkbox.addEventListener("change", function () {
      mesh.visible = checkbox.checked;
    });
    const name = document.createElement("span");
    name.className = "part-name";
    name.textContent = mesh.name || ("Pieza " + (index + 1));
    label.append(checkbox, name);
    list.append(label);
  });
}

function updateModelStats(triangleCount, format) {
  byId("statParts").textContent = String(currentModel ? currentModel.meshes.length : 0);
  byId("statTriangles").textContent = triangleCount.toLocaleString("es-CL");
  byId("statFormat").textContent = format || "GLB";
  byId("meshStatus").textContent = triangleCount.toLocaleString("es-CL") + " triángulos";
}

async function loadGlb(arrayBuffer, filename, sourceBlob) {
  setViewerError("");
  byId("meshStatus").textContent = "Leyendo modelo…";
  try {
    const parsed = parseGlb(arrayBuffer);
    const gpuMeshes = parsed.meshes.map(makeGpuMesh);
    currentModel = { meshes: gpuMeshes, triangleCount: parsed.triangleCount };
    currentModelBlob = sourceBlob || new Blob([arrayBuffer], { type: "model/gltf-binary" });
    currentFilename = filename || "compost-model.glb";
    byId("modelTitle").textContent = currentFilename;
    byId("emptyState").hidden = true;
    byId("downloadButton").disabled = false;
    byId("cameraStatus").textContent = "Órbita libre";
    updateModelStats(parsed.triangleCount, "GLB");
    renderParts();
    showToast("Modelo cargado en el visor local.", false);
  } catch (error) {
    currentModel = null;
    byId("meshStatus").textContent = "No se pudo leer el modelo";
    setViewerError(error.message);
    showToast(error.message, true);
  }
}

function onModelFile(file) {
  if (!file) return;
  if (!/\.glb$/i.test(file.name)) {
    showToast("Por ahora el visor abre archivos GLB.", true);
    return;
  }
  file.arrayBuffer().then(function (buffer) {
    loadGlb(buffer, file.name, file);
  }).catch(function (error) {
    setViewerError("No se pudo abrir el archivo: " + error.message);
  });
}

async function generateModel() {
  if (!selectedPhotos.length) {
    showToast("Selecciona una foto antes de generar.", true);
    return;
  }
  const form = new FormData();
  selectedPhotos.forEach(function (file) { form.append("photos", file, file.name); });
  byId("generateButton").disabled = true;
  byId("generateLabel").textContent = "Generando…";
  byId("progressBox").hidden = false;
  setViewerError("");
  byId("meshStatus").textContent = "Reconstruyendo en este equipo…";
  try {
    const response = await fetch("/api/generate", { method: "POST", body: form });
    const result = await response.json();
    if (!response.ok) {
      const message = result.details
        ? result.error + "\n\n" + result.details
        : (result.error || "Falló la generación local.");
      setViewerError(message);
      showToast(result.error || "Falló la generación local.", true);
      byId("meshStatus").textContent = "Generación no completada";
      return;
    }
    const modelResponse = await fetch(result.model_url, { cache: "no-store" });
    if (!modelResponse.ok) throw new Error("No se pudo abrir el modelo recién generado.");
    const modelBlob = await modelResponse.blob();
    await loadGlb(await modelBlob.arrayBuffer(), "modelo-compost.glb", modelBlob);
    if (result.warnings && result.warnings.length) {
      showToast(result.warnings.join(" "), true);
    } else {
      showToast(result.message || "Modelo generado localmente.", false);
    }
  } catch (error) {
    setViewerError("No se pudo completar la solicitud local: " + error.message);
    showToast("No se pudo completar la solicitud local.", true);
    byId("meshStatus").textContent = "Generación interrumpida";
  } finally {
    byId("progressBox").hidden = true;
    byId("generateLabel").textContent = "Generar modelo 3D";
    updateGenerateButton();
  }
}

byId("generateButton").addEventListener("click", generateModel);
photosInput.addEventListener("change", function () { setPhotos(photosInput.files); photosInput.value = ""; });
byId("loadModelButton").addEventListener("click", function () { modelInput.click(); });
modelInput.addEventListener("change", function () {
  onModelFile(modelInput.files && modelInput.files[0]);
  modelInput.value = "";
});
byId("downloadButton").addEventListener("click", function () {
  if (!currentModelBlob) return;
  const link = document.createElement("a");
  link.href = URL.createObjectURL(currentModelBlob);
  link.download = currentFilename;
  link.click();
  setTimeout(function () { URL.revokeObjectURL(link.href); }, 1500);
});
byId("wireframeButton").addEventListener("click", function () {
  wireframe = !wireframe;
  byId("wireframeButton").classList.toggle("active", wireframe);
});
byId("colorModeButton").addEventListener("click", function () {
  flatColorMode = !flatColorMode;
  const button = byId("colorModeButton");
  button.classList.toggle("active", flatColorMode);
  button.title = flatColorMode ? "Volver a iluminación de estudio" : "Ver color sin iluminación";
  button.setAttribute("aria-label", button.title);
});
byId("resetViewButton").addEventListener("click", function () {
  yaw = 0.55;
  pitch = -0.16;
  cameraDistance = 3.1;
});

const dropzone = byId("photoDrop");
dropzone.addEventListener("dragover", function (event) {
  event.preventDefault();
  dropzone.classList.add("dragging");
});
dropzone.addEventListener("dragleave", function () { dropzone.classList.remove("dragging"); });
dropzone.addEventListener("drop", function (event) {
  event.preventDefault();
  dropzone.classList.remove("dragging");
  setPhotos(event.dataTransfer.files);
});

const viewport = byId("viewport");
viewport.addEventListener("dragover", function (event) {
  event.preventDefault();
  byId("dragOverlay").hidden = false;
});
viewport.addEventListener("dragleave", function (event) {
  if (!viewport.contains(event.relatedTarget)) byId("dragOverlay").hidden = true;
});
viewport.addEventListener("drop", function (event) {
  event.preventDefault();
  byId("dragOverlay").hidden = true;
  const file = Array.from(event.dataTransfer.files || []).find(function (item) {
    return /\.glb$/i.test(item.name);
  });
  if (file) onModelFile(file);
  else showToast("Suelta un archivo GLB para abrirlo.", true);
});

canvas.addEventListener("pointerdown", function (event) {
  dragPosition = { x: event.clientX, y: event.clientY };
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener("pointermove", function (event) {
  if (!dragPosition) return;
  const dx = event.clientX - dragPosition.x;
  const dy = event.clientY - dragPosition.y;
  yaw += dx * 0.008;
  pitch = Math.max(-1.45, Math.min(1.45, pitch + dy * 0.008));
  dragPosition = { x: event.clientX, y: event.clientY };
});
canvas.addEventListener("pointerup", function () { dragPosition = null; });
canvas.addEventListener("pointercancel", function () { dragPosition = null; });
canvas.addEventListener("wheel", function (event) {
  event.preventDefault();
  cameraDistance = Math.max(1.4, Math.min(8, cameraDistance + event.deltaY * 0.002));
}, { passive: false });

if (initRenderer()) {
  new ResizeObserver(resizeCanvas).observe(byId("viewport"));
  window.addEventListener("resize", resizeCanvas);
}
renderParts();
updatePhotoNote();
checkStatus();
