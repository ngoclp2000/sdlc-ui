import * as THREE from 'three';
import { zones } from './workspace';

const geo = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cylinder: new THREE.CylinderGeometry(.5, .5, 1, 20),
  leaf: new THREE.IcosahedronGeometry(.5, 0),
};

function metal(color, metalness = .19) {
  return new THREE.MeshStandardMaterial({ color, metalness, roughness: .67 });
}

function emission(color) {
  return new THREE.MeshBasicMaterial({ color, toneMapped: false });
}

export function makeOffice() {
  const office = new THREE.Group();
  const shell = metal('#26354a', .44);
  const floor = metal('#354155', .32);
  const lip = metal('#1d2a3a');
  const edge = metal('#607087', .4);
  const dark = metal('#121c28', .48);
  const wall = metal('#475970');
  const ivory = metal('#b0bdc9', .32);
  const wire = metal('#66758e', .45);
  const display = metal('#101a2a', .15);
  const anodized = Object.fromEntries(Object.entries(zones).map(([id, zone]) => [id, metal(new THREE.Color(zone.color).multiplyScalar(.53), .32)]));
  const neon = Object.fromEntries(Object.entries(zones).map(([id, zone]) => [id, emission(new THREE.Color(zone.color).multiplyScalar(.66))]));

  function shape(parent, name, material, x, y, z, width, height, depth) {
    const mesh = new THREE.Mesh(geo[name], material);
    mesh.position.set(x, y, z);
    mesh.scale.set(width, height, depth);
    parent.add(mesh);
    return mesh;
  }

  const block = (parent, ...params) => shape(parent, 'box', ...params);
  const barrel = (parent, material, x, y, z, diameter, height) => shape(parent, 'cylinder', material, x, y, z, diameter, height, diameter);

  block(office, lip, 0, -.48, -.10, 15.6, .36, 9.8);
  block(office, shell, 0, -.25, -.18, 15.65, .23, 9.68);
  block(office, floor, 0, -.115, -.15, 15.35, .22, 9.38);
  const floorGrid = new THREE.GridHelper(15.3, 26, '#4a5d74', '#46546a');
  floorGrid.scale.z = .61;
  floorGrid.position.set(0, -.002, -.15);
  office.add(floorGrid);
  block(office, edge, 0, -.151, 4.66, 15.41, .043, .045);
  block(office, edge, -7.74, -.151, -.15, .04, .047, 9.60);
  block(office, edge, 7.74, -.151, -.15, .04, .047, 9.60);
  block(office, wall, 0, .23, -4.73, 15.4, .47, .20);
  block(office, edge, 0, .46, -4.73, 15.4, .05, .25);
  for (const x of [-7.53, 7.53]) {
    block(office, wall, x, .21, -3.72, .19, .42, 1.9);
    block(office, edge, x, .43, -3.72, .22, .04, 1.92);
  }
  for (let x = -6.65; x < 7; x += .83) {
    block(office, wire, x, .009, -.03, .28, .01, .038);
  }
  for (const x of [-7.55, 7.55]) {
    block(office, display, x, .01, .2, .12, .018, .9);
    block(office, neon.sync, x, .021, .2, .037, .014, .36);
  }

  const rooms = new Map();
  for (const [id, { x, z, color }] of Object.entries(zones)) {
    const room = new THREE.Group();
    room.position.set(x, 0, z);
    room.userData.zone = id;
    office.add(room);
    const active = new THREE.MeshBasicMaterial({ color, opacity: .17, transparent: true, toneMapped: false, depthWrite: false });
    const carpet = metal(new THREE.Color(color).multiplyScalar(.082));
    const front = z > 0;
    block(room, carpet, 0, .008, .03, front ? 4.72 : 4.44, .02, front ? 3.67 : 3.08);
    block(room, active, 0, .023, front ? 1.84 : 1.55, front ? 4.72 : 4.44, .015, .035);
    block(room, active, front ? 2.36 : 2.22, .023, .04, .035, .015, front ? 3.59 : 3.0);
    block(room, active, front ? -2.36 : -2.22, .023, .04, .035, .015, front ? 3.59 : 3.0);
    block(room, anodized[id], 0, .04, front ? 1.84 : 1.55, .68, .035, .10);
    rooms.set(id, { group: room, active, screens: [] });
  }

  function monitor(parent, id, x, z, angle, width = .91) {
    const unit = new THREE.Group();
    unit.position.set(x, .965, z);
    unit.rotation.y = angle;
    parent.add(unit);
    const pixels = new THREE.MeshBasicMaterial({ color: zones[id].color, transparent: true, opacity: .67, toneMapped: false });
    rooms.get(id).screens.push(pixels);
    block(unit, shell, 0, .015, 0, .37, .06, .29);
    block(unit, wall, 0, .16, 0, .12, .24, .10);
    block(unit, ivory, 0, .46, 0, width, .57, .13);
    block(unit, display, 0, .47, .074, width - .075, .49, .018);
    block(unit, pixels, 0, .651, .086, width - .17, .028, .009);
    for (let row = 0; row < 5; row++) {
      const length = [.2, .42, .32, .36, .25][row] * width;
      block(unit, pixels, -(width - .17) / 2 + length / 2 + (row > 0 && row < 4 ? .065 : 0), .56 - row * .067, .086, length, .015, .009);
    }
    return unit;
  }

  function workbench(room, id) {
    block(room, edge, -.55, .91, -.12, 1.74, .105, .92);
    block(room, shell, -.55, .84, -.12, 1.69, .095, .86);
    for (const x of [-1.24, .11]) {
      block(room, shell, x, .43, -.16, .12, .84, .65);
      block(room, dark, x, .04, -.16, .22, .08, .77);
    }
    block(room, neon[id], -.49, .89, .354, .75, .023, .023);
    block(room, shell, .34, .72, .48, .56, .095, .40);
    block(room, edge, .14, .39, .51, .15, .74, .25);
    const keyboard = block(room, dark, .38, .782, .50, .40, .030, .24);
    keyboard.rotation.y = -.12;
    for (let row = 0; row < 3; row++) {
      block(room, wire, .38, .800, .434 + row * .06, .29, .011, .015).rotation.y = -.12;
    }
  }

  for (const id of ['read', 'edit', 'terminal']) {
    const room = rooms.get(id).group;
    workbench(room, id);
    monitor(room, id, -.63, -.28, .23);
    if (id === 'read') {
      block(room, shell, -1.54, .64, -.82, .75, 1.23, .45);
      block(room, ivory, -1.54, 1.28, -.82, .81, .075, .49);
      for (const y of [.31, .68, 1.06]) {
        block(room, edge, -1.54, y, -.56, .74, .045, .11);
        for (let column = 0; column < 4; column++) {
          block(room, column % 2 ? anodized[id] : ivory, -1.78 + column * .147, y + .11, -.56, .10, .17 - column * .013, .10);
        }
      }
    } else if (id === 'edit') {
      monitor(room, id, -.57, -.69, .11, .75).position.y += .39;
      block(room, shell, -1.49, .42, -.62, .56, .8, .53);
      block(room, neon[id], -1.49, .69, -.343, .31, .037, .025);
    } else {
      for (const x of [-1.59, -1.07]) {
        block(room, shell, x, .77, -1.0, .45, 1.5, .46);
        block(room, wall, x, 1.54, -1.0, .45, .07, .50);
        for (let row = 0; row < 5; row++) {
          const y = 1.35 - row * .25;
          block(room, dark, x, y, -.754, .38, .14, .032);
          block(room, neon[id], x - .11, y, -.732, .048, .03, .012);
          block(room, wire, x + .055, y, -.732, .14, .018, .012);
        }
      }
    }
  }

  const sync = rooms.get('sync').group;
  barrel(sync, dark, -.40, .33, -.20, .75, .63);
  barrel(sync, wall, -.40, .69, -.20, 1.60, .18);
  barrel(sync, shell, -.40, .81, -.20, 1.55, .09);
  barrel(sync, neon.sync, -.40, .866, -.20, .60, .023);
  const hologramMaterial = new THREE.MeshBasicMaterial({ color: '#d0ff91', opacity: .62, transparent: true, wireframe: true, toneMapped: false });
  const hologram = new THREE.Mesh(new THREE.IcosahedronGeometry(.37, 0), hologramMaterial);
  hologram.position.set(-.40, 1.27, -.20);
  sync.add(hologram);
  for (const x of [-1.52, 1.39]) {
    block(sync, shell, x, .31, -.52, .42, .62, .58);
    block(sync, anodized.sync, x, .648, -.52, .49, .064, .64);
  }

  const lounge = rooms.get('standby').group;
  block(lounge, shell, -.50, .30, -.28, 2.09, .56, .81);
  block(lounge, anodized.standby, -.50, .61, -.65, 2.12, .49, .26);
  for (const x of [-1.10, -.41, .28]) {
    block(lounge, wall, x, .58, -.18, .6, .12, .56);
  }
  block(lounge, edge, -1.58, .59, -.26, .19, .22, .8);
  block(lounge, edge, .56, .59, -.26, .19, .22, .8);
  barrel(lounge, wall, 1.47, .24, -.45, .49, .47);
  const plant = metal('#628d79', .03);
  for (const [x, z, y] of [[0, 0, .91], [.22, .05, .69], [-.15, .05, .71], [.06, -.18, .73]]) {
    shape(lounge, 'leaf', plant, 1.47 + x, y, -.45 + z, .45, .59, .40);
  }

  return {
    office,
    areaTargets: [...rooms.values()].map(({ group }) => group),
    animate(ms, occupied, selected) {
      for (const [id, room] of rooms) {
        const count = occupied[id] || 0;
        room.active.opacity = id === selected ? .91 : count ? .53 : .20;
        room.screens.forEach((screen) => { screen.opacity = count ? .78 + Math.sin(ms * .003) * .13 : .40; });
      }
      hologram.rotation.y = ms * .0007;
      hologram.position.y = 1.26 + Math.sin(ms * .002) * .1;
    },
  };
}
