// Lossless.dll without SPIR-V shaders -> a file the LSFG shader preparer can read.
// The preparer (lib/lsfg.js) reads the SPIR-V copies of the LSFG shaders, which Lossless Scaling had until 3.2.2. From
// 3.3.0 the file only has the Direct3D ones (DXBC), the same as before. Each of the 48 is translated here, instruction
// by instruction, to a SPIR-V module with the bindings of the copies that were removed: b# at #, s# at 16 + #,
// t# at 32 + # and u# at 48 + #. They go to the preparer inside a minimal PE. All of it in the browser, from the
// player's own file.

const RCDATA = 10;
const COUNT = 48;
const USUAL_FIRST_ID = 255;
const SPIRV_MAGIC = 0x07230203;
const DXBC_MAGIC = 0x43425844;

// Per shader: "textures samplers buffers group size" and the format of the images it writes (SPIR-V ImageFormat; 0:
// none declared), which DXBC does not say.
const SHADERS = [
  ['1 1 7 32 32 1', 15], ['5 2 1 16 16 1', 0], ['9 2 3 8 8 1', 4], ['10 2 2 8 8 1', 4], ['3 1 4 8 8 1', 4],
  ['4 1 4 8 8 1', 4], ['4 1 4 8 8 1', 4], ['6 2 1 8 8 1', 2], ['3 1 4 8 8 1', 4], ['4 1 4 8 8 1', 4],
  ['4 1 4 8 8 1', 4], ['6 2 1 8 8 1', 2], ['1 1 2 8 8 1', 4], ['2 1 2 8 8 1', 4], ['2 1 4 8 8 1', 4],
  ['4 1 4 8 8 1', 4], ['2 1 2 8 8 1', 4], ['2 1 2 8 8 1', 4], ['2 1 2 8 8 1', 4], ['3 2 1 8 8 1', 2],
  ['12 1 2 8 8 1', 4], ['2 1 2 8 8 1', 4], ['2 1 2 8 8 1', 4], ['2 1 2 8 8 1', 4], ['2 1 6 32 32 1', 15],
  ['5 2 3 8 8 1', 4], ['6 2 1 8 8 1', 4], ['3 1 2 8 8 1', 4], ['2 1 2 8 8 1', 4], ['2 1 2 8 8 1', 4],
  ['4 2 1 8 8 1', 2], ['3 1 2 8 8 1', 4], ['2 1 2 8 8 1', 4], ['2 1 2 8 8 1', 4], ['4 2 1 8 8 1', 2],
  ['1 1 1 8 8 1', 4], ['1 1 1 8 8 1', 4], ['1 1 2 8 8 1', 4], ['2 1 2 8 8 1', 4], ['1 1 1 8 8 1', 4],
  ['1 1 1 8 8 1', 4], ['1 1 1 8 8 1', 4], ['2 2 1 8 8 1', 2], ['6 1 2 8 8 1', 4], ['2 1 2 8 8 1', 4],
  ['2 1 2 8 8 1', 4], ['2 1 2 8 8 1', 4], ['2 1 6 32 32 1', 15],
];

function fail(reason) {
  throw new Error('lossless_version: ' + reason);
}

