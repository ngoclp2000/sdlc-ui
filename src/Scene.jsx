import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Box, Focus, Minus, Plus } from 'lucide-react';
import { agentColor } from './model';
import { makeStation } from './robot';

function positions(count, narrow) {
  if (count === 1) return [[0, 0]];
  if (count <= 5 && !narrow) {
    const layouts = [
      [[0, .8]],
      [[-2.3, .6], [2.3, -.2]],
      [[0, .75], [-4.1, -.8], [4.1, -.8]],
      [[0, 1.2], [-4.5, -.65], [0, -3.1], [4.5, -.65]],
      [[0, 1.4], [-5.65, -.5], [-2.8, -2.6], [2.8, -2.6], [5.65, -.5]],
    ];
    return layouts[count - 1];
  }
  const columns = narrow ? 2 : Math.max(3, Math.ceil(Math.sqrt(count)));
  return [[0, (Math.ceil((count - 1) / columns) - 1) * 1.15 + 1.6],
    ...Array.from({ length: count - 1 }, (_, index) => {
      const row = Math.floor(index / columns);
      const inRow = Math.min(columns, count - 1 - row * columns);
      const center = (inRow - 1) / 2;
      return [(index % columns - center) * 3.25, -(row + .35) * (narrow ? 3.85 : 2.9)];
    })];
}

function lighting(scene) {
  scene.add(new THREE.HemisphereLight('#ddecff', '#2e3755', 2.5));
  const key = new THREE.DirectionalLight('#fff0d9', 2.5);
  key.position.set(-2, 8, 5);
  const rim = new THREE.DirectionalLight('#777dff', 2.15);
  rim.position.set(2, 5, -6);
  scene.add(key, rim);
}

function makeConnections(points) {
  const group = new THREE.Group();
  const root = points[0];
  for (const [index, point] of points.entries()) {
    if (index === 0) continue;
    const pointsOnLink = [
      new THREE.Vector3(root[0], .025, root[1]),
      new THREE.Vector3(point[0], .025, root[1] - .35),
      new THREE.Vector3(point[0], .025, point[1]),
    ];
    const tone = agentColor(index);
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pointsOnLink),
      new THREE.LineBasicMaterial({ color: tone, opacity: .36, transparent: true, toneMapped: false }));
    group.add(line);
    for (const offset of [.25, .45, .65, .85]) {
      const dot = new THREE.Mesh(new THREE.CircleGeometry(.055, 12),
        new THREE.MeshBasicMaterial({ color: tone, opacity: .60, transparent: true, toneMapped: false }));
      dot.rotation.x = -Math.PI / 2;
      if (point[0] !== root[0]) dot.position.set(THREE.MathUtils.lerp(root[0], point[0], offset), .033, root[1] - .35 * offset);
      else dot.position.set(point[0], .033, THREE.MathUtils.lerp(root[1], point[1], offset));
      group.add(dot);
    }
  }
  return group;
}

function disposeGroup(group) {
  const geometries = new Set();
  const materials = new Set();
  group.traverse((object) => {
    if (object.geometry) geometries.add(object.geometry);
    if (object.material) {
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
    }
  });
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
}

