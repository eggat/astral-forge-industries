import * as THREE from './vendor/three.module.js';

const host = document.getElementById('armor-view');
const status = document.getElementById('preview-status');
const label = document.getElementById('preview-name');
const root = 'assets/minecraft/textures/';
const imageCache = new Map();
const textureCache = new Map();
const viewAngles = { front: 0, back: Math.PI, left: Math.PI / 2, right: -Math.PI / 2 };
const viewNames = { front: '前', back: '後', left: '左', right: '右' };
// Java ArmorStand defaults, in Minecraft's X/Y/Z degrees.
const standPose = {
  head: [0, 0, 0], body: [0, 0, 0],
  rightArm: [-15, 0, 10], leftArm: [-10, 0, -10],
  rightLeg: [1, 0, 1], leftLeg: [-1, 0, -1],
};

function poseJoint(name, position) {
  const joint = new THREE.Group();
  joint.name = name;
  joint.position.set(...position);
  const [x, y, z] = standPose[name];
  // Minecraft uses Y down / Z back; this viewer uses Y up / Z front.
  joint.rotation.set(THREE.MathUtils.degToRad(x), -THREE.MathUtils.degToRad(y),
    -THREE.MathUtils.degToRad(z), 'ZYX');
  return joint;
}

function vanillaMaterial(texture) {
  // Apply the vanilla entity diffuse curve to raw texture colors, without the
  // colored stage lights, PBR response, tone mapping or a second gamma curve.
  return new THREE.ShaderMaterial({
    uniforms: {
      surface: { value: texture },
      light0: { value: new THREE.Vector3(.2, 1, -.7).normalize() },
      light1: { value: new THREE.Vector3(-.2, 1, .7).normalize() },
    },
    vertexShader: `
      varying vec2 surfaceUv;
      varying vec3 surfaceNormal;
      void main() {
        surfaceUv = uv;
        surfaceNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D surface;
      uniform vec3 light0;
      uniform vec3 light1;
      varying vec2 surfaceUv;
      varying vec3 surfaceNormal;
      void main() {
        vec4 texel = texture2D(surface, surfaceUv);
        if (texel.a < 0.1) discard;
        vec3 n = normalize(surfaceNormal) * (gl_FrontFacing ? 1.0 : -1.0);
        float diffuse = max(dot(light0, n), 0.0) + max(dot(light1, n), 0.0);
        float shade = min(1.0, 0.4 + 0.6 * diffuse);
        gl_FragColor = vec4(texel.rgb * shade, texel.a);
      }
    `,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
}

function loadImage(path) {
  if (!imageCache.has(path)) {
    imageCache.set(path, new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('材質無法載入'));
      image.src = root + path;
    }));
  }
  return imageCache.get(path);
}

function imagePixels(image) {
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(image, 0, 0);
  return context.getImageData(0, 0, image.width, image.height);
}

async function armorTexture(baseMaterial, layer, trim) {
  const key = [baseMaterial, layer, trim?.pattern, trim?.material].join(':');
  if (!textureCache.has(key)) {
    textureCache.set(key, (async () => {
      const base = await loadImage('entity/equipment/' + layer + '/' + baseMaterial + '.png');
      const canvas = document.createElement('canvas');
      canvas.width = base.width;
      canvas.height = base.height;
      const context = canvas.getContext('2d');
      context.imageSmoothingEnabled = false;
      context.drawImage(base, 0, 0);
      if (trim) {
        const palette = trim.material === baseMaterial ? trim.material + '_darker' : trim.material;
        const [pattern, sourcePalette, targetPalette] = await Promise.all([
          loadImage('trims/entity/' + layer + '/' + trim.pattern + '.png'),
          loadImage('palettes/trim_base.png'),
          loadImage('palettes/trim/' + palette + '.png'),
        ]);
        const source = imagePixels(sourcePalette).data;
        const target = imagePixels(targetPalette).data;
        const colors = new Map();
        for (let index = 0; index < source.length; index += 4) {
          colors.set([source[index], source[index + 1], source[index + 2]].join(','),
            [target[index], target[index + 1], target[index + 2], target[index + 3]]);
        }
        const recolored = imagePixels(pattern);
        for (let index = 0; index < recolored.data.length; index += 4) {
          if (!recolored.data[index + 3]) continue;
          const color = colors.get(Array.from(recolored.data.slice(index, index + 3)).join(','));
          if (color) recolored.data.set(color, index);
        }
        const overlay = document.createElement('canvas');
        overlay.width = pattern.width;
        overlay.height = pattern.height;
        overlay.getContext('2d').putImageData(recolored, 0, 0);
        context.drawImage(overlay, 0, 0, canvas.width, canvas.height);
      }
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.NoColorSpace;
      texture.magFilter = THREE.NearestFilter;
      texture.minFilter = THREE.NearestFilter;
      texture.generateMipmaps = false;
      return texture;
    })());
  }
  return textureCache.get(key);
}