// Every RCDATA resource of a PE file: Map(id -> Uint8Array).
export function readResources(dll) {
  const d = new DataView(dll.buffer, dll.byteOffset, dll.byteLength);
  const pe = d.getUint32(0x3c, true);
  if (d.getUint32(pe, true) !== 0x4550) {
    fail('not a PE file');
  }
  const sections = d.getUint16(pe + 6, true);
  const optional = pe + 24;
  const directories = optional + (d.getUint16(optional, true) === 0x20b ? 112 : 96);
  const root = d.getUint32(directories + 16, true);
  const table = optional + d.getUint16(pe + 20, true);
  const offsetOf = (rva) => {
    for (let i = 0; i < sections; i++) {
      const s = table + 40 * i;
      const start = d.getUint32(s + 12, true);
      if (rva >= start && rva < start + Math.max(d.getUint32(s + 8, true), d.getUint32(s + 16, true))) {
        return rva - start + d.getUint32(s + 20, true);
      }
    }
    return fail('resource outside the file');
  };
  const out = new Map();
  const base = offsetOf(root);
  const walk = (at, path) => {
    const entries = d.getUint16(at + 12, true) + d.getUint16(at + 14, true);
    for (let i = 0; i < entries; i++) {
      const id = d.getUint32(at + 16 + 8 * i, true);
      const child = d.getUint32(at + 20 + 8 * i, true);
      if (child >>> 31) {
        if (path.length < 3) {
          walk(base + (child & 0x7fffffff), [...path, id]);
        }
      } else if (path[0] === RCDATA) {
        const data = offsetOf(d.getUint32(base + child, true));
        out.set(path[1], dll.subarray(data, data + d.getUint32(base + child + 4, true)));
      }
    }
  };
  walk(base, []);
  return out;
}

// --- DXBC ------------------------------------------------------------------------------------------------------------

const OP = {
  add: 0, and: 1, div: 14, dp3: 16, dp4: 17, else: 18, endif: 21, exp: 25, ge: 29, iadd: 30, if: 31, ieq: 32, imad: 35,
  imul: 38, ine: 39, ishl: 41, itof: 43, log: 47, mad: 50, min: 51, max: 52, mov: 54, movc: 55, mul: 56, resinfo: 61,
  ret: 62, sample_l: 72, udiv: 78, ushr: 85, utof: 86, dcl_resource: 88, dcl_constant_buffer: 89, dcl_sampler: 90,
  dcl_input: 95, dcl_temps: 104, dcl_global_flags: 106, dcl_thread_group: 155, dcl_uav_typed: 156,
  dcl_tgsm_structured: 160, ld_structured: 167, store_structured: 168, store_uav_typed: 164, sync: 190,
};
const NAMES = Object.fromEntries(Object.entries(OP).map(([name, code]) => [code, name]));
const TEMP = 0, IMM32 = 4, SAMPLER = 6, RESOURCE = 7, CBUFFER = 8, NULL = 13, UAV = 30, TGSM = 31, THREAD = 32, LOCAL = 34;

function chunksOf(bytes) {
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = {};
  for (let i = 0; i < d.getUint32(28, true); i++) {
    const at = d.getUint32(32 + 4 * i, true);
    out[String.fromCharCode(...bytes.subarray(at, at + 4))] = bytes.subarray(at + 8, at + 8 + d.getUint32(at + 4, true));
  }
  return out;
}

// The bytes may not be aligned to 4 inside the file.
const wordsOf = (bytes) => new Uint32Array(bytes.slice(0, bytes.length & ~3).buffer);

function readOperand(t, at) {
  const token = t[at++];
  const operand = { type: (token >>> 12) & 0xff, mask: 0, swizzle: [0, 0, 0, 0], negate: false, abs: false, index: [] };
  const components = token & 3;
  const bits = (token >>> 4) & 0xff;
  if (components === 2) {
    switch ((token >>> 2) & 3) {
      case 0: operand.mask = bits & 15; operand.swizzle = [0, 1, 2, 3]; break;
      case 1: operand.swizzle = [0, 1, 2, 3].map((i) => (bits >>> (2 * i)) & 3); break;
      default: operand.swizzle.fill(bits & 3);
    }
  }
  for (let more = token >>> 31; more;) {
    const extension = t[at++];
    more = extension >>> 31;
    if ((extension & 0x3f) === 1) {
      operand.negate = ((extension >>> 6) & 1) !== 0;
      operand.abs = ((extension >>> 6) & 2) !== 0;
    }
  }
  if (operand.type === IMM32) {
    operand.values = components === 1 ? Array(4).fill(t[at]) : [...t.subarray(at, at + 4)];
    operand.swizzle = [0, 1, 2, 3];
    return [operand, at + (components === 1 ? 1 : 4)];
  }
  for (let i = 0; i < ((token >>> 20) & 3); i++) {
    if ((token >>> (22 + 3 * i)) & 7) {
      fail('relative index');
    }
    operand.index.push(t[at++]);
  }
  return [operand, at];
}

