import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Box, Crosshair, Focus, LayoutList, Minus, Plus } from 'lucide-react';
import { agentColor } from './model';
import { makeOffice } from './office';
import { makeRobot } from './robot';
import { walkingRoute, workSpot, workspaceRoster, zones } from './workspace';

function lighting(scene) {
  scene.add(new THREE.HemisphereLight('#dce7ff', '#4d5477', 2.44));
  const key = new THREE.DirectionalLight('#fff1de', 2.9);
  key.position.set(-5, 11, 8);
  const rim = new THREE.DirectionalLight('#8c9af0', 2.0);
  rim.position.set(7, 6, -7);
  scene.add(key, rim);
}

function disposeTree(group) {
  const geometries = new Set();
  const materials = new Set();
  group.traverse(({ geometry, material }) => {
    if (geometry) geometries.add(geometry);
    for (const item of [material].flat()) {
      if (item) materials.add(item);
    }
  });
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
}

function animateRobot(unit, active, working, focused, ms, delta, reduced) {
  const { root, robot, legs, arms, head, goal, route, halo, selectionRing } = unit;
  let facing = goal.yaw;
  let walking = false;
  const next = route[0];
  if (reduced) {
    root.position.set(goal.x, 0, goal.z);
    route.length = 0;
  } else if (next) {
    const dx = next.x - root.position.x;
    const dz = next.z - root.position.z;
    const distance = Math.hypot(dx, dz);
    const step = 4.65 * delta;
    if (distance <= step) {
      root.position.set(next.x, 0, next.z);
      route.shift();
    } else {
      walking = true;
      facing = Math.atan2(dx, dz);
      root.position.x += dx * step / distance;
      root.position.z += dz * step / distance;
    }
  }
  const angle = THREE.MathUtils.euclideanModulo(facing - robot.rotation.y + Math.PI, Math.PI * 2) - Math.PI;
  const smoothing = reduced ? 1 : 1 - Math.exp(-delta * 14);
  robot.rotation.y += angle * smoothing;
  const wave = reduced ? 0 : Math.sin(ms * (walking ? .014 : .008) + unit.slot);
  robot.position.y = .033 + (walking ? Math.abs(wave) * .09 : active ? wave * .012 : 0);
  robot.rotation.z = walking ? wave * .035 : 0;
  const typing = active && working && !walking;
  head.rotation.x = typing ? .095 + (unit.zone === 'read' ? wave * .1 : 0) : 0;
  head.rotation.y = typing ? wave * .09 : 0;
  for (const [index, leg] of legs.entries()) {
    const phase = index === 0 ? 1 : -1;
    leg.rotation.x = walking ? wave * .42 * phase : 0;
    let armAngle = 0;
    if (walking) armAngle = -wave * .42 * phase;
    else if (typing) {
      if (unit.zone === 'edit') armAngle = -1.28 + wave * .23 * phase;
      else if (unit.zone === 'terminal') armAngle = index === 1 ? -1.31 + wave * .24 : -.14;
      else if (unit.zone === 'sync') armAngle = index === 0 ? -.63 + wave * .40 : -.09;
      else armAngle = index === 1 ? -.32 + wave * .10 : -.05;
    }
    arms[index].rotation.x = armAngle;
  }
  halo.opacity = focused ? .9 : .50;
  selectionRing.visible = focused;
}