// Shared box UV layout for the original armor (64×32) and stand (64×64) textures.
function clothingBox(width, height, depth, u, v, inflate, position, material, mirror = false, textureHeight = 32) {
  const geometry = new THREE.BoxGeometry(width + inflate * 2, height + inflate * 2, depth + inflate * 2);
  const faces = [
    [u + depth + width, v + depth, depth, height],
    [u, v + depth, depth, height],
    [u + depth, v, width, depth],
    [u + depth + width, v, width, depth],
    [u + depth, v + depth, width, height],
    [u + depth * 2 + width, v + depth, width, height],
  ];
  const uv = geometry.attributes.uv;
  for (let face = 0; face < faces.length; face++) {
    const [x, y, w, h] = faces[face];
    // Minecraft reverses the bottom face's vertical UV direction.
    const top = face === 3 ? y + h : y;
    const bottom = face === 3 ? y : y + h;
    const coordinates = [
      [x / 64, 1 - top / textureHeight], [(x + w) / 64, 1 - top / textureHeight],
      [x / 64, 1 - bottom / textureHeight], [(x + w) / 64, 1 - bottom / textureHeight],
    ];
    for (let vertex = 0; vertex < 4; vertex++) uv.setXY(face * 4 + vertex, ...coordinates[vertex]);
  }
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...position);
  if (mirror) mesh.scale.x = -1;
  return mesh;
}