// { instructions, textures, samplers, uavs, cbuffer (vec4s, 0: none), tgsm: { stride, count }, group, names }
export function parseShader(bytes) {
  const chunks = chunksOf(bytes);
  const t = wordsOf(chunks.SHEX || chunks.SHDR || fail('no code'));
  const s = { instructions: [], textures: 0, samplers: 0, uavs: 0, cbuffer: 0, tgsm: null, group: [1, 1, 1], names: {} };
  for (let at = 2; at < t[1];) {
    const token = t[at];
    const code = token & 0x7ff;
    const end = at + ((token >>> 24) & 0x7f);
    const name = NAMES[code];
    if (!name || end === at) {
      fail('instruction ' + code);
    }
    let i = at + 1;
    const offset = [0, 0];
    for (let more = token >>> 31; more;) {
      const extension = t[i++];
      more = extension >>> 31;
      if ((extension & 0x3f) === 1) {
        offset[0] = (extension << 19) >> 28;
        offset[1] = (extension << 15) >> 28;
      }
    }
    if (name === 'dcl_thread_group') {
      s.group = [t[i], t[i + 1], t[i + 2]];
    } else if (name === 'dcl_resource') {
      s.textures++;
    } else if (name === 'dcl_sampler') {
      s.samplers++;
    } else if (name === 'dcl_uav_typed') {
      s.uavs++;
    } else if (name === 'dcl_constant_buffer') {
      const [operand] = readOperand(t, i);
      if (operand.index[0] !== 0) {
        fail('constant buffer ' + operand.index[0]);
      }
      s.cbuffer = operand.index[1];
    } else if (name === 'dcl_tgsm_structured') {
      const [, next] = readOperand(t, i);
      s.tgsm = { stride: t[next], count: t[next + 1] };
    } else if (!name.startsWith('dcl_')) {
      const operands = [];
      while (i < end) {
        const [operand, next] = readOperand(t, i);
        operands.push(operand);
        i = next;
      }
      s.instructions.push({ name, control: (token >>> 11) & 0x1fff, operands, offset });
    }
    at = end;
  }
  if (chunks.RDEF) {
    const r = chunks.RDEF;
    const d = new DataView(r.buffer, r.byteOffset, r.byteLength);
    for (let i = 0; i < d.getUint32(8, true); i++) {
      const at = d.getUint32(12, true) + 32 * i;
      const start = d.getUint32(at, true);
      const kind = { 0: 'b', 2: 't', 3: 's', 4: 'u' }[d.getUint32(at + 4, true)];
      s.names[kind + d.getUint32(at + 20, true)] = String.fromCharCode(...r.subarray(start, r.indexOf(0, start)));
    }
  }
  return s;
}

const signatureOf = (s) => `${s.textures} ${s.samplers} ${s.uavs} ${s.group.join(' ')}`;

// --- SPIR-V ----------------------------------------------------------------------------------------------------------

const scratch = new DataView(new ArrayBuffer(4));
function floatBits(value) {
  scratch.setFloat32(0, value);
  return scratch.getUint32(0);
}

function textWords(text) {
  const words = new Uint32Array((text.length >> 2) + 1);
  for (let i = 0; i < text.length; i++) {
    words[i >> 2] |= text.charCodeAt(i) << (8 * (i & 3));
  }
  return [...words];
}

const inst = (code, ...words) => [((words.length + 1) << 16) | code, ...words];

function assemble(next, parts) {
  return new Uint8Array(new Uint32Array([SPIRV_MAGIC, 0x00010000, 0, next, 0, ...parts.flat()]).buffer);
}

// A module that does nothing: for the places the preparer looks at but does not use.
function emptyModule(float16) {
  return assemble(6, [
    inst(17, 1), ...(float16 ? [inst(17, 9)] : []), inst(14, 0, 1), inst(15, 5, 4, ...textWords('main')),
    inst(16, 4, 17, 1, 1, 1), inst(19, 1), inst(33, 2, 1), inst(54, 1, 4, 0, 2), inst(248, 5), inst(253), inst(56),
  ]);
}

