/* Exploded View Studio - HUD, module rail, inspector, 3D pins and control bindings.
   No external assets or network requests. */
(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const setText = (sel, value, root = document) => {
    const el = $(sel, root);
    if (el && value != null) el.textContent = value;
  };

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function showStageMessage(kickerText, titleText, logText) {
    let overlay = document.getElementById('boot');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'boot';
      overlay.className = 'boot';
      overlay.innerHTML = '<div class="boot-inner"><span class="boot-kicker" id="bootKicker"></span><strong id="bootName"></strong><div class="boot-bar"><i id="bootBar"></i></div><div class="boot-log"><span id="bootLog"></span><span>SYS / 00</span></div></div>';
      const host = document.getElementById('stage') || document.body;
      host.appendChild(overlay);
    }
    overlay.classList.remove('is-hidden');
    const kicker = overlay.querySelector('#bootKicker');
    const name = overlay.querySelector('#bootName');
    const log = overlay.querySelector('#bootLog');
    if (kicker) kicker.textContent = kickerText;
    if (name) name.textContent = titleText;
    if (log) log.textContent = logText;
    return overlay;
  }

  function createUI({ spec, design: DESIGN, identity: IDENTITY, modules, totalMass, elements, callbacks }) {
    const product = spec.product || {};
    const meta = spec.meta || {};
    const { pinsRoot, moduleList, inspector } = elements;
    const pinByModule = new Map();
    const rowById = new Map();
    const projectVector = typeof THREE !== 'undefined' ? new THREE.Vector3() : { x: 0, y: 0, z: 0 };

    function applyCopy() {
      setText('#stageMethod', `${IDENTITY.label} / ${IDENTITY.stage.toUpperCase()}`);
      setText('#brandName', meta.brand || 'AEROLAB');
      setText('#brandMicro', DESIGN.copy.micro || 'PROCEDURAL ASSEMBLY ENGINE');
      setText('#projectName', `${product.name || 'PRODUCT'} / ${product.model || '001'}`);
      setText('#projectCategory', meta.category || DESIGN.copy.category || 'EXPLODED TECHNICAL VIEW');
      setText('#projectRev', meta.revision || 'REV. 01');
      setText('#projectKicker', DESIGN.copy.kicker || meta.kicker || 'PROCEDURAL ASSEMBLY SYSTEM');
      setText('#explodeMicro', DESIGN.copy.explode || 'EXPLODE ASSEMBLY');
      setText('#treeEyebrow', DESIGN.copy.tree || 'ASSEMBLY TREE');
      setText('#treeTitle', DESIGN.copy.index || '模块索引');
      setText('#massLabel', DESIGN.copy.mass || 'SYSTEM WEIGHT');
      setText('#autoLabel', DESIGN.copy.auto || 'AUTO ORBIT');
      setText('#resetLabel', DESIGN.copy.reset || 'RESET VIEW');
      setText('#stageHintText', DESIGN.copy.hint || '拖拽旋转 · 双指缩放 · 点按模块查看参数');
      const themeMeta = document.getElementById('themeColor');
      if (themeMeta) themeMeta.setAttribute('content', DESIGN.colors.bg || '#05070a');
      setText('#bootKicker', `${meta.brand || 'AEROLAB'} / ${DESIGN.label || 'ASSEMBLY ENGINE'}`.toUpperCase());
      setText('#productName', product.name || 'PRODUCT');
      setText('#productCn', product.cn || '产品');
      setText('#productTagline', product.tagline || 'EXPLODED TECHNICAL VIEW');
      setText('#moduleCount', String(modules.length).padStart(2, '0'));
      setText('#moduleCountSmall', String(modules.length).padStart(2, '0'));
      setText('#inspectorFootCount', `${modules.length} MODULES / LOCAL`);
      setText('#massTotal', totalMass.toLocaleString('en-US'));
      setText('#massCode', product.massCode || 'SYS-001');
      setText('#massCaption', product.massCaption || 'TOTAL ASSEMBLY');
      setText('#bootName', `${product.name || 'PRODUCT'} / ${product.cn || '产品'}`);
      setText('#stageThemeName', (DESIGN.label || 'Aerolab').toUpperCase());
      const motif = DESIGN.motif || 'orbit';
      const motifUse = $('#stageMotifUse');
      if (motifUse) motifUse.setAttribute('href', `#i-${motif}`);
      document.title = `${product.name || 'Product'} · Exploded View Studio`;
    }

    function applyViewLabels(views) {
      for (const [key, view] of Object.entries(views)) {
        const label = $(`.view-btn[data-view="${key}"] .view-label`);
        if (label) label.textContent = view.label;
      }
    }

    function moduleShare(module) {
      return Math.max(0.1, (Number(module.data.mass) || 0) / totalMass * 100);
    }

    function buildList() {
      moduleList.innerHTML = '';
      rowById.clear();
      modules.forEach(module => {
        const data = module.data;
        const row = document.createElement('button');
        row.className = 'module-row';
        row.type = 'button';
        row.dataset.id = data.id;
        row.setAttribute('role', 'option');
        row.innerHTML = `
          <span class="module-num">${escapeHtml(data.id)}</span>
          <span class="module-copy"><strong>${escapeHtml(data.title)}</strong><small>${escapeHtml(data.en || data.code || '')}</small></span>
          <span class="module-mass"><b>${Number(data.mass || 0).toLocaleString('en-US')}</b> g</span>
          <span class="module-arrow"><svg class="icon"><use href="#i-chevron-right"></use></svg></span>`;
        row.addEventListener('click', () => callbacks.onSelect(data.id));
        row.addEventListener('pointerenter', () => callbacks.onHoverEnter(data.id));
        row.addEventListener('pointerleave', () => callbacks.onHoverLeave(data.id));
        moduleList.appendChild(row);
        rowById.set(data.id, row);
      });
      if (DESIGN.layout === 'atlas') {
        if (modules.length <= 8) {
          moduleList.style.gridTemplateColumns = `repeat(${Math.max(1, Math.ceil(modules.length / 2))}, minmax(0, 1fr))`;
        } else {
          moduleList.classList.add('is-filmstrip');
          moduleList.style.gridTemplateColumns = `repeat(${modules.length}, 174px)`;
        }
      }
    }

    function buildPins() {
      pinsRoot.innerHTML = '';
      pinByModule.clear();
      modules.forEach(module => {
        const pin = document.createElement('button');
        pin.className = 'pin';
        pin.type = 'button';
        pin.dataset.id = module.data.id;
        pin.setAttribute('aria-label', `${module.data.title} ${module.data.mass} g`);
        pin.innerHTML = `<span class="pin-dot"></span><span class="pin-index">${escapeHtml(module.data.id)}</span><span class="pin-label"><strong>${escapeHtml(module.data.title)}</strong><small>${escapeHtml(module.data.id)} / ${Number(module.data.mass || 0)} g</small></span>`;
        pin.addEventListener('click', event => { event.stopPropagation(); callbacks.onSelect(module.data.id); });
        pin.addEventListener('pointerenter', () => callbacks.onHoverEnter(module.data.id));
        pin.addEventListener('pointerleave', () => callbacks.onHoverLeave(module.data.id));
        pinsRoot.appendChild(pin);
        pinByModule.set(module.data.id, pin);
      });
    }

    function renderInspector(selectedId) {
      const module = modules.find(item => item.data.id === selectedId) || modules[0];
      if (!module) {
        inspector.innerHTML = '<p class="ins-empty">NO MODULE SELECTED</p>';
        return;
      }
      const data = module.data;
      const specs = Array.isArray(data.specs)
        ? data.specs.slice(0, 8).filter(pair => Array.isArray(pair) && pair.length >= 2)
        : [];
      const components = Array.isArray(data.components)
        ? data.components.slice(0, 8).filter(item => typeof item === 'string')
        : [];
      const share = moduleShare(module);
      inspector.innerHTML = `
        <div class="ins-topline"><span>${escapeHtml(data.code || 'MODULE')} / ${escapeHtml(data.id)}</span><em>· CALIBRATED</em></div>
        <div class="ins-head">
          <div class="ins-title-group">
            <div class="ins-code">MODULE ${escapeHtml(data.id)} · ${escapeHtml(data.category || 'ASSEMBLY')}</div>
            <h2 class="ins-title">${escapeHtml(data.title)}</h2>
            <div class="ins-en">${escapeHtml(data.en || '')}</div>
          </div>
          <div class="ins-index">${escapeHtml(data.id)}</div>
        </div>
        <p class="ins-desc">${escapeHtml(data.description || '')}</p>
        <div class="ins-mass">
          <div class="ins-mass-top"><span>MODULE MASS / ${escapeHtml(data.code || '')}</span><b>${share.toFixed(1)}% TOTAL</b></div>
          <div class="ins-mass-value"><strong>${Number(data.mass || 0).toLocaleString('en-US')}</strong><span>g</span></div>
          <div class="ins-mass-track"><i style="width:${share.toFixed(1)}%"></i></div>
          <div class="ins-mass-foot"><span>SYSTEM MASS ${totalMass.toLocaleString('en-US')} G</span><span>${escapeHtml(data.category || 'ASSEMBLY')}</span></div>
        </div>
        ${specs.length ? `<div class="ins-section-label"><span>TECHNICAL SPEC</span><span>${specs.length} FIELDS</span></div><div class="ins-specs">${specs.map(pair => `<div class="ins-spec"><span>${escapeHtml(pair[0])}</span><strong>${escapeHtml(pair[1])}</strong></div>`).join('')}</div>` : ''}
        ${components.length ? `<div class="ins-section-label"><span>INCLUDED COMPONENTS</span><span>${components.length}</span></div><div class="ins-chips">${components.map(item => `<span class="chip">${escapeHtml(item)}</span>`).join('')}</div>` : ''}
        ${data.insight ? `<p class="ins-note"><b>ENGINEERING NOTE</b>${escapeHtml(data.insight)}</p>` : ''}
        <div class="ins-actions">
          <button class="ins-btn primary" data-ins-act="focus"><svg class="icon"><use href="#i-focus"></use></svg>聚焦查看</button>
          <button class="ins-btn" data-ins-act="next"><svg class="icon"><use href="#i-chevron-right"></use></svg>下一模块</button>
        </div>`;
    }

    function syncSelection(selectedId) {
      modules.forEach(module => {
        const active = module.data.id === selectedId;
        const row = rowById.get(module.data.id);
        const pin = pinByModule.get(module.data.id);
        if (row) {
          row.classList.toggle('is-active', active);
          row.setAttribute('aria-selected', String(active));
        }
        if (pin) pin.classList.toggle('is-selected', active);
      });
    }

    function syncHover(hoveredId) {
      modules.forEach(module => {
        const pin = pinByModule.get(module.data.id);
        if (pin) pin.classList.toggle('is-hover', module.data.id === hoveredId);
      });
    }

    function syncExplode(explodeTarget) {
      const percent = Math.round(explodeTarget * 100);
      setText('#explodeValue', `${percent}%`);
      setText('#separationReadout', String(percent).padStart(2, '0') + '%');
      setText('#explodeState', String(percent).padStart(2, '0'));
      const button = $('#explodeBtn');
      if (button) {
        button.classList.toggle('is-active', explodeTarget > 0.5);
        button.setAttribute('aria-pressed', String(explodeTarget > 0.5));
      }
      setText('#explodeLabel', explodeTarget > 0.5 ? IDENTITY.actions.assemble : IDENTITY.actions.explode);
      const range = $('#explodeRange');
      if (range) {
        range.value = percent;
        range.style.setProperty('--fill', `${percent}%`);
      }
    }

    function syncAuto(autoOrbit) {
      const button = $('#autoBtn');
      if (!button) return;
      button.classList.toggle('is-active', autoOrbit);
      button.setAttribute('aria-pressed', String(autoOrbit));
    }

    function syncActiveView(name) {
      $$('.view-btn').forEach(button => button.classList.toggle('is-active', button.dataset.view === name));
    }

    function updatePins({ camera, stageWidth, stageHeight, selectedId, hoveredId }) {
      const halfW = stageWidth / 2;
      const halfH = stageHeight / 2;
      const compact = callbacks.isCompactView();
      modules.forEach(module => {
        const pin = pinByModule.get(module.data.id);
        if (!pin) return;
        module.anchor.getWorldPosition(projectVector);
        projectVector.project(camera);
        const inFrame = projectVector.z < 1 && projectVector.z > -1 && Math.abs(projectVector.x) < 1.2 && Math.abs(projectVector.y) < 1.2;
        // On phones/tablets only the selected (or hovered) anchor is actionable.
        // Ten overview pins read as noise and obscure the model.
        const visible = inFrame && (!compact || module.data.id === selectedId || module.data.id === hoveredId);
        pin.style.display = visible ? 'grid' : 'none';
        if (!visible) return;
        const x = projectVector.x * halfW + halfW;
        const y = -projectVector.y * halfH + halfH;
        pin.style.left = `${x.toFixed(1)}px`;
        pin.style.top = `${y.toFixed(1)}px`;
        pin.classList.toggle('is-flipped', x > stageWidth - 150);
      });
    }

    function bindControls() {
      $('#explodeBtn').addEventListener('click', () => callbacks.onExplodeChange(callbacks.getExplodeTarget() > 0.5 ? 0 : 1));
      $('#explodeRange').addEventListener('input', event => callbacks.onExplodeChange(Number(event.target.value) / 100));
      $('#autoBtn').addEventListener('click', () => callbacks.onToggleAuto());
      $('#resetBtn').addEventListener('click', () => callbacks.onReset());
      $$('.view-btn').forEach(button => button.addEventListener('click', () => callbacks.onViewChange(button.dataset.view)));
      inspector.addEventListener('click', event => {
        const button = event.target.closest('[data-ins-act]');
        if (!button) return;
        const selectedId = callbacks.getSelectedId();
        const index = modules.findIndex(module => module.data.id === selectedId);
        if (button.dataset.insAct === 'focus') callbacks.onFocus(selectedId);
        if (button.dataset.insAct === 'next') callbacks.onSelect(modules[(index + 1) % modules.length].data.id);
      });
      document.addEventListener('keydown', event => {
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        const target = event.target;
        if (target && typeof target.matches === 'function' && target.matches('input, textarea, select')) return;
        const selectedId = callbacks.getSelectedId();
        if (event.key === 'ArrowRight') {
          const index = modules.findIndex(m => m.data.id === selectedId);
          callbacks.onSelect(modules[(index + 1) % modules.length].data.id);
        } else if (event.key === 'ArrowLeft') {
          const index = modules.findIndex(m => m.data.id === selectedId);
          callbacks.onSelect(modules[(index - 1 + modules.length) % modules.length].data.id);
        } else if (/^[0-9]$/.test(event.key)) {
          const index = event.key === '0' ? 9 : Number(event.key) - 1;
          if (modules[index]) callbacks.onSelect(modules[index].data.id);
        } else if (event.key.toLowerCase() === 'e') {
          callbacks.onExplodeChange(callbacks.getExplodeTarget() > 0.5 ? 0 : 1);
        } else if (event.key.toLowerCase() === 'r') {
          callbacks.onReset();
        } else if (event.key.toLowerCase() === 'f') {
          callbacks.onFocus(selectedId);
        } else if (event.key === ' ') {
          if (target && typeof target.closest === 'function' && target.closest('button, a, input, textarea, select, [role="button"], [role="option"]')) return;
          event.preventDefault();
          callbacks.onToggleAuto();
        }
      });
    }

    function updateClock() {
      const now = new Date();
      setText('#clock', [now.getHours(), now.getMinutes(), now.getSeconds()].map(value => String(value).padStart(2, '0')).join(':'));
    }

    function startClock() {
      updateClock();
      return setInterval(updateClock, 1000);
    }

    let fpsFrames = 0;
    let fpsElapsed = 0;
    function updateFps(dt) {
      fpsFrames += 1;
      fpsElapsed += dt;
      if (fpsElapsed >= 0.55) {
        setText('#fpsReadout', `${Math.round(fpsFrames / fpsElapsed)} FPS`);
        fpsFrames = 0;
        fpsElapsed = 0;
      }
    }

    // Boot sequence: deterministic removal, because headless screenshots can
    // otherwise capture a half-faded overlay as ghost text.
    function startBootSequence(onDone) {
      const boot = $('#boot');
      const bootBar = $('#bootBar');
      const bootText = ['LOADING SPECIFICATION', 'BUILDING MODULE GRAPH', 'CALIBRATING MATERIALS', 'ASSEMBLY READY'];
      let bootStep = 0;
      const bootTimer = setInterval(() => {
        bootStep += 1;
        if (bootBar) bootBar.style.width = `${Math.min(100, bootStep * 25)}%`;
        if (bootText[bootStep - 1] && $('#bootLog')) $('#bootLog').textContent = bootText[Math.min(bootStep - 1, bootText.length - 1)];
        if (bootStep >= 4) {
          clearInterval(bootTimer);
          if (typeof onDone === 'function') onDone();
          if (boot) {
            boot.classList.add('is-hidden');
            setTimeout(() => boot.remove(), 520);
          }
        }
      }, 160);
      return bootTimer;
    }

    return {
      applyCopy,
      applyViewLabels,
      buildList,
      buildPins,
      renderInspector,
      syncSelection,
      syncHover,
      syncExplode,
      syncAuto,
      syncActiveView,
      updatePins,
      bindControls,
      startClock,
      updateFps,
      startBootSequence
    };
  }

  window.STUDIO_UI = {
    escapeHtml,
    setText,
    showStageMessage,
    createUI
  };
})();
