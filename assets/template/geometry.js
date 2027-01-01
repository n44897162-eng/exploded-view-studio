/* Exploded View Studio - procedural 3D geometry, materials and stage builders.
   No external models, textures, fonts, or services. */
(() => {
  'use strict';

  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  const num = (value, fallback) => (Number.isFinite(Number(value)) ? Number(value) : fallback);

  // Soft contact shadow without a real shadow catcher (avoiding a large
  // ShadowMaterial disc on grid/plain backdrops).
  function makeContactShadowTexture() {
    const surface = document.createElement('canvas');
    surface.width = 256;
    surface.height = 256;
    const ctx = surface.getContext('2d');
    const gradient = ctx.createRadialGradient(128, 128, 6, 128, 128, 126);
    gradient.addColorStop(0, 'rgba(0,0,0,0.72)');
    gradient.addColorStop(0.34, 'rgba(0,0,0,0.34)');
    gradient.addColorStop(0.7, 'rgba(0,0,0,0.08)');
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 256, 256);
    const texture = new THREE.CanvasTexture(surface);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  // Small deterministic micro-surface map: keeps close-up surfaces from
  // reading as flat color when the user pinch-zooms on a phone.
  function makeMicroSurfaceTexture(maxAnisotropy = 1) {
    const surface = document.createElement('canvas');
    surface.width = 256;
    surface.height = 256;
    const ctx = surface.getContext('2d');
    const image = ctx.createImageData(256, 256);
    for (let y = 0; y < 256; y += 1) {
      for (let x = 0; x < 256; x += 1) {
        const noise = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
        const grain = (noise - Math.floor(noise)) * 18;
        const brushed = Math.sin(y * 0.42) * 3;
        const value = clamp(124 + grain + brushed, 96, 154);
        const offset = (y * 256 + x) * 4;
        image.data[offset] = value;
        image.data[offset + 1] = value;
        image.data[offset + 2] = value;
        image.data[offset + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
    const texture = new THREE.CanvasTexture(surface);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(5, 5);
    texture.anisotropy = Math.min(8, Math.max(1, num(maxAnisotropy, 1)));
    return texture;
  }

  function createMaterials({ palette = {}, design = {}, microSurface = null } = {}) {
    const colors = design.colors || {};
    const sceneConfig = design.scene || {};
    const accentColor = new THREE.Color(colors.accent || 0xff6b2c);
    const altColor = new THREE.Color(colors.alt || 0x58d8ff);
    const bodyRoughness = num(sceneConfig.bodyRoughness, 0.48);
    const bodyMetalness = num(sceneConfig.bodyMetalness, 0.48);
    const materialOptions = (options) => new THREE.MeshStandardMaterial({
      side: THREE.FrontSide,
      envMapIntensity: 0.55,
      ...options
    });

    const materials = {
      body: materialOptions({ color: palette.body || 0x37424b, roughness: bodyRoughness, metalness: bodyMetalness, bumpMap: microSurface, bumpScale: 0.004 }),
      bodyLight: materialOptions({ color: palette.bodyLight || 0x71808b, roughness: 0.4, metalness: 0.5, bumpMap: microSurface, bumpScale: 0.0025 }),
      dark: materialOptions({ color: palette.dark || 0x12171d, roughness: 0.62, metalness: 0.32, bumpMap: microSurface, bumpScale: 0.002 }),
      black: materialOptions({ color: 0x0a0d10, roughness: 0.78, metalness: 0.11 }),
      prop: materialOptions({ color: 0x2a343b, roughness: 0.7, metalness: 0.08 }),
      silver: materialOptions({ color: 0x9ba8b0, roughness: 0.3, metalness: 0.7, bumpMap: microSurface, bumpScale: 0.002 }),
      steel: materialOptions({ color: 0x59666f, roughness: 0.34, metalness: 0.76, bumpMap: microSurface, bumpScale: 0.002 }),
      rubber: materialOptions({ color: 0x101417, roughness: 0.97, metalness: 0.01 }),
      copper: materialOptions({ color: 0xb96b36, roughness: 0.34, metalness: 0.8 }),
      pcb: materialOptions({ color: 0x163c35, roughness: 0.64, metalness: 0.08 }),
      pcbLight: materialOptions({ color: 0x266b55, roughness: 0.55, metalness: 0.08 }),
      chip: materialOptions({ color: 0x22292f, roughness: 0.46, metalness: 0.46 }),
      glass: new THREE.MeshPhysicalMaterial({
        color: 0x77bfd5, roughness: 0.04, metalness: 0.16, transparent: true,
        opacity: 0.28, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.2,
        side: THREE.DoubleSide, depthWrite: false
      }),
      sensor: new THREE.MeshStandardMaterial({
        color: 0x071926, roughness: 0.22, metalness: 0.68,
        emissive: 0x0a4d66, emissiveIntensity: 0.28
      }),
      accent: materialOptions({
        color: palette.accent || accentColor,
        roughness: 0.5, metalness: 0.16,
        emissive: accentColor.clone().multiplyScalar(0.18), emissiveIntensity: 0.22
      }),
      cyan: materialOptions({
        color: palette.cyan || altColor,
        roughness: 0.36, metalness: 0.24,
        emissive: altColor.clone().multiplyScalar(0.22), emissiveIntensity: 0.55
      }),
      white: materialOptions({ color: 0xd7e1e4, roughness: 0.52, metalness: 0.08 }),
      floor: new THREE.MeshStandardMaterial({ color: sceneConfig.floor || 0x090e13, roughness: 0.82, metalness: 0.2 })
    };

    return { materials, accentColor, altColor };
  }

  function geometryFor(part) {
    const segments = Math.max(8, Math.min(64, Math.round(num(part.segments, 32))));
    switch (part.type || 'box') {
      case 'cylinder':
        return new THREE.CylinderGeometry(
          num(part.radiusTop ?? part.radius, 0.25),
          num(part.radiusBottom ?? part.radius, 0.25),
          num(part.height, 0.6), segments, 1, false
        );
      case 'cone':
        return new THREE.ConeGeometry(num(part.radius, 0.3), num(part.height, 0.7), segments);
      case 'sphere':
        return new THREE.SphereGeometry(num(part.radius, 0.3), segments, Math.max(8, Math.round(segments * 0.55)));
      case 'torus':
        return new THREE.TorusGeometry(num(part.radius, 0.35), num(part.tube, 0.04), Math.max(6, Math.round(segments * 0.4)), segments);
      case 'ring':
        return new THREE.RingGeometry(num(part.inner, 0.3), num(part.outer, 0.36), segments);
      case 'plane':
        return new THREE.PlaneGeometry(num(part.width, 0.5), num(part.height, 0.5));
      case 'tube': {
        const points = (part.points || []).map(p => new THREE.Vector3(...p));
        if (points.length < 2) return new THREE.BoxGeometry(0.1, 0.1, 0.1);
        const curve = new THREE.CatmullRomCurve3(points);
        const tubularSegments = Math.max(8, Math.min(64, Math.round(num(part.tubularSegments, 32))));
        const radialSegments = Math.max(4, Math.min(24, Math.round(num(part.radialSegments, 8))));
        return new THREE.TubeGeometry(curve, tubularSegments, num(part.radius, 0.02), radialSegments, false);
      }
      default: {
        const size = Array.isArray(part.size) ? part.size : [0.4, 0.4, 0.4];
        return new THREE.BoxGeometry(num(size[0], 0.4), num(size[1], 0.4), num(size[2], 0.4));
      }
    }
  }

  function buildPart(part, materials) {
    const material = Object.hasOwn(materials, part.mat) ? materials[part.mat] : materials.body;
    const mesh = new THREE.Mesh(geometryFor(part), material);
    mesh.position.fromArray(part.pos || [0, 0, 0]);
    if (part.axis === 'z') mesh.rotation.x = Math.PI / 2;
    if (part.axis === 'x') mesh.rotation.z = Math.PI / 2;
    if (part.rot) mesh.rotation.set(part.rot[0], part.rot[1], part.rot[2]);
    if (part.scale) mesh.scale.fromArray(part.scale);
    mesh.castShadow = part.shadow !== false;
    mesh.receiveShadow = part.shadow !== false;
    return mesh;
  }

  function createStageEnvironment({ scene, design = {}, materials, contactShadowTexture }) {
    const sceneConfig = design.scene || {};
    const colors = design.colors || {};

    const hemi = new THREE.HemisphereLight(
      sceneConfig.hemiSky || 0x9dbdca,
      sceneConfig.hemiGround || 0x070b0f,
      num(sceneConfig.hemiIntensity, 0.65)
    );
    scene.add(hemi);
    const ambientIntensity = num(sceneConfig.ambientIntensity, 0);
    if (ambientIntensity > 0) {
      scene.add(new THREE.AmbientLight(sceneConfig.ambient || 0xffffff, ambientIntensity));
    }
    const key = new THREE.DirectionalLight(sceneConfig.key || 0xfff4ea, num(sceneConfig.keyIntensity, 2.5));
    key.position.set(5.6, 9.2, 6.1);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 0.1;
    key.shadow.camera.far = 30;
    key.shadow.camera.left = -7;
    key.shadow.camera.right = 7;
    key.shadow.camera.top = 7;
    key.shadow.camera.bottom = -7;
    key.shadow.bias = -0.0005;
    scene.add(key);
    const rim = new THREE.DirectionalLight(sceneConfig.rim || 0x58d8ff, num(sceneConfig.rimIntensity, 1.1));
    rim.position.set(-6.4, 3.6, -5.5);
    scene.add(rim);
    const fill = new THREE.DirectionalLight(sceneConfig.fill || 0xffb58a, num(sceneConfig.fillIntensity, 0.46));
    fill.position.set(5.1, 1.5, 5.8);
    scene.add(fill);
    const topPoint = new THREE.PointLight(sceneConfig.top || 0x74c7e2, num(sceneConfig.topIntensity, 2.4), 18, 2);
    topPoint.position.set(0, 5.8, 1.7);
    scene.add(topPoint);

    const floorGroup = new THREE.Group();
    scene.add(floorGroup);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(20, 96), materials.floor);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    floorGroup.add(floor);
    // Grid/plain themes hide the colored floor so the CSS backdrop remains visible.
    // A soft procedural contact shadow grounds the model without a hard disc.
    const contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: contactShadowTexture,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        color: 0xffffff,
        opacity: design.mode === 'light' ? 0.2 : 0.46
      })
    );
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.003;
    floorGroup.add(contactShadow);
    const floorRing = new THREE.Mesh(
      new THREE.RingGeometry(2.72, 2.765, 120),
      new THREE.MeshBasicMaterial({ color: colors.accent || 0xff6b2c, transparent: true, opacity: num(sceneConfig.ringOpacity, 0.25), side: THREE.DoubleSide, depthWrite: false })
    );
    floorRing.rotation.x = -Math.PI / 2;
    floorGroup.add(floorRing);
    const floorRingCyan = new THREE.Mesh(
      new THREE.RingGeometry(2.15, 2.18, 120),
      new THREE.MeshBasicMaterial({ color: colors.alt || 0x58d8ff, transparent: true, opacity: num(sceneConfig.ring2Opacity, 0.14), side: THREE.DoubleSide, depthWrite: false })
    );
    floorRingCyan.rotation.x = -Math.PI / 2;
    floorGroup.add(floorRingCyan);
    // A quiet scanning ring, built from a thin torus to avoid extra textures.
    const scanRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.44, 0.006, 6, 140),
      new THREE.MeshBasicMaterial({ color: colors.scan || 0xdfeef2, transparent: true, opacity: num(sceneConfig.scanOpacity, 0.16), depthWrite: false })
    );
    scanRing.rotation.x = Math.PI / 2;
    floorGroup.add(scanRing);

    const showFloor = design.backdrop !== 'plain';
    const showGround = design.backdrop === 'rings' || design.backdrop === 'horizon';
    const showRings = showGround;
    floorGroup.visible = showFloor;
    floor.visible = showGround;
    contactShadow.visible = showFloor && !showGround;
    floorRing.visible = showRings;
    floorRingCyan.visible = showRings;
    scanRing.visible = showRings;

    // Low-cost dust; deterministic distribution, no per-frame allocation.
    const dustCount = 90;
    const dustPositions = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i += 1) {
      const angle = i * 2.399963;
      const radius = 1.2 + ((i * 0.618033) % 1) * 4.8;
      dustPositions[i * 3] = Math.cos(angle) * radius;
      dustPositions[i * 3 + 1] = -0.55 + ((i * 0.381966) % 1) * 2.8;
      dustPositions[i * 3 + 2] = Math.sin(angle) * radius;
    }
    const dustGeometry = new THREE.BufferGeometry();
    dustGeometry.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
    const dust = new THREE.Points(
      dustGeometry,
      new THREE.PointsMaterial({ color: sceneConfig.dust || 0x6d94a2, size: 0.012, transparent: true, opacity: design.backdrop === 'plain' ? 0 : 0.42, depthWrite: false, sizeAttenuation: true })
    );
    dust.visible = design.backdrop !== 'plain';
    scene.add(dust);

    return { key, floorGroup, contactShadow, floorRing, floorRingCyan, scanRing, dust };
  }

  function buildAssembly({ scene, modulesData, materials, accentColor }) {
    const world = new THREE.Group();
    scene.add(world);
    const modules = [];
    const selectable = [];
    const anchors = [];

    modulesData.forEach((data, index) => {
      const group = new THREE.Group();
      group.position.fromArray(data.base || [0, 0, 0]);
      group.userData.moduleId = data.id;
      const parts = Array.isArray(data.parts) && data.parts.length ? data.parts : [{ type: 'box', size: [0.5, 0.3, 0.5], mat: 'body' }];
      parts.forEach(part => group.add(buildPart(part, materials)));

      const anchor = new THREE.Object3D();
      anchor.position.fromArray(data.anchor || [0, 0, 0]);
      group.add(anchor);

      group.traverse(child => {
        if (child.isMesh) {
          child.userData.moduleId = data.id;
          selectable.push(child);
        }
      });
      world.add(group);
      modules.push({
        data,
        group,
        anchor,
        base: new THREE.Vector3().fromArray(data.base || [0, 0, 0]),
        offset: new THREE.Vector3().fromArray(data.offset || [0, 0, 0]),
        state: 0,
        index
      });
      anchors.push(anchor);
    });

    /*
     * Keep the stage under the assembly, even while downward modules are
     * travelling. baseMinY is measured once at assemble time; the animation
     * loop lowers the floor to the current lowest module instead.
     */
    world.updateMatrixWorld(true);
    const measureBox = new THREE.Box3();
    const assembledFloorY = (() => {
      const box = new THREE.Box3().setFromObject(world);
      return box.isEmpty() ? 0 : box.min.y;
    })();
    modules.forEach(module => {
      measureBox.setFromObject(module.group);
      module.baseMinY = measureBox.isEmpty() ? assembledFloorY : measureBox.min.y;
    });

    /* Exploded-path connectors: a single dynamic LineSegments buffer, no adds. */
    const connectorPositions = new Float32Array(modules.length * 6);
    modules.forEach((module, index) => {
      const base = module.base;
      connectorPositions[index * 6] = base.x;
      connectorPositions[index * 6 + 1] = base.y;
      connectorPositions[index * 6 + 2] = base.z;
      connectorPositions[index * 6 + 3] = base.x;
      connectorPositions[index * 6 + 4] = base.y;
      connectorPositions[index * 6 + 5] = base.z;
    });
    const connectorGeometry = new THREE.BufferGeometry();
    connectorGeometry.setAttribute('position', new THREE.BufferAttribute(connectorPositions, 3));
    const connectorMaterial = new THREE.LineBasicMaterial({
      color: accentColor,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false
    });
    const connectorLines = new THREE.LineSegments(connectorGeometry, connectorMaterial);
    connectorLines.frustumCulled = false;
    connectorLines.visible = false;
    world.add(connectorLines);

    return {
      world,
      modules,
      selectable,
      anchors,
      assembledFloorY,
      connectorPositions,
      connectorGeometry,
      connectorMaterial,
      connectorLines
    };
  }

  window.STUDIO_GEOMETRY = {
    makeContactShadowTexture,
    makeMicroSurfaceTexture,
    createMaterials,
    geometryFor,
    buildPart,
    createStageEnvironment,
    buildAssembly
  };
})();