// s: what parseShader returns. format: the one of its images.
export function toSpirv(s, format) {
  let next = 1;
  const id = () => next++;
  const names = [], decorations = [], globals = [];
  const known = new Map();
  const global = (key, make) => {
    if (!known.has(key)) {
      const result = id();
      known.set(key, result);
      globals.push(make(result));
    }
    return known.get(key);
  };

  const tVoid = global('void', (r) => inst(19, r));
  const tBool = global('bool', (r) => inst(20, r));
  const tUint = global('uint', (r) => inst(21, r, 32, 0));
  const tInt = global('int', (r) => inst(21, r, 32, 1));
  const tFloat = global('float', (r) => inst(22, r, 32));
  const vector = (type, n) => global(`vector ${type} ${n}`, (r) => inst(23, r, type, n));
  const pointer = (storage, type) => global(`pointer ${storage} ${type}`, (r) => inst(32, r, storage, type));
  const constant = (type, bits) => global(`constant ${type} ${bits >>> 0}`, (r) => inst(43, type, r, bits >>> 0));
  const uint = (n) => constant(tUint, n);
  const vec4 = vector(tFloat, 4);
  const ivec2 = vector(tInt, 2);

  const variable = (type, storage, name, ...decorate) => {
    const result = id();
    globals.push(inst(59, pointer(storage, type), result, storage));
    if (name) {
      names.push(inst(5, result, ...textWords(name)));
    }
    for (const d of decorate) {
      decorations.push(inst(71, result, ...d));
    }
    return result;
  };
  const bound = (type, storage, kind, i, base) =>
    variable(type, storage, s.names[kind + i] || kind + i, [34, 0], [33, base + i]);

  const samplers = [], textures = [], uavs = [];
  const tSampler = s.samplers ? global('sampler', (r) => inst(26, r)) : 0;
  const tTexture = s.textures ? global('texture', (r) => inst(25, r, tFloat, 1, 2, 0, 0, 1, 0)) : 0;
  const tSampled = s.textures ? global('sampled', (r) => inst(27, r, tTexture)) : 0;
  const tImage = s.uavs ? global('image', (r) => inst(25, r, tFloat, 1, 2, 0, 0, 2, format)) : 0;
  for (let i = 0; i < s.samplers; i++) {
    samplers.push(bound(tSampler, 0, 's', i, 16));
  }
  for (let i = 0; i < s.textures; i++) {
    textures.push(bound(tTexture, 0, 't', i, 32));
  }
  for (let i = 0; i < s.uavs; i++) {
    uavs.push(bound(tImage, 0, 'u', i, 48));
  }
  let buffer = 0, shared = 0;
  if (s.cbuffer) {
    const array = global('cb array', (r) => (decorations.push(inst(71, r, 6, 16)), inst(28, r, vec4, uint(s.cbuffer))));
    const block = global('cb', (r) => inst(30, r, array));
    decorations.push(inst(71, block, 2), inst(72, block, 0, 35, 0));
    buffer = bound(block, 2, 'b', 0, 0);
  }
  if (s.tgsm) {
    const length = uint((s.tgsm.stride / 4) * s.tgsm.count);
    shared = variable(global('gs', (r) => inst(28, r, tFloat, length)), 4, 'gs');
  }
  const uvec3 = vector(tUint, 3);
  const inputs = new Map();
  const input = (type) => {
    if (!inputs.has(type)) {
      inputs.set(type, variable(uvec3, 1, '', [11, type === THREAD ? 28 : 27]));
    }
    return inputs.get(type);
  };

  // Code. Registers are followed component by component, without variables: where the two sides of an `if` meet, what
  // changed in them goes through OpPhi. A value: { type: 'f' | 'u', id, bits (constants), from: [vector, component] }.
  let code = [];
  const push = (...words) => code.push(inst(...words));
  const make = (op, type, ...words) => {
    const result = id();
    push(op, type, result, ...words);
    return result;
  };
  const extended = id();
  const glsl = (n, ...args) => make(12, tFloat, extended, n, ...args);
  const F = (result) => ({ type: 'f', id: result, other: [] });
  const U = (result) => ({ type: 'u', id: result, other: [] });
  const K = (bits) => ({ type: 'k', bits: bits >>> 0 });

  // Open blocks, the innermost last: a conversion made in one that is closed cannot be used any more.
  const scopes = [0];
  let scopeCount = 0;
  const as = (value, type) => {
    if (value.type === 'k') {
      return constant(type === 'f' ? tFloat : tUint, value.bits);
    }
    if (value.type === type) {
      return value.id;
    }
    const made = value.other.find((o) => scopes.includes(o.scope));
    if (made) {
      return made.id;
    }
    const result = make(124, type === 'f' ? tFloat : tUint, value.id);
    value.other.push({ scope: scopes[scopes.length - 1], id: result });
    return result;
  };

  let registers = new Map();
  const start = id();
  let label = start;
  const read = (operand, component, type) => {
    const c = operand.swizzle[component];
    let value;
    switch (operand.type) {
      case TEMP: value = registers.get(4 * operand.index[0] + c) || K(0); break;
      case IMM32: value = K(operand.values[component]); break;
      case CBUFFER: {
        const address = make(65, pointer(2, tFloat), buffer, uint(0), uint(operand.index[1]), uint(c));
        value = F(make(61, tFloat, address));
        break;
      }
      case THREAD: case LOCAL:
        value = U(make(81, tUint, make(61, uvec3, input(operand.type)), c));
        break;
      default: fail('operand ' + operand.type);
    }
    if (operand.abs || operand.negate) {
      if (type !== 'f') {
        fail('modifier of an integer');
      }
      let result = as(value, 'f');
      if (operand.abs) {
        result = glsl(4, result);
      }
      if (operand.negate) {
        result = make(127, tFloat, result);
      }
      value = F(result);
    }
    return value;
  };
  const f = (operand, component) => as(read(operand, component, 'f'), 'f');
  const u = (operand, component) => as(read(operand, component, 'u'), 'u');
  const isFloat = (operand) => operand.abs || operand.negate;

  const floats = (operand, n) => {
    const values = [0, 1, 2, 3].slice(0, n).map((c) => read(operand, c, 'f'));
    const from = values[0].from;
    if (n === 4 && from && values.every((v, c) => v.from && v.from[0] === from[0] && v.from[1] === c)) {
      return from[0];
    }
    const ids = values.map((v) => as(v, 'f'));
    const type = vector(tFloat, n);
    if (values.every((v) => v.type === 'k')) {
      return global(`composite ${type} ${ids}`, (r) => inst(44, type, r, ...ids));
    }
    return make(80, type, ...ids);
  };
  const address = (operand) => make(80, ivec2, make(124, tInt, u(operand, 0)), make(124, tInt, u(operand, 1)));

  // Every component is computed before any is written: source and destination may be the same register.
  const write = (operand, compute) => {
    if (operand.type === NULL) {
      return;
    }
    if (operand.type !== TEMP) {
      fail('destination ' + operand.type);
    }
    const values = [0, 1, 2, 3].map((c) => ((operand.mask >> c) & 1 ? compute(c) : null));
    values.forEach((value, c) => value && registers.set(4 * operand.index[0] + c, value));
  };
  const mask = (condition) => U(make(169, tUint, condition, uint(0xffffffff), uint(0)));
  const binaryF = (op) => ([d, a, b]) => write(d, (c) => F(make(op, tFloat, f(a, c), f(b, c))));
  const binaryU = (op) => ([d, a, b]) => write(d, (c) => U(make(op, tUint, u(a, c), u(b, c))));
  const shift = (op) => ([d, a, b]) => write(d, (c) => U(make(op, tUint, u(a, c), make(199, tUint, u(b, c), uint(31)))));
  const dot = (n) => ([d, a, b]) => {
    const result = F(make(148, tFloat, floats(a, n), floats(b, n)));
    write(d, () => result);
  };
  const shiftedAddress = (index, offset, component) => {
    const element = make(132, tUint, u(index, 0), uint(s.tgsm.stride / 4));
    const word = make(194, tUint, u(offset, 0), uint(2));
    return make(65, pointer(4, tFloat), shared, make(128, tUint, make(128, tUint, element, word), uint(component)));
  };

  const ifs = [];
  const closeSide = () => {
    const side = { code, registers, label, scope: scopes.pop() };
    return side;
  };
  const openSide = (registersBefore) => {
    code = [];
    label = id();
    registers = new Map(registersBefore);
    scopes.push(++scopeCount);
    push(248, label);
    return label;
  };

  const EMIT = {
    mov: ([d, a]) => write(d, (c) => read(a, c, isFloat(a) ? 'f' : 'u')),
    movc: ([d, test, a, b]) => write(d, (c) => {
      const condition = make(171, tBool, u(test, c), uint(0));
      return F(make(169, tFloat, condition, f(a, c), f(b, c)));
    }),
    add: binaryF(129), mul: binaryF(133), div: binaryF(136),
    mad: ([d, a, b, e]) => write(d, (c) => F(make(129, tFloat, make(133, tFloat, f(a, c), f(b, c)), f(e, c)))),
    min: ([d, a, b]) => write(d, (c) => F(glsl(37, f(a, c), f(b, c)))),
    max: ([d, a, b]) => write(d, (c) => F(glsl(40, f(a, c), f(b, c)))),
    exp: ([d, a]) => write(d, (c) => F(glsl(29, f(a, c)))),
    log: ([d, a]) => write(d, (c) => F(glsl(30, f(a, c)))),
    dp3: dot(3), dp4: dot(4),
    ge: ([d, a, b]) => write(d, (c) => mask(make(190, tBool, f(a, c), f(b, c)))),
    ieq: ([d, a, b]) => write(d, (c) => mask(make(170, tBool, u(a, c), u(b, c)))),
    ine: ([d, a, b]) => write(d, (c) => mask(make(171, tBool, u(a, c), u(b, c)))),
    iadd: binaryU(128), and: binaryU(199), ishl: shift(196), ushr: shift(194),
    imul: ([high, d, a, b]) => {
      if (high.type !== NULL) {
        fail('64-bit product');
      }
      write(d, (c) => U(make(132, tUint, u(a, c), u(b, c))));
    },
    imad: ([d, a, b, e]) => write(d, (c) => U(make(128, tUint, make(132, tUint, u(a, c), u(b, c)), u(e, c)))),
    udiv: ([quotient, remainder, a, b]) => {
      if (quotient.type !== NULL && remainder.type !== NULL) {
        fail('udiv with two results');
      }
      write(quotient, (c) => U(make(134, tUint, u(a, c), u(b, c))));
      write(remainder, (c) => U(make(137, tUint, u(a, c), u(b, c))));
    },
    itof: ([d, a]) => write(d, (c) => {
      const value = read(a, c, 'u');
      return value.type === 'k' ? K(floatBits(value.bits | 0)) : F(make(111, tFloat, make(124, tInt, as(value, 'u'))));
    }),
    utof: ([d, a]) => write(d, (c) => F(make(112, tFloat, u(a, c)))),
    resinfo: ([d, level, texture], { control }) => {
      if (control !== 0) {
        fail('resinfo ' + control);
      }
      const size = make(103, ivec2, make(61, tTexture, textures[texture.index[0]]), make(124, tInt, u(level, 0)));
      write(d, (c) => {
        const component = texture.swizzle[c];
        if (component > 1) {
          fail('levels of a texture');
        }
        return F(make(111, tFloat, make(81, tInt, size, component)));
      });
    },
    sample_l: ([d, at, texture, sampler, level], { offset }) => {
      const sampled = make(86, tSampled, make(61, tTexture, textures[texture.index[0]]), make(61, tSampler, samplers[sampler.index[0]]));
      const place = floats(at, 2);
      const operands = [f(level, 0)];
      let kinds = 2;
      if (offset[0] || offset[1]) {
        kinds |= 8;
        const x = constant(tInt, offset[0]), y = constant(tInt, offset[1]);
        operands.push(global(`offset ${x} ${y}`, (r) => inst(44, ivec2, r, x, y)));
      }
      const texel = make(88, vec4, sampled, place, kinds, ...operands);
      write(d, (c) => ({ ...F(make(81, tFloat, texel, texture.swizzle[c])), from: [texel, texture.swizzle[c]] }));
    },
    store_uav_typed: ([image, at, value]) => {
      push(99, make(61, tImage, uavs[image.index[0]]), address(at), floats(value, 4));
    },
    ld_structured: ([d, index, offset, memory]) =>
      write(d, (c) => F(make(61, tFloat, shiftedAddress(index, offset, memory.swizzle[c])))),
    store_structured: ([memory, index, offset, value]) => {
      for (let c = 0; c < 4; c++) {
        if ((memory.mask >> c) & 1) {
          push(62, shiftedAddress(index, offset, c), f(value, c));
        }
      }
    },
    sync: (_, { control }) => {
      if (control !== 3) {
        fail('sync ' + control);
      }
      push(224, uint(2), uint(2), uint(0x108));
    },
    if: ([test], { control }) => {
      const condition = make(control & 0x80 ? 171 : 170, tBool, u(test, 0), uint(0));
      const before = { code, registers, label, condition };
      ifs.push(before);
      before.first = openSide(registers);
    },
    else: () => {
      const before = ifs[ifs.length - 1];
      before.then = closeSide();
      before.second = openSide(before.registers);
    },
    endif: () => {
      const before = ifs.pop();
      const merge = id();
      const last = closeSide();
      const sides = before.then ? [before.then, last] : [last];
      const other = before.then ? null : { registers: before.registers, label: before.label, code: before.code };
      const both = other ? [last, other] : sides;
      const phis = [];
      const merged = new Map(before.registers);
      for (const key of new Set(both.flatMap((side) => [...side.registers.keys()]))) {
        const values = both.map((side) => side.registers.get(key) || K(0));
        if (values[0] === values[1]) {
          continue;
        }
        const type = values.some((v) => v.type === 'f') ? 'f' : 'u';
        const result = id();
        const pairs = both.map((side, i) => {
          code = side.code;
          scopes.push(side.scope ?? scopes[scopes.length - 1]);
          const value = as(values[i], type);
          scopes.pop();
          return [value, side.label];
        });
        phis.push(inst(245, type === 'f' ? tFloat : tUint, result, ...pairs.flat()));
        merged.set(key, type === 'f' ? F(result) : U(result));
      }
      for (const side of sides) {
        side.code.push(inst(249, merge));
      }
      before.code.push(inst(247, merge, 0), inst(250, before.condition, before.first, before.second || merge));
      code = before.code;
      for (const side of sides) {
        for (const part of side.code) {
          code.push(part);
        }
      }
      label = merge;
      push(248, merge);
      code.push(...phis);
      registers = merged;
    },
    ret: () => {},
  };

  s.instructions.forEach((i, n) => {
    if (i.name === 'ret' && n !== s.instructions.length - 1) {
      fail('early return');
    }
    (EMIT[i.name] || fail(i.name))(i.operands, i);
  });

  const main = id();
  const tMain = global('main type', (r) => inst(33, r, tVoid));
  const capabilities = [1, ...(format === 0 ? [56] : []), ...([0, 1, 2, 3, 4].includes(format) ? [] : [49]), 50];
  return assemble(next, [
    ...capabilities.map((c) => inst(17, c)),
    inst(11, extended, ...textWords('GLSL.std.450')),
    inst(14, 0, 1),
    inst(15, 5, main, ...textWords('main'), ...inputs.values()),
    inst(16, main, 17, ...s.group),
    ...names, ...decorations, ...globals,
    inst(54, tVoid, main, 0, tMain), inst(248, start), ...code, inst(253), inst(56),
  ]);
}