export default function Scene({ agents, selected, onSelect }) {
  const mount = useRef(null);
  const labels = useRef(new Map());
  const controlsRef = useRef(null);
  const selection = useRef({ agents, selected, onSelect });
  const [unavailable, setUnavailable] = useState(false);
  const ids = JSON.stringify(agents.map((agent) => agent.id));
  selection.current = { agents, selected, onSelect };

  useEffect(() => {
    const host = mount.current;
    const nodeIds = JSON.parse(ids);
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setUnavailable(true);
      return;
    }
    setUnavailable(false);
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.domElement.setAttribute('aria-hidden', 'true');
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    lighting(scene);
    const grid = new THREE.GridHelper(56, 70, '#39485c', '#283548');
    grid.material.transparent = true;
    grid.material.opacity = .43;
    grid.position.y = -.015;
    scene.add(grid);
    const camera = new THREE.OrthographicCamera(-8, 8, 4, -4, .1, 120);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = .11;
    controls.minPolarAngle = .28;
    controls.maxPolarAngle = 1.31;
    controls.minZoom = .45;
    controls.maxZoom = 3.4;
    controls.enablePan = true;
    controls.zoomToCursor = true;
    controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };

    const stations = nodeIds.map((_, index) => makeStation(agentColor(index), index));
    stations.forEach(({ station }) => scene.add(station));
    let connections;
    let narrow;
    let framed = false;
    let width;
    let height;
    let center;
    let hitTargets = [];
    function reset() {
      controls.target.set(0, .67, center);
      camera.position.set(narrow ? .4 : .8, narrow ? 13.75 : 10.65, (narrow ? 15.6 : 16.4) + center);
      camera.zoom = 1;
      camera.updateProjectionMatrix();
      controls.update();
    }
    function resize() {
      width = host.clientWidth;
      height = host.clientHeight;
      if (!width || !height) return;
      const isNarrow = width < 560;
      const layoutChanged = !framed || isNarrow !== narrow;
      narrow = isNarrow;
      const points = positions(nodeIds.length, narrow);
      const x = points.map((point) => point[0]);
      const z = points.map((point) => point[1]);
      center = (Math.min(...z) + Math.max(...z)) / 2;
      const worldWidth = Math.max(narrow ? 7.8 : 9.8, Math.max(...x) - Math.min(...x) + 4.5);
      const worldHeight = Math.max(4.85, 3.8 + (Math.max(...z) - Math.min(...z)) * (narrow ? .72 : .55));
      const aspect = width / height;
      const span = Math.max(worldHeight, worldWidth / aspect) / 2;
      camera.top = span;
      camera.bottom = -span;
      camera.left = -span * aspect;
      camera.right = span * aspect;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
      if (!layoutChanged) return;
      framed = true;
      if (connections) {
        scene.remove(connections);
        disposeGroup(connections);
      }
      connections = makeConnections(points);
      scene.add(connections);
      hitTargets = stations.map(({ station }, index) => {
        station.position.set(points[index][0], 0, points[index][1]);
        station.userData.agentId = nodeIds[index];
        return station;
      });
      reset();
    }

    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();
    controlsRef.current = {
      reset,
      zoom(amount) {
        camera.zoom = THREE.MathUtils.clamp(camera.zoom * amount, controls.minZoom, controls.maxZoom);
        camera.updateProjectionMatrix();
      },
    };
    const pointer = new THREE.Vector2();
    const raycaster = new THREE.Raycaster();
    let down;
    const findHit = (event) => {
      const rect = host.getBoundingClientRect();
      pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
      raycaster.setFromCamera(pointer, camera);
      let hit = raycaster.intersectObjects(hitTargets, true)[0]?.object;
      while (hit && !hit.userData.agentId) hit = hit.parent;
      return hit?.userData.agentId;
    };
    const pointerDown = (event) => { down = [event.clientX, event.clientY]; };
    const pointerUp = (event) => {
      if (event.button !== 0 || !down || Math.hypot(event.clientX - down[0], event.clientY - down[1]) > 5) return;
      const id = findHit(event);
      if (id) selection.current.onSelect(id);
    };
    renderer.domElement.addEventListener('pointerdown', pointerDown);
    renderer.domElement.addEventListener('pointerup', pointerUp);
    const labelPosition = new THREE.Vector3();
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame;
    function draw(ms) {
      frame = requestAnimationFrame(draw);
      if (!width || !height) return;
      controls.update();
      const data = selection.current;
      stations.forEach(({ station, robot, head, halo, dim, selectionRing }, index) => {
        const id = nodeIds[index];
        const focused = data.selected === id;
        const active = data.agents[index]?.status === 'active';
        const wave = motion.matches ? 0 : Math.sin(ms * .003 + index);
        robot.position.y = .34 + (active ? wave * .055 : 0);
        head.rotation.y = -.10 + (active ? wave * .15 : 0);
        dim.opacity = focused ? .93 : active ? .62 : .37;
        halo.opacity = focused ? .4 + wave * .09 : .15;
        selectionRing.visible = focused;
        const label = labels.current.get(id);
        if (!label) return;
        const side = narrow ? Math.sign(station.position.x) : 0;
        labelPosition.set(station.position.x + side * 1.08, 0, station.position.z + (side ? 1.05 : 1.3)).project(camera);
        label.style.left = ((labelPosition.x + 1) * width / 2) + 'px';
        label.style.top = ((1 - labelPosition.y) * height / 2) + 'px';
        label.style.visibility = Math.abs(labelPosition.x) < .97 && Math.abs(labelPosition.y) < .98 ? 'visible' : 'hidden';
      });
      renderer.render(scene, camera);
    }
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      controls.dispose();
      controlsRef.current = null;
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
      disposeGroup(scene);
    };
  }, [ids]);

  return (
    <div className={'scene' + (unavailable ? ' scene-fallback' : '')}>
      <div ref={mount} className="scene-canvas" />
      <div className="scene-agents" aria-label="Agent trên bản đồ">
        {agents.map((agent, index) => (
          <button key={agent.id} type="button" className={'scene-agent' + (selected === agent.id ? ' selected' : '')}
            style={{ '--agent-color': agentColor(index) }} aria-pressed={selected === agent.id}
            ref={(element) => {
              if (element) labels.current.set(agent.id, element);
              else labels.current.delete(agent.id);
            }}
            onClick={() => onSelect(agent.id)}>
            <i className={'state-dot ' + agent.status} />
            <span>{agent.name}</span>
          </button>
        ))}
      </div>
      <div className="scene-hint"><Box size={13} />{unavailable ? 'Xem agent theo thẻ' : <>Kéo để xoay <span>· Cuộn để thu phóng</span></>}</div>
      {!unavailable && <div className="scene-tools" aria-label="Điều khiển bản đồ">
        <button type="button" title="Thu nhỏ" aria-label="Thu nhỏ" onClick={() => controlsRef.current?.zoom(.82)}><Minus size={16} /></button>
        <button type="button" title="Phóng to" aria-label="Phóng to" onClick={() => controlsRef.current?.zoom(1.22)}><Plus size={16} /></button>
        <button type="button" title="Đặt lại góc nhìn" aria-label="Đặt lại góc nhìn" onClick={() => controlsRef.current?.reset()}><Focus size={16} /></button>
      </div>}
    </div>
  );
}