export default function Scene({ agents, selected, onSelect, openDirectory, asOf = Date.now(), snapPositions = false }) {
  const mount = useRef(null);
  const labels = useRef(new Map());
  const controlsRef = useRef(null);
  const [unavailable, setUnavailable] = useState(false);
  const [compact, setCompact] = useState(false);
  const [cameraMode, setCameraMode] = useState(null);
  const { visible: roster, counts } = workspaceRoster(agents, selected, asOf, compact);
  const state = useRef(null);
  const focusZone = (id) => setCameraMode(cameraMode === id ? null : id);
  state.current = { roster, selected, onSelect, cameraMode, focusZone, snapPositions };
  const reset = () => {
    setCameraMode(null);
    controlsRef.current?.reset();
  };
  const focusedZone = zones[cameraMode];

  useEffect(() => {
    const host = mount.current;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setUnavailable(true);
      return;
    }
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.domElement.setAttribute('aria-hidden', 'true');
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    lighting(scene);
    const workplace = makeOffice();
    scene.add(workplace.office);
    const grid = new THREE.GridHelper(44, 49, '#303b53', '#242d3e');
    grid.material.transparent = true;
    grid.material.opacity = .43;
    grid.position.y = -.69;
    scene.add(grid);

    const camera = new THREE.OrthographicCamera(-9, 9, 5, -5, .1, 120);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = .12;
    controls.minPolarAngle = .27;
    controls.maxPolarAngle = 1.3;
    controls.minZoom = .55;
    controls.maxZoom = 3.4;
    controls.zoomToCursor = true;
    controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    let width = 0;
    let height = 0;
    let narrow = false;
    let zoomTarget = null;
    function resetCamera() {
      controls.target.set(0, .50, -.08);
      camera.position.set(narrow ? 3.1 : 4.9, 15.6, 20.4);
      camera.zoom = 1;
      camera.updateProjectionMatrix();
      controls.update();
      zoomTarget = null;
    }
    function resize() {
      width = host.clientWidth;
      height = host.clientHeight;
      if (!width || !height) return;
      const aspect = width / height;
      const span = Math.max(5.42, 17.25 / aspect / 2);
      narrow = width < 530;
      setCompact(narrow);
      camera.top = span;
      camera.bottom = -span;
      camera.left = -span * aspect;
      camera.right = span * aspect;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
    }
    resize();
    resetCamera();
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    controlsRef.current = {
      reset: resetCamera,
      zoom(amount) {
        zoomTarget = null;
        camera.zoom = THREE.MathUtils.clamp(camera.zoom * amount, controls.minZoom, controls.maxZoom);
        camera.updateProjectionMatrix();
      },
    };

    const units = new Map();
    let renderedRoster;
    let occupied = {};
    function reconcile(nextRoster) {
      const wanted = new Map(nextRoster.map((agent) => [agent.id, agent]));
      const taken = new Map(Object.keys(zones).map((zone) => [zone, new Set()]));
      occupied = {};
      for (const [id, unit] of units) {
        const agent = wanted.get(id);
        if (!agent) {
          scene.remove(unit.root);
          disposeTree(unit.root);
          units.delete(id);
        } else if (unit.zone === agent.work.zone) {
          taken.get(unit.zone).add(unit.slot);
        }
      }
      for (const agent of nextRoster) {
        const { zone, working } = agent.work;
        const active = agent.status === 'active';
        if (active) occupied[zone] = (occupied[zone] || 0) + 1;
        const existing = units.get(agent.id);
        if (existing?.zone === zone) {
          existing.active = active;
          existing.working = working;
          continue;
        }
        const slots = taken.get(zone);
        let slot = 0;
        while (slots.has(slot)) slot++;
        slots.add(slot);
        const goal = workSpot(zone, slot);
        const unit = existing || makeRobot(agentColor(agent.index), agent.index);
        unit.route = existing ? walkingRoute(unit.root.position, goal, existing.zone, zone) : [];
        Object.assign(unit, { goal, zone, slot, active, working });
        if (!existing) {
          unit.root.userData.agentId = agent.id;
          unit.root.position.set(goal.x, 0, goal.z);
          unit.robot.rotation.y = goal.yaw;
          units.set(agent.id, unit);
          scene.add(unit.root);
        }
      }
      renderedRoster = nextRoster;
    }

    const pointer = new THREE.Vector2();
    const raycaster = new THREE.Raycaster();
    let down;
    const pointerDown = (event) => { down = [event.clientX, event.clientY]; };
    const pointerUp = (event) => {
      if (event.button !== 0 || !down || Math.hypot(event.clientX - down[0], event.clientY - down[1]) > 5) return;
      const rect = host.getBoundingClientRect();
      pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
      raycaster.setFromCamera(pointer, camera);
      const targets = [...units.values()].map((unit) => unit.robot).concat(workplace.areaTargets);
      let hit = raycaster.intersectObjects(targets, true)[0]?.object;
      while (hit && !hit.userData.agentId && !hit.userData.zone) hit = hit.parent;
      if (hit?.userData.agentId) state.current.onSelect(hit.userData.agentId);
      else if (hit?.userData.zone) state.current.focusZone(hit.userData.zone);
    };
    const manualZoom = () => { zoomTarget = null; };
    renderer.domElement.addEventListener('pointerdown', pointerDown);
    renderer.domElement.addEventListener('pointerup', pointerUp);
    renderer.domElement.addEventListener('wheel', manualZoom, { passive: true });

    const labelPosition = new THREE.Vector3();
    const cameraGoal = new THREE.Vector3();
    const cameraOffset = new THREE.Vector3();
    const overview = new THREE.Vector3(0, .50, -.08);
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let last = 0;
    let previousMode;
    let previousTracked;
    let frame;

    function draw(ms) {
      frame = requestAnimationFrame(draw);
      if (!width || !height) return;
      const delta = last ? Math.min(.12, (ms - last) / 1_000) : .016;
      last = ms;
      const data = state.current;
      const reduced = motion.matches;
      if (renderedRoster !== data.roster) reconcile(data.roster);
      for (const [id, unit] of units) {
        animateRobot(unit, unit.active, unit.working, data.selected === id, ms, delta, reduced || data.snapPositions);
      }

      const tracking = data.cameraMode === 'agent' ? units.get(data.selected) : null;
      const room = zones[data.cameraMode];
      const followKey = tracking ? data.selected : null;
      if (data.cameraMode !== previousMode || followKey !== previousTracked) {
        zoomTarget = tracking ? (narrow ? 2.5 : 1.95) : room ? (narrow ? 2.05 : 1.52) : 1;
        previousMode = data.cameraMode;
        previousTracked = followKey;
      }
      const easing = reduced ? 1 : 1 - Math.exp(-delta * 5.7);
      if (tracking) cameraGoal.set(tracking.root.position.x, .95, tracking.root.position.z);
      else if (room) cameraGoal.set(room.x, .63, room.z);
      else cameraGoal.copy(overview);
      if (tracking || room || zoomTarget !== null) {
        cameraOffset.copy(cameraGoal).sub(controls.target).multiplyScalar(easing);
        controls.target.add(cameraOffset);
        camera.position.add(cameraOffset);
      }
      if (zoomTarget !== null) {
        camera.zoom = THREE.MathUtils.lerp(camera.zoom, zoomTarget, easing);
        camera.updateProjectionMatrix();
        if (Math.abs(camera.zoom - zoomTarget) < .006) zoomTarget = null;
      }
      controls.update();

      workplace.animate(reduced ? 0 : ms, occupied, room ? data.cameraMode : tracking?.zone);
      for (const [id, unit] of units) {
        const label = labels.current.get(id);
        if (!label) continue;
        const { x, z } = unit.root.position;
        labelPosition.set(x, .055, z + .63).project(camera);
        label.style.left = ((labelPosition.x + 1) * width / 2) + 'px';
        label.style.top = ((1 - labelPosition.y) * height / 2) + 'px';
        label.style.visibility = Math.abs(labelPosition.x) < .94 && Math.abs(labelPosition.y) < .95 ? 'visible' : 'hidden';
        label.dataset.moving = String(unit.route.length > 0);
      }
      renderer.render(scene, camera);
    }
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      controls.dispose();
      controlsRef.current = null;
      disposeTree(scene);
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, []);

  return <>
    <div className={'scene office-scene' + (unavailable ? ' scene-fallback' : '')}>
      <div ref={mount} className="scene-canvas" />
      <div className="scene-agents" aria-label="Agent trong không gian làm việc">
        {roster.map(({ id, name, status, index, work }) => (
          <button key={id} type="button" className={'scene-agent' + (selected === id ? ' selected' : '')}
            style={{ '--agent-color': agentColor(index) }} aria-label={name} aria-pressed={selected === id}
            title={zones[work.zone].label + (work.label ? ' · ' + work.label : '')} data-zone={work.zone}
            ref={(element) => {
              if (element) labels.current.set(id, element);
              else labels.current.delete(id);
            }}
            onClick={() => onSelect(id)}>
            <i className={'state-dot ' + status} /><span>{name}</span>
            {selected === id && work.label && <small className="scene-agent-tool">{work.label}</small>}
          </button>
        ))}
      </div>
      <div className="scene-hint"><Box size={13} />{unavailable ? 'Xem agent theo thẻ' : <>Kéo để xoay <span>· Cuộn để thu phóng</span></>}</div>
      {!unavailable && <div className="scene-tools" aria-label="Điều khiển không gian">
        <button type="button" title="Theo dõi agent đã chọn" aria-label="Theo dõi agent đã chọn" aria-pressed={cameraMode === 'agent'}
          onClick={() => setCameraMode(cameraMode === 'agent' ? null : 'agent')}><Crosshair size={16} /></button>
        <button type="button" title="Thu nhỏ" aria-label="Thu nhỏ" onClick={() => controlsRef.current?.zoom(.82)}><Minus size={16} /></button>
        <button type="button" title="Phóng to" aria-label="Phóng to" onClick={() => controlsRef.current?.zoom(1.22)}><Plus size={16} /></button>
        <button type="button" title="Đặt lại góc nhìn" aria-label="Đặt lại góc nhìn" onClick={reset}><Focus size={16} /></button>
      </div>}
    </div>
    <div className="zone-bar" aria-label="Chọn khu làm việc">
      {Object.entries(zones).map(([id, zone]) => (
        <button key={id} type="button" style={{ '--zone-color': zone.color }}
          aria-label={zone.label + ' · ' + counts[id] + ' agent'}
          onClick={() => unavailable ? openDirectory(id) : focusZone(id)} aria-pressed={cameraMode === id}>
          <i />{zone.label}<span className="zone-count">{counts[id]}</span>
        </button>
      ))}
    </div>
    {(focusedZone || roster.length < agents.length) && <div className="scene-directory">
      <span>{focusedZone ? counts[cameraMode] + ' agent · ' + focusedZone.label : 'Đang hiện ' + roster.length + ' / ' + agents.length + ' agent'}</span>
      <button type="button" onClick={() => openDirectory(focusedZone ? cameraMode : 'all')}><LayoutList size={14} />{focusedZone ? 'Xem agent trong khu' : 'Xem tất cả agent'}</button>
    </div>}
  </>;
}