// --- The file for the preparer ---------------------------------------------------------------------------------------

// A PE with one section, the resources. modules: [[id, bytes]] in order of id.
function buildPe(modules) {
  const header = 0x200;
  const rva = 0x1000;
  const entries = 16 + 8 + 16 + 8 * modules.length;
  const dataEntries = entries + 24 * modules.length;
  const start = dataEntries + 16 * modules.length;
  const size = modules.reduce((at, [, bytes]) => at + ((bytes.length + 15) & ~15), start);
  const out = new Uint8Array(header + size);
  const d = new DataView(out.buffer);
  d.setUint16(0, 0x5a4d, true);
  d.setUint32(0x3c, 0x40, true);
  d.setUint32(0x40, 0x4550, true);
  d.setUint16(0x46, 1, true); // sections
  d.setUint16(0x54, 240, true); // optional header
  const optional = 0x58;
  d.setUint16(optional, 0x20b, true);
  d.setUint32(optional + 108, 16, true);
  d.setUint32(optional + 128, rva, true);
  d.setUint32(optional + 132, size, true);
  const section = optional + 240;
  out.set([0x2e, 0x72, 0x73, 0x72, 0x63], section);
  [size, rva, size, header].forEach((v, i) => d.setUint32(section + 8 + 4 * i, v, true));
  const directory = (at, count) => d.setUint16(header + at + 14, count, true);
  const entry = (at, id, child) => {
    d.setUint32(header + at, id, true);
    d.setUint32(header + at + 4, child, true);
  };
  directory(0, 1);
  entry(16, RCDATA, 0x80000000 | 24);
  directory(24, modules.length);
  let at = start;
  modules.forEach(([id, bytes], i) => {
    entry(40 + 8 * i, id, 0x80000000 | (entries + 24 * i));
    directory(entries + 24 * i, 1);
    entry(entries + 24 * i + 16, 1033, dataEntries + 16 * i);
    d.setUint32(header + dataEntries + 16 * i, rva + at, true);
    d.setUint32(header + dataEntries + 16 * i + 4, bytes.length, true);
    out.set(bytes, header + at);
    at += (bytes.length + 15) & ~15;
  });
  return out;
}

