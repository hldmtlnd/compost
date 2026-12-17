const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { TextDecoder } = require("node:util");

const appSource = fs.readFileSync("web/app.js", "utf8");
const start = appSource.indexOf("function componentCount");
const end = appSource.indexOf("function shader(");
assert.notEqual(start, -1, "GLB parser helpers must be present");
assert.notEqual(end, -1, "GLB parser helper boundary must be present");

const parserSource =
  appSource.slice(start, end) + "\nresult = parseGlb(input);";

function aligned(buffer, fill) {
  let output = buffer;
  while (output.length % 4) {
    output = Buffer.concat([output, Buffer.from([fill])]);
  }
  return output;
}

const positions = new Float32Array([-1, 0, 0, 1, 0, 0, 0, 1, 0]);
const colors = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
const indices = new Uint16Array([0, 1, 2]);
const binary = Buffer.alloc(78);
Buffer.from(positions.buffer).copy(binary, 0);
Buffer.from(colors.buffer).copy(binary, 36);
Buffer.from(indices.buffer).copy(binary, 72);

const document = {
  asset: { version: "2.0" },
  buffers: [{ byteLength: binary.length }],
  bufferViews: [
    { buffer: 0, byteOffset: 0, byteLength: 36 },
    { buffer: 0, byteOffset: 36, byteLength: 36 },
    { buffer: 0, byteOffset: 72, byteLength: 6 }
  ],
  accessors: [
    { bufferView: 0, componentType: 5126, count: 3, type: "VEC3" },
    { bufferView: 1, componentType: 5126, count: 3, type: "VEC3" },
    { bufferView: 2, componentType: 5123, count: 3, type: "SCALAR" }
  ],
  meshes: [{
    name: "Triangle",
    primitives: [{
      attributes: { POSITION: 0, COLOR_0: 1 },
      indices: 2,
      mode: 4
    }]
  }]
};

const jsonChunk = aligned(Buffer.from(JSON.stringify(document)), 0x20);
const binaryChunk = aligned(binary, 0);
const totalLength = 12 + 8 + jsonChunk.length + 8 + binaryChunk.length;
const glb = Buffer.alloc(totalLength);
glb.writeUInt32LE(0x46546c67, 0);
glb.writeUInt32LE(2, 4);
glb.writeUInt32LE(totalLength, 8);
glb.writeUInt32LE(jsonChunk.length, 12);
glb.writeUInt32LE(0x4e4f534a, 16);
jsonChunk.copy(glb, 20);

const binaryOffset = 20 + jsonChunk.length;
glb.writeUInt32LE(binaryChunk.length, binaryOffset);
glb.writeUInt32LE(0x004e4942, binaryOffset + 4);
binaryChunk.copy(glb, binaryOffset + 8);

const context = {
  input: glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength),
  TextDecoder
};
vm.createContext(context);
vm.runInContext(parserSource, context);

const result = context.result;
assert.equal(result.meshes.length, 1);
assert.equal(result.triangleCount, 1);
assert.ok(Math.abs(result.meshes[0].positions[0] + 0.9) < 1e-5);
assert.deepEqual(Array.from(result.meshes[0].colors), [
  1, 0, 0, 1,
  0, 1, 0, 1,
  0, 0, 1, 1
]);
console.log("GLB geometry and vertex-color test passed.");