function initialize() {
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1.1, 1.1, 1.2, -1.2, 0.1, 30);
  camera.position.set(0, 1.11, 5);
  camera.lookAt(0, 0.90, 0);
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.domElement.setAttribute('aria-hidden', 'true');
  renderer.domElement.dataset.view = 'front';
  host.prepend(renderer.domElement);

  // Neutral lights illuminate the display plinth only. Model lighting is above.
  scene.add(new THREE.AmbientLight(0xffffff, .8));
  const light = new THREE.DirectionalLight(0xffffff, 1.5);
  light.position.set(3, 5, 5);
  scene.add(light);
  const fill = new THREE.DirectionalLight(0xffffff, .6);
  fill.position.set(-3, 3, -4);
  scene.add(fill);

  const model = new THREE.Group();
  model.scale.setScalar(0.055);
  model.position.y = 0.08;
  scene.add(model);
  const stand = new THREE.Group();
  model.add(stand);
  const standReady = loadImage('entity/armorstand/armorstand.png').then((image) => {
    const texture = new THREE.Texture(image);
    texture.colorSpace = THREE.NoColorSpace;
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.needsUpdate = true;
    const material = vanillaMaterial(texture);
    const joints = {
      head: poseJoint('head', [0, 23, 0]),
      body: poseJoint('body', [0, 24, 0]),
      rightLeg: poseJoint('rightLeg', [-1.9, 12, 0]),
      leftLeg: poseJoint('leftLeg', [1.9, 12, 0]),
    };
    stand.add(...Object.values(joints));
    const standParts = [
      [2, 7, 2, 0, 0, [0, 26.5, 0], 'head'],
      [12, 3, 3, 0, 26, [0, 22.5, 0], 'body'],
      [2, 7, 2, 16, 0, [-2, 17.5, 0], 'body'],
      [2, 7, 2, 48, 16, [2, 17.5, 0], 'body'],
      [8, 2, 2, 0, 48, [0, 13, 0], 'body'],
      [2, 11, 2, 8, 0, [-1.9, 6.5, 0], 'rightLeg'],
      [2, 11, 2, 40, 16, [1.9, 6.5, 0], 'leftLeg', true],
      [12, 1, 12, 0, 32, [0, .5, 0], null],
    ];
    for (const [w, h, d, u, v, position, part, mirror] of standParts) {
      const mesh = clothingBox(w, h, d, u, v, 0, position, material, mirror, 64);
      const parent = joints[part] || stand;
      if (part) mesh.position.sub(parent.position);
      parent.add(mesh);
    }
    renderer.domElement.dataset.stand = 'vanilla';
  });
  const armor = new THREE.Group();
  model.add(armor);

  const platform = new THREE.Mesh(new THREE.CylinderGeometry(.67, .72, .12, 8),
    new THREE.MeshLambertMaterial({ color: 0x242b32 }));
  platform.position.y = 0.01;
  scene.add(platform);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(.62, .012, 4, 8),
    new THREE.MeshBasicMaterial({ color: 0xb6804c }));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = .075;
  scene.add(rim);

  let view = 'front';
  let updateId = 0;
  let currentSelection = '';
  function render() { renderer.render(scene, camera); }
  function resize() {
    const width = Math.max(host.clientWidth, 1);
    const height = Math.max(host.clientHeight, 1);
    const aspect = width / height;
    // Frame the armor more tightly, while keeping the whole stand and plinth
    // visible in every direction, including narrow phone screens.
    const halfHeight = Math.max(1.04, .79 / aspect);
    camera.left = -halfHeight * aspect;
    camera.right = halfHeight * aspect;
    camera.top = halfHeight;
    camera.bottom = -halfHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    render();
  }
  new ResizeObserver(resize).observe(host);

  function clearArmor() {
    armor.traverse((child) => {
      if (child.isMesh) {
        child.geometry.dispose();
        child.material.dispose();
      }
    });
    for (const child of [...armor.children]) {
      armor.remove(child);
    }
  }

  async function update(detail) {
    if (!detail || !Array.isArray(detail.pieces) || detail.pieces.length > 4) return;
    const seen = new Set();
    const pieces = [];
    for (const piece of detail.pieces) {
      if (!piece || !armorTrims.armorParts.includes(piece.item) || seen.has(piece.item) ||
          !['diamond', 'netherite'].includes(piece.material) || piece.trim &&
          (!armorTrims.patterns.some(({ id }) => id === piece.trim.pattern) ||
           !armorTrims.materials.some(({ id }) => id === piece.trim.material))) return;
      seen.add(piece.item);
      pieces.push({ item: piece.item, material: piece.material, trim: piece.trim ?
        { pattern: piece.trim.pattern, material: piece.trim.material } : null });
    }
    const selection = JSON.stringify(pieces);
    if (selection === currentSelection) return;
    currentSelection = selection;
    const requestId = ++updateId;
    host.dataset.ready = 'false';
    label.textContent = pieces.length ? `已穿戴 ${pieces.length}/4 部位` : '空盔甲座';
    status.textContent = '載入展示材質…';
    status.hidden = false;
    host.setAttribute('aria-label', label.textContent + '，' + viewNames[view] + '面');
    try {
      const [, textures] = await Promise.all([standReady, Promise.all(pieces.map((piece) =>
        armorTexture(piece.material, piece.item === 'leggings' ? 'humanoid_leggings' : 'humanoid', piece.trim)
      ))]);
      if (requestId !== updateId) return;
      clearArmor();
      for (const [index, piece] of pieces.entries()) {
        const joints = new Map();
        const add = (part, pivot, w, h, d, u, v, inflate, position, mirror = false) => {
          if (!joints.has(part)) {
            const joint = poseJoint(part, pivot);
            joints.set(part, joint);
            armor.add(joint);
          }
          const joint = joints.get(part);
          const mesh = clothingBox(w, h, d, u, v, inflate, position, vanillaMaterial(textures[index]), mirror);
          mesh.position.sub(joint.position);
          joint.add(mesh);
        };
        if (piece.item === 'helmet') add('head', [0, 23, 0], 8, 8, 8, 0, 0, 1, [0, 27, 0]);
        if (piece.item === 'chestplate') {
          add('body', [0, 24, 0], 8, 12, 4, 16, 16, 1, [0, 18, 0]);
          add('rightArm', [-5, 22, 0], 4, 12, 4, 40, 16, 1, [-6, 18, 0]);
          add('leftArm', [5, 22, 0], 4, 12, 4, 40, 16, 1, [6, 18, 0], true);
        }
        if (piece.item === 'leggings') {
          add('body', [0, 24, 0], 8, 12, 4, 16, 16, .5, [0, 18, 0]);
          add('rightLeg', [-1.9, 13, 0], 4, 12, 4, 0, 16, .4, [-1.9, 7, 0]);
          add('leftLeg', [1.9, 13, 0], 4, 12, 4, 0, 16, .4, [1.9, 7, 0], true);
        }
        if (piece.item === 'boots') {
          add('rightLeg', [-1.9, 13, 0], 4, 12, 4, 0, 16, .9, [-1.9, 7, 0]);
          add('leftLeg', [1.9, 13, 0], 4, 12, 4, 0, 16, .9, [1.9, 7, 0], true);
        }
      }
      status.hidden = true;
      renderer.domElement.dataset.selection = selection;
      renderer.domElement.dataset.parts = pieces.map((piece) => piece.item).join(',');
      host.dataset.ready = 'true';
      render();
    } catch {
      if (requestId !== updateId) return;
      currentSelection = '';
      host.dataset.ready = 'false';
      status.textContent = '盔甲材質載入失敗，請重新整理後重試。';
      status.hidden = false;
    }
  }

  for (const button of document.querySelectorAll('button[data-view]')) {
    button.addEventListener('click', () => {
      view = button.dataset.view;
      model.rotation.y = viewAngles[view];
      renderer.domElement.dataset.view = view;
      for (const control of document.querySelectorAll('button[data-view]')) {
        control.setAttribute('aria-pressed', String(control === button));
      }
      host.setAttribute('aria-label', label.textContent + '，' + viewNames[view] + '面');
      render();
    });
  }
  window.addEventListener('forge:preview', (event) => update(event.detail));
  window.dispatchEvent(new Event('forge:preview-ready'));
  resize();
}

try {
  initialize();
} catch {
  status.textContent = '這個瀏覽器無法啟用 3D 展示，請使用支援 WebGL 的瀏覽器。';
  status.hidden = false;
}