const magicOf = (bytes) => (bytes.length < 4 ? 0 : (bytes[0] | (bytes[1] << 8) | (bytes[2] << 16) | (bytes[3] << 24)) >>> 0);

// The 48 shaders, by what they read and write: another version may have them at other ids.
function findShaders(resources) {
  const signatures = new Map();
  const matches = (id, i) => {
    const bytes = resources.get(id);
    if (!bytes || magicOf(bytes) !== DXBC_MAGIC) {
      return false;
    }
    if (!signatures.has(id)) {
      let signature = '';
      try {
        signature = signatureOf(parseShader(bytes));
      } catch (e) {
        // one of another effect
      }
      signatures.set(id, signature);
    }
    return signatures.get(id) === SHADERS[i][0];
  };
  for (const first of [USUAL_FIRST_ID, ...[...resources.keys()].sort((a, b) => a - b)]) {
    if (SHADERS.every((_, i) => matches(first + i, i))) {
      return first;
    }
  }
  return fail('no LSFG shaders');
}

// dll: Uint8Array of Lossless.dll. Returns it as it is when the preparer can read it.
export function withSpirv(dll) {
  const resources = readResources(dll);
  if ([...resources.values()].some((bytes) => magicOf(bytes) === SPIRV_MAGIC)) {
    return dll;
  }
  const first = findShaders(resources);
  // Two copies of 1 + 48, at the ids they had: first the one with 16-bit floats, which the preparer wants there and does
  // not use, and then the one it reads. The first of each copy is not used either.
  const modules = [];
  for (let i = 0; i <= COUNT; i++) {
    modules.push([303 + i, emptyModule(true)]);
  }
  modules.push([352, emptyModule(false)]);
  for (let i = 0; i < COUNT; i++) {
    modules.push([353 + i, toSpirv(parseShader(resources.get(first + i)), SHADERS[i][1])]);
  }
  return buildPe(modules);
}
