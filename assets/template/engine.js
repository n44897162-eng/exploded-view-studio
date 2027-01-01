/* Exploded View Studio - spec-driven Three.js scene orchestration & animation engine.
   No external models, textures, fonts, or services. */
(() => {
  'use strict';

  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  const num = (value, fallback) => (Number.isFinite(Number(value)) ? Number(value) : fallback);
  const damp = (current, target, lambda, dt) => current + (target - current) * (1 - Math.exp(-lambda * dt));
  const $ = (sel, root = document) => root.querySelector(sel);
  const spec = window.SCENE_SPEC;
  const GEOMETRY = window.STUDIO_GEOMETRY;
  const UI = window.STUDIO_UI;
  const compactViewport = window.matchMedia('(max-width: 980px), (pointer: coarse)');
  const isCompactView = () => compactViewport.matches;

  if (!spec || !Array.isArray(spec.modules) || !spec.modules.length) {
    document.body.innerHTML = '<main style="padding:48px;color:#dce7eb;font:14px monospace;background:#05070a">SCENE_SPEC is missing. Run scaffold.mjs to generate scene-spec.js.</main>';
    throw new Error('SCENE_SPEC missing');
  }
  if (!GEOMETRY || !UI) {
    document.body.innerHTML = '<main style="padding:48px;color:#dce7eb;font:14px monospace;background:#05070a">STUDIO_GEOMETRY or STUDIO_UI is missing. Ensure geometry.js and ui.js load before engine.js.</main>';
    throw new Error('STUDIO template modules missing');
  }

  const product = spec.product || {};
  const meta = spec.meta || {};
  const DESIGN = window.STUDIO_DESIGN
    ? window.STUDIO_DESIGN.apply(spec)
    : { preset: 'aerolab', copy: {}, colors: {}, scene: {} };

  /* ---------------------------------------------------- product identity */
  const ARCHETYPE_DEFAULTS = {
    camera: {
      label: 'OPTICAL STAGE',
      construction: 'optical',
      stage: 'aperture',
      views: [
        { label: 'MACRO', theta: 0.68, phi: 1.12, zoom: 0.76 },
        { label: 'TOP', theta: 0.02, phi: 0.2, zoom: 0.96 },
        { label: 'FRONT', theta: 0, phi: 1.34, zoom: 0.88 }
      ],
      motion: { stagger: 0.055, order: 'optical', connectors: true },
      actions: { explode: '全部拆解', assemble: '收合装配' }
    },
    quadrotor: {
      label: 'FLIGHT DECK',
      construction: 'radial',
      stage: 'rotor',
      views: [
        { label: 'FLIGHT', theta: 0.82, phi: 0.92, zoom: 1.18 },
        { label: 'TOP', theta: 0.02, phi: 0.18, zoom: 1.08 },
        { label: 'NOSE', theta: 0, phi: 1.34, zoom: 1.02 }
      ],
      motion: { stagger: 0.05, order: 'radial', connectors: true },
      actions: { explode: '全部拆解', assemble: '收合装配' }
    },
    audio: {
      label: 'LISTENING ROOM',
      construction: 'layered',
      stage: 'waveform',
      views: [
        { label: 'LISTEN', theta: 0.55, phi: 1.08, zoom: 0.94 },
        { label: 'TOP', theta: 0.02, phi: 0.2, zoom: 0.94 },
        { label: 'FRONT', theta: 0, phi: 1.3, zoom: 0.9 }
      ],
      motion: { stagger: 0.065, order: 'layered', connectors: true },
      actions: { explode: '展开结构', assemble: '收拢箱体' }
    },
    watch: {
      label: 'MICRO MECHANISM',
      construction: 'circular',
      stage: 'turntable',
      views: [
        { label: 'MACRO', theta: 0.36, phi: 1.15, zoom: 0.72 },
        { label: 'DIAL', theta: 0.02, phi: 0.08, zoom: 0.82 },
        { label: 'PROFILE', theta: 0, phi: 1.36, zoom: 0.8 }
      ],
      motion: { stagger: 0.06, order: 'circular', connectors: true },
      actions: { explode: '展开机芯', assemble: '合盖' }
    },
    robot: {
      label: 'WORK CELL',
      construction: 'kinematic',
      stage: 'cell',
      views: [
        { label: 'CELL', theta: 0.86, phi: 1.06, zoom: 1.08 },
        { label: 'TOP', theta: 0.02, phi: 0.2, zoom: 1.0 },
        { label: 'TOOL', theta: 0.42, phi: 1.24, zoom: 0.72 }
      ],
      motion: { stagger: 0.045, order: 'kinematic', connectors: true },
      actions: { explode: '展开机构', assemble: '复位' }
    },
    medical: {
      label: 'SCAN BAY',
      construction: 'scan',
      stage: 'scan',
      views: [
        { label: 'SCAN', theta: 0.02, phi: 1.34, zoom: 0.94 },
        { label: 'TOP', theta: 0.02, phi: 0.16, zoom: 0.96 },
        { label: 'SIDE', theta: 1.18, phi: 1.18, zoom: 1.0 }
      ],
      motion: { stagger: 0.05, order: 'scan', connectors: true },
      actions: { explode: '分层检查', assemble: '合并扫描' }
    },
    generic: {
      label: 'ASSEMBLY STAGE',
      construction: 'linear',
      stage: 'grid',
      views: [
        { label: 'ISO', theta: 0.72, phi: 1.12, zoom: 1.0 },
        { label: 'TOP', theta: 0.02, phi: 0.2, zoom: 0.96 },
        { label: 'FRONT', theta: 0, phi: 1.34, zoom: 0.92 }
      ],
      motion: { stagger: 0.045, order: 'linear', connectors: true },
      actions: { explode: '全部拆解', assemble: '收合装配' }
    }
  };

  const PRESET_ARCHETYPE = {
    atelier: 'camera', signal: 'quadrotor', studio: 'audio', nocturne: 'watch',
    pulse: 'medical', foundry: 'robot', terrain: 'generic', aerolab: 'generic'
  };

  function detectArchetype() {
    const asked = spec.identity && spec.identity.archetype;
    if (asked && Object.hasOwn(ARCHETYPE_DEFAULTS, asked)) return asked;
    const text = [product.name, product.cn, product.tagline, meta.category, meta.kicker].filter(Boolean).join(' ');
    const rules = [
      ['camera', /(camera|lens|optic|photo|cinema|optical|相机|镜头|光学|影像|摄影)/i],
      ['audio', /(audio|speaker|woofer|tweeter|headphone|studio monitor|monitor speaker|音响|音箱|耳机|家具|灯具|家居)/i],
      ['medical', /(medical|clinical|health|wearable|patient monitor|vital signs|医疗|健康|临床|监测|可穿戴)/i],
      ['watch', /(watch|luxury|jewel|perfume|手表|奢华|珠宝|香水)/i],
      ['quadrotor', /(drone|quadrotor|sport|bike|game|field|无人机|运动|竞速)/i],
      ['robot', /(robot|tool|industrial|machine|hardware|机器人|工具|工业|机械)/i]
    ];
    for (const [archetype, pattern] of rules) if (pattern.test(text)) return archetype;
    return (Object.hasOwn(PRESET_ARCHETYPE, DESIGN.preset) ? PRESET_ARCHETYPE[DESIGN.preset] : null) || 'generic';
  }

  function resolveIdentity() {
    const archetype = detectArchetype();
    const defaults = ARCHETYPE_DEFAULTS[archetype] || ARCHETYPE_DEFAULTS.generic;
    const asked = spec.identity && typeof spec.identity === 'object' ? spec.identity : {};
    const views = defaults.views.map((view, index) => {
      const override = Array.isArray(asked.views) ? asked.views[index] || {} : {};
      return {
        label: String(override.label || view.label).toUpperCase(),
        theta: num(override.theta, view.theta),
        phi: num(override.phi, view.phi),
        zoom: num(override.zoom, view.zoom),
        target: Array.isArray(override.target) ? override.target.slice(0, 3) : null
      };
    });
    return {
      archetype,
      label: String(asked.label || defaults.label).toUpperCase(),
      construction: String(asked.construction || defaults.construction),
      stage: String(asked.stage || defaults.stage),
      views,
      motion: { ...defaults.motion, ...(asked.motion || {}) },
      actions: { ...defaults.actions, ...(asked.actions || {}) }
    };
  }

  const IDENTITY = resolveIdentity();
  document.body.dataset.stage = IDENTITY.stage;
  document.body.dataset.construction = IDENTITY.construction;
  document.body.dataset.identity = IDENTITY.archetype;

  const modulesData = spec.modules.slice();
  const totalMass = Number(product.totalMass) || modulesData.reduce((sum, m) => sum + (Number(m.mass) || 0), 0);
  const canvas = $('#studioCanvas');
  const stage = $('#stage');
  const pinsRoot = $('#pins');
  const moduleList = $('#moduleList');
  const inspector = $('#inspector');

  /* -------------------------------------------------------------- renderer */
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance'
    });
  } catch (error) {
    UI.showStageMessage('RENDERER INITIALIZATION FAILED', 'WEBGL REQUIRED', 'WEBGL IS UNAVAILABLE — ENABLE HARDWARE ACCELERATION OR TRY ANOTHER BROWSER');
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.5));
  function syncPixelRatio() {
    const cap = isCompactView() ? 2.5 : 1.75;
    const ratio = Math.min(window.devicePixelRatio || 1, cap);
    if (Math.abs(renderer.getPixelRatio() - ratio) > 0.01) renderer.setPixelRatio(ratio);
  }
  syncPixelRatio();
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = num(DESIGN.scene.exposure, 1.06);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(DESIGN.scene.background || 0x070a0d);
  scene.fog = new THREE.Fog(DESIGN.scene.fog || 0x070a0d, 17, 37);
  const camera = new THREE.PerspectiveCamera(clamp(num(spec.camera?.fov, 34), 1, 119), 1, 0.05, 120);

  /* ------------------------------------------------------ geometry & stage */
  const contactShadowTexture = GEOMETRY.makeContactShadowTexture();
  const microSurface = GEOMETRY.makeMicroSurfaceTexture(renderer.capabilities.getMaxAnisotropy());
  const { materials, accentColor } = GEOMETRY.createMaterials({
    palette: spec.palette || {},
    design: DESIGN,
    microSurface
  });
  const { key, floorGroup, contactShadow, floorRing, floorRingCyan, scanRing, dust } = GEOMETRY.createStageEnvironment({
    scene,
    design: DESIGN,
    materials,
    contactShadowTexture
  });
  const {
    world,
    modules,
    selectable,
    assembledFloorY,
    connectorPositions,
    connectorGeometry,
    connectorMaterial,
    connectorLines
  } = GEOMETRY.buildAssembly({
    scene,
    modulesData,
    materials,
    accentColor
  });

  const reusableBox = new THREE.Box3();
  const reusableSphere = new THREE.Sphere();
  const tmpVector = new THREE.Vector3();

  /*
   * Construction grammar: each product gets a different order in which its
   * modules leave the assembly. The delay is normalised so the whole sequence
   * lands at 100% explode instead of drifting forever.
   */
  function applyChoreography() {
    const order = IDENTITY.motion.order || 'linear';
    const ranked = modules.slice();
    if (order === 'optical') {
      ranked.sort((a, b) => b.offset.z - a.offset.z || a.index - b.index);
    } else if (order === 'radial') {
      ranked.sort((a, b) => {
        const angleA = Math.atan2(a.base.z, a.base.x);
        const angleB = Math.atan2(b.base.z, b.base.x);
        return angleA - angleB || a.index - b.index;
      });
    } else if (order === 'layered') {
      ranked.sort((a, b) => b.base.y - a.base.y || a.index - b.index);
    } else if (order === 'circular') {
      ranked.sort((a, b) => Math.atan2(a.base.z, a.base.x) - Math.atan2(b.base.z, b.base.x) || a.index - b.index);
    } else if (order === 'scan' || order === 'kinematic') {
      ranked.sort((a, b) => a.base.y - b.base.y || a.index - b.index);
    }
    const stagger = clamp(num(IDENTITY.motion.stagger, 0), 0, 0.2);
    const span = Math.min(0.58, stagger * Math.max(0, ranked.length - 1));
    ranked.forEach((module, rank) => {
      module.orderRank = rank;
      module.delay = ranked.length > 1 ? (rank / (ranked.length - 1)) * span : 0;
    });
  }
  applyChoreography();

  /* ----------------------------------------------------------- camera rig */
  const fitPadding = num(spec.camera?.fitPadding, 1.08);
  const fit = { radius: 7, explodedRadius: 10, ratio: 1.35, center: new THREE.Vector3() };

  function measureFit() {
    const assembledBox = new THREE.Box3();
    const explodedBox = new THREE.Box3();
    modules.forEach(module => {
      const saved = module.group.position.clone();
      module.group.position.copy(module.base);
      module.group.updateMatrixWorld(true);
      reusableBox.setFromObject(module.group);
      module.group.position.copy(saved);
      module.group.updateMatrixWorld(true);
      if (reusableBox.isEmpty()) return;
      assembledBox.union(reusableBox);
      reusableBox.min.add(module.offset);
      reusableBox.max.add(module.offset);
      explodedBox.union(reusableBox);
    });
    if (assembledBox.isEmpty()) return;
    const assembledSphere = assembledBox.getBoundingSphere(new THREE.Sphere());
    const explodedSphere = explodedBox.getBoundingSphere(new THREE.Sphere());

    camera.updateProjectionMatrix();
    const vFov = THREE.MathUtils.degToRad(camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * Math.max(camera.aspect, 0.45));
    const minFov = Math.min(vFov, hFov);
    fit.radius = clamp((assembledSphere.radius / Math.sin(minFov / 2)) * fitPadding, 2.2, 36);
    fit.explodedRadius = clamp((explodedSphere.radius / Math.sin(minFov / 2)) * fitPadding, fit.radius, 42);
    fit.ratio = fit.explodedRadius / Math.max(fit.radius, 0.001);
    fit.center.copy(assembledSphere.center);
    fit.center.y += assembledSphere.radius * 0.055;
    contactShadow.scale.setScalar(Math.max(1.2, assembledSphere.radius * 1.45));
    key.shadow.camera.top = Math.max(5, assembledSphere.radius * 2.6);
    key.shadow.camera.bottom = -key.shadow.camera.top;
    key.shadow.camera.left = -key.shadow.camera.top;
    key.shadow.camera.right = key.shadow.camera.top;
    key.shadow.camera.updateProjectionMatrix();
    return fit;
  }

  const cameraConfig = spec.camera && typeof spec.camera === 'object' ? spec.camera : {};
  const cameraTarget = Array.isArray(cameraConfig.target) && cameraConfig.target.length === 3
    ? cameraConfig.target.map(value => num(value, 0))
    : [0, 0, 0];
  const rig = {
    theta: num(cameraConfig.theta, 0.75),
    phi: clamp(num(cameraConfig.phi, 1.12), 0.2, 1.47),
    radius: 7,
    target: new THREE.Vector3(...cameraTarget),
    goalTheta: num(cameraConfig.theta, 0.75),
    goalPhi: clamp(num(cameraConfig.phi, 1.12), 0.2, 1.47),
    goalRadius: 7,
    goalTarget: new THREE.Vector3(...cameraTarget),
    minRadius: num(cameraConfig.minRadius, 2.2),
    maxRadius: num(cameraConfig.maxRadius, 34),
    minVisibleRadius: 1.2,
    maxVisibleRadius: 20,
    explodeRatio: 1.35,
    update(dt) {
      this.theta = damp(this.theta, this.goalTheta, 8.5, dt);
      this.phi = damp(this.phi, this.goalPhi, 8.5, dt);
      this.radius = damp(this.radius, this.goalRadius, 7.5, dt);
      this.radius = clamp(this.radius, this.minVisibleRadius, this.maxVisibleRadius);
      this.goalRadius = clamp(this.goalRadius, this.minRadius, this.maxRadius);
      this.target.x = damp(this.target.x, this.goalTarget.x, 8.5, dt);
      this.target.y = damp(this.target.y, this.goalTarget.y, 8.5, dt);
      this.target.z = damp(this.target.z, this.goalTarget.z, 8.5, dt);
      const requested = this.radius * (1 + explodeCurrent * (this.explodeRatio - 1));
      const radius = clamp(requested, this.minVisibleRadius, this.maxVisibleRadius);
      const sinPhi = Math.sin(this.phi);
      camera.position.set(
        this.target.x + radius * sinPhi * Math.sin(this.theta),
        this.target.y + radius * Math.cos(this.phi),
        this.target.z + radius * sinPhi * Math.cos(this.theta)
      );
      camera.lookAt(this.target);
    }
  };

  function updateRigClamps() {
    rig.explodeRatio = fit.ratio;
    rig.minVisibleRadius = Math.max(1.1, fit.radius * 0.30);
    rig.maxVisibleRadius = Math.max(fit.radius * 1.05, Math.min(20, fit.explodedRadius * 1.12));
    rig.minRadius = Math.max(1.2, fit.radius * 0.38);
    // Base radius is clamped to the same visible limit; update() also clamps
    // radius*explodeRatio so an exploded view can never zoom into black.
    rig.maxRadius = rig.maxVisibleRadius;
  }

  function applyFit(force) {
    measureFit();
    updateRigClamps();
    if (force || !userAdjusted) {
      rig.radius = fit.radius;
      rig.goalRadius = fit.radius;
      rig.target.copy(fit.center);
      rig.goalTarget.copy(fit.center);
    }
    if (scene.fog) {
      scene.fog.near = Math.max(12, fit.radius * 1.35);
      scene.fog.far = Math.max(scene.fog.near + 18, fit.explodedRadius * 2.2);
    }
  }

  const views = {};
  const baseViews = {
    iso: { theta: rig.theta, phi: rig.phi, zoom: 0.98, label: 'ISO' },
    top: { theta: 0.02, phi: 0.2, zoom: 0.96, label: 'TOP' },
    front: { theta: 0, phi: 1.34, zoom: 0.92, label: 'FRONT' }
  };
  IDENTITY.views.forEach((view, index) => {
    const viewKey = ['iso', 'top', 'front'][index];
    if (!viewKey) return;
    views[viewKey] = {
      ...baseViews[viewKey],
      ...view,
      label: String(view.label || baseViews[viewKey].label).toUpperCase()
    };
  });

  let userAdjusted = false;
  let selectedId = modules[0]?.data.id || '01';
  let hoveredId = null;
  let explodeTarget = 0;
  let explodeCurrent = 0;
  let autoOrbit = false;
  let rafId = 0;
  let lastFrame = performance.now();
  let lastHoverCheck = 0;
  let initialized = false;
  let stageWidth = 1;
  let stageHeight = 1;

  /* ------------------------------------------------------------------- UI */
  const ui = UI.createUI({
    spec,
    design: DESIGN,
    identity: IDENTITY,
    modules,
    totalMass,
    elements: { stage, pinsRoot, moduleList, inspector },
    callbacks: {
      isCompactView,
      getSelectedId: () => selectedId,
      getExplodeTarget: () => explodeTarget,
      onSelect: id => selectModule(id),
      onFocus: id => focusModule(id),
      onHoverEnter: id => { hoveredId = id; ui.syncHover(hoveredId); },
      onHoverLeave: id => { if (hoveredId === id) { hoveredId = null; ui.syncHover(hoveredId); } },
      onExplodeChange: value => setExplodeTarget(value),
      onToggleAuto: () => { autoOrbit = !autoOrbit; ui.syncAuto(autoOrbit); },
      onReset: () => resetAll(),
      onViewChange: name => setView(name)
    }
  });
  ui.applyCopy();
  ui.applyViewLabels(views);

  function selectModule(id, options = {}) {
    if (!id || !modules.some(module => module.data.id === id)) return;
    selectedId = id;
    ui.syncSelection(selectedId);
    ui.syncHover(hoveredId);
    ui.renderInspector(selectedId);
    if (options.focus) focusModule(id);
  }

  function focusModule(id) {
    const module = modules.find(item => item.data.id === id);
    if (!module) return;
    world.updateMatrixWorld(true);
    reusableBox.setFromObject(module.group);
    if (reusableBox.isEmpty()) return;
    reusableBox.getCenter(tmpVector);
    const sphere = reusableBox.getBoundingSphere(reusableSphere);
    const vFov = THREE.MathUtils.degToRad(camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * Math.max(camera.aspect, 0.45));
    const radius = clamp((sphere.radius / Math.sin(Math.min(vFov, hFov) / 2)) * 1.16, 1.9, 18);
    rig.goalTarget.copy(tmpVector);
    rig.goalRadius = radius;
    rig.goalTheta = rig.theta + 0.12;
    rig.goalPhi = clamp(rig.phi - 0.03, 0.35, 1.4);
    userAdjusted = true;
  }

  function setExplodeTarget(value) {
    explodeTarget = clamp(num(value, 0), 0, 1);
    ui.syncExplode(explodeTarget);
    if (explodeTarget > 0) {
      autoOrbit = false;
      ui.syncAuto(autoOrbit);
    }
  }

  function resetAll() {
    selectedId = modules[0]?.data.id || '01';
    setExplodeTarget(0);
    explodeCurrent = 0;
    modules.forEach(module => {
      module.state = 0;
      module.group.position.copy(module.base);
    });
    autoOrbit = false;
    userAdjusted = false;
    applyFit(true);
    rig.goalTheta = num(cameraConfig.theta, 0.75);
    rig.goalPhi = clamp(num(cameraConfig.phi, 1.12), 0.2, 1.47);
    rig.goalRadius = fit.radius;
    rig.goalTarget.copy(fit.center);
    setView('iso', true, false);
    userAdjusted = false;
    ui.syncSelection(selectedId);
    ui.renderInspector(selectedId);
    ui.syncAuto(autoOrbit);
  }

  function setView(name, markActive = true, markUserAdjusted = markActive) {
    if (name === 'reset') {
      resetAll();
      return;
    }
    const view = views[name];
    if (!view) return;
    rig.goalTheta = view.theta;
    rig.goalPhi = view.phi;
    const zoom = clamp(num(view.zoom, 0.98), 0.42, 1.6);
    rig.goalRadius = clamp(fit.radius * zoom, rig.minRadius, rig.maxRadius);
    if (Array.isArray(view.target) && view.target.length === 3) {
      rig.goalTarget.fromArray(view.target.map(value => num(value, 0)));
    } else {
      rig.goalTarget.copy(fit.center);
    }
    if (markUserAdjusted) userAdjusted = true;
    if (markActive) ui.syncActiveView(name);
  }

  /* ------------------------------------------------------------ interaction */
  const pointer = {
    active: false, id: null, startX: 0, startY: 0, lastX: 0, lastY: 0,
    moved: 0, downAt: 0, dragging: false
  };
  const touchState = { pinching: false, startDistance: 0, startRadius: 0 };
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();

  function pickAt(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObjects(selectable, false);
    for (const hit of hits) {
      if (hit.object.visible) return hit.object.userData.moduleId || null;
    }
    return null;
  }

  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 || touchState.pinching) return;
    if (event.pointerType === 'touch' && !event.isPrimary) return;
    pointer.active = true;
    pointer.id = event.pointerId;
    pointer.startX = pointer.lastX = event.clientX;
    pointer.startY = pointer.lastY = event.clientY;
    pointer.moved = 0;
    pointer.downAt = performance.now();
    pointer.dragging = true;
    canvas.setPointerCapture(event.pointerId);
    canvas.classList.add('is-dragging');
  });

  canvas.addEventListener('pointermove', event => {
    if (touchState.pinching) return;
    if (pointer.active && event.pointerId === pointer.id) {
      const dx = event.clientX - pointer.lastX;
      const dy = event.clientY - pointer.lastY;
      pointer.lastX = event.clientX;
      pointer.lastY = event.clientY;
      pointer.moved += Math.abs(dx) + Math.abs(dy);
      if (pointer.moved > 4) {
        rig.goalTheta -= dx * 0.0062;
        rig.goalPhi = clamp(rig.goalPhi - dy * 0.0052, 0.2, 1.46);
        userAdjusted = true;
        autoOrbit = false;
        ui.syncAuto(autoOrbit);
      }
      return;
    }
    if (event.pointerType === 'touch') return;
    const now = performance.now();
    if (now - lastHoverCheck < 65) return;
    lastHoverCheck = now;
    const id = pickAt(event.clientX, event.clientY);
    if (id !== hoveredId) {
      hoveredId = id;
      ui.syncHover(hoveredId);
    }
    canvas.style.cursor = id ? 'pointer' : '';
  });

  function endPointer(event, canceled = false) {
    if (!pointer.active || event.pointerId !== pointer.id) return;
    const elapsed = performance.now() - pointer.downAt;
    pointer.active = false;
    pointer.dragging = false;
    canvas.classList.remove('is-dragging');
    try { canvas.releasePointerCapture(event.pointerId); } catch (_) { /* no-op */ }
    if (!canceled && pointer.moved < 5 && elapsed < 600) {
      const id = pickAt(event.clientX, event.clientY);
      if (id) selectModule(id);
    }
  }

  canvas.addEventListener('pointerup', event => endPointer(event, false));
  canvas.addEventListener('pointercancel', event => endPointer(event, true));
  canvas.addEventListener('contextmenu', event => event.preventDefault());
  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 100 : 1;
    const delta = event.deltaY * unit;
    const next = clamp(rig.goalRadius * Math.exp(delta * 0.0011), rig.minRadius, rig.maxRadius);
    rig.goalRadius = next;
    userAdjusted = true;
    autoOrbit = false;
    ui.syncAuto(autoOrbit);
  }, { passive: false });

  const touchDistance = touches => Math.hypot(
    touches[0].clientX - touches[1].clientX,
    touches[0].clientY - touches[1].clientY
  );
  canvas.addEventListener('touchstart', event => {
    if (event.touches.length !== 2) return;
    event.preventDefault();
    touchState.pinching = true;
    touchState.startDistance = Math.max(1, touchDistance(event.touches));
    touchState.startRadius = rig.goalRadius;
    pointer.active = false;
    pointer.dragging = false;
    canvas.classList.remove('is-dragging');
  }, { passive: false });
  canvas.addEventListener('touchmove', event => {
    if (!touchState.pinching || event.touches.length < 2) return;
    event.preventDefault();
    const distance = Math.max(1, touchDistance(event.touches));
    const ratio = touchState.startDistance / distance;
    rig.goalRadius = clamp(touchState.startRadius * ratio, rig.minRadius, rig.maxRadius);
    userAdjusted = true;
    autoOrbit = false;
    ui.syncAuto(autoOrbit);
  }, { passive: false });
  canvas.addEventListener('touchend', event => {
    if (event.touches.length < 2) touchState.pinching = false;
  }, { passive: true });
  canvas.addEventListener('touchcancel', () => {
    touchState.pinching = false;
    pointer.active = false;
    pointer.dragging = false;
    canvas.classList.remove('is-dragging');
  }, { passive: true });

  /* ------------------------------------------------------------- render loop */
  function resize() {
    const width = Math.max(1, stage.clientWidth);
    const height = Math.max(1, stage.clientHeight);
    stageWidth = width;
    stageHeight = height;
    syncPixelRatio();
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    measureFit();
    updateRigClamps();
    if (!userAdjusted) {
      rig.radius = fit.radius;
      rig.goalRadius = fit.radius;
      rig.target.copy(fit.center);
      rig.goalTarget.copy(fit.center);
    } else {
      rig.radius = clamp(rig.radius, rig.minVisibleRadius, rig.maxVisibleRadius);
      rig.goalRadius = clamp(rig.goalRadius, rig.minRadius, rig.maxRadius);
    }
    initialized = true;
  }

  let resizeFrame = 0;
  function scheduleResize() {
    if (resizeFrame) return;
    resizeFrame = requestAnimationFrame(() => {
      resizeFrame = 0;
      resize();
    });
  }

  function animate(now) {
    rafId = requestAnimationFrame(animate);
    const dt = Math.min(Math.max((now - lastFrame) / 1000, 0.0001), 0.05);
    lastFrame = now;
    if (!initialized) return;

    if (autoOrbit) {
      rig.goalTheta += num(cameraConfig.autoSpeed, 0.06) * dt;
    }
    explodeCurrent = damp(explodeCurrent, explodeTarget, 3.4, dt);
    let floorY = assembledFloorY;
    let connectorsChanged = false;
    modules.forEach(module => {
      const delay = clamp(num(module.delay, 0), 0, 0.75);
      const target = explodeCurrent < 0.001
        ? 0
        : clamp((explodeCurrent - delay) / Math.max(0.001, 1 - delay), 0, 1);
      module.state = damp(module.state, target, 4.4 + (module.index % 3) * 0.35, dt);
      module.group.position.copy(module.base).addScaledVector(module.offset, module.state);
      floorY = Math.min(floorY, module.baseMinY + module.offset.y * module.state);
      const ix = module.index * 6;
      const px = module.group.position.x;
      const py = module.group.position.y;
      const pz = module.group.position.z;
      if (connectorPositions[ix + 3] !== px || connectorPositions[ix + 4] !== py || connectorPositions[ix + 5] !== pz) {
        connectorPositions[ix + 3] = px;
        connectorPositions[ix + 4] = py;
        connectorPositions[ix + 5] = pz;
        connectorsChanged = true;
      }
    });
    if (connectorsChanged) connectorGeometry.attributes.position.needsUpdate = true;
    const connectorOpacity = IDENTITY.motion.connectors === false ? 0 : Math.min(0.34, explodeCurrent * 0.4);
    connectorMaterial.opacity = connectorOpacity;
    connectorLines.visible = connectorOpacity > 0.008;
    floorGroup.position.y = floorY - 0.12;
    rig.update(dt);
    ui.updatePins({ camera, stageWidth, stageHeight, selectedId, hoveredId });
    ui.updateFps(dt);
    const ringBase = num(DESIGN.scene.ringOpacity, 0.25);
    const ring2Base = num(DESIGN.scene.ring2Opacity, 0.14);
    floorRing.material.opacity = ringBase + Math.sin(now * 0.0013) * 0.035;
    floorRingCyan.material.opacity = ring2Base + Math.sin(now * 0.0011 + 2) * 0.025;
    scanRing.rotation.z = now * 0.00008;
    dust.rotation.y = now * 0.00002;
    renderer.render(scene, camera);
  }

  function countParts() {
    let count = 0;
    modules.forEach(module => { count += module.data.parts?.length || 0; });
    return count;
  }

  /* ---------------------------------------------------------------- startup */
  ui.buildList();
  ui.buildPins();
  ui.bindControls();
  ui.startClock();
  selectModule(selectedId, { focus: false });
  resize();
  applyFit(true);
  rig.theta = num(cameraConfig.theta, 0.75);
  rig.phi = clamp(num(cameraConfig.phi, 1.12), 0.2, 1.47);
  rig.goalTheta = rig.theta;
  rig.goalPhi = rig.phi;
  rig.radius = fit.radius;
  rig.goalRadius = fit.radius;
  rig.target.copy(fit.center);
  rig.goalTarget.copy(fit.center);
  rig.explodeRatio = fit.ratio;
  setExplodeTarget(0);
  setView('iso', false, false);

  if (typeof ResizeObserver !== 'undefined') {
    const resizeObserver = new ResizeObserver(scheduleResize);
    resizeObserver.observe(stage);
  }
  window.addEventListener('resize', scheduleResize);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', scheduleResize);
  if (compactViewport.addEventListener) {
    compactViewport.addEventListener('change', () => { syncPixelRatio(); scheduleResize(); });
  }

  ui.startBootSequence();

  window.__STUDIO__ = {
    spec, identity: IDENTITY, modules, selectModule, setExplodeTarget, resetAll, setView,
    rig, fit, camera, scene, renderer, applyFit, countParts, floorGroup, connectorLines
  };

  lastFrame = performance.now();
  rafId = requestAnimationFrame(animate);

  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    UI.showStageMessage('GRAPHICS CONTEXT LOST', 'RESTORING RENDERER', 'WEBGL CONTEXT LOST — WAITING FOR RESTORE');
  }, false);
  canvas.addEventListener('webglcontextrestored', () => {
    const overlay = document.getElementById('boot');
    if (overlay) {
      overlay.classList.add('is-hidden');
      setTimeout(() => overlay.remove(), 520);
    }
    if (!rafId) {
      lastFrame = performance.now();
      rafId = requestAnimationFrame(animate);
    }
  }, false);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    } else if (!rafId) {
      lastFrame = performance.now();
      rafId = requestAnimationFrame(animate);
    }
  });
})();
