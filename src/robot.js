import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

function standard(color, metalness = .35, roughness = .35) {
  return new THREE.MeshStandardMaterial({ color, metalness, roughness });
}

function light(color) {
  return new THREE.MeshBasicMaterial({ color, toneMapped: false });
}

function place(parent, geometry, material, x, y, z) {
  const object = new THREE.Mesh(geometry, material);
  object.position.set(x, y, z);
  parent.add(object);
  return object;
}

function box(parent, material, x, y, z, width, height, depth, radius = .05) {
  return place(parent, new RoundedBoxGeometry(width, height, depth, 2, radius), material, x, y, z);
}

function ring(parent, radius, thickness, material, height) {
  const object = place(parent, new THREE.TorusGeometry(radius, thickness, 8, 64), material, 0, height, 0);
  object.rotation.x = -Math.PI / 2;
  return object;
}

export function makeStation(tint, index) {
  const station = new THREE.Group();
  const metal = standard(index === 0 ? '#c6d3be' : '#9caabd', .55, .32);
  const plate = standard(index === 0 ? '#d8dec6' : '#c5d1de', .38, .3);
  const dark = standard('#252d3f', .37, .32);
  const rubber = standard('#151d2a', .15, .58);
  const glass = standard('#0b121c', .55, .17);
  const accent = standard(tint, .26, .38);
  const glow = light(tint);
  const dim = new THREE.MeshBasicMaterial({ color: tint, transparent: true, opacity: .43, toneMapped: false });
  const halo = new THREE.MeshBasicMaterial({ color: tint, transparent: true, opacity: .14, toneMapped: false });
  const base = standard('#262d3d', .52, .48);
  const top = standard('#384354', .48, .44);

  place(station, new THREE.CylinderGeometry(1.04, 1.10, .19, 48), rubber, 0, .095, 0);
  place(station, new THREE.CylinderGeometry(1.05, 1.02, .125, 48), base, 0, .21, 0);
  place(station, new THREE.CylinderGeometry(.97, 1.01, .036, 48), top, 0, .289, 0);
  ring(station, 1.042, .016, dim, .224);
  ring(station, .89, .013, dim, .315);
  ring(station, 1.22, .012, halo, .026);
  const selectionRing = ring(station, 1.30, .022, dim, .042);
  for (const side of [-1, 1]) {
    box(station, glow, side * .50, .207, .91, .24, .024, .035, .01);
  }

  const robot = new THREE.Group();
  station.add(robot);
  robot.position.y = .34;
  const wide = index % 3 === 2 ? 1.17 : index % 3 === 1 ? .99 : 1.09;
  box(robot, dark, 0, .56, 0, .52, .17, .40);
  box(robot, metal, 0, .94, 0, .78, .67, .55, .13);
  box(robot, dark, 0, .93, .272, .52, .38, .09, .07);
  box(robot, plate, 0, 1.12, .275, .44, .095, .075, .028);
  box(robot, glow, 0, .95, .327, .21, .055, .016, .013);
  box(robot, accent, 0, .77, .314, .31, .055, .035, .017);
  place(robot, new THREE.CylinderGeometry(.19, .18, .17, 16), rubber, 0, 1.32, 0);

  for (const side of [-1, 1]) {
    box(robot, dark, side * .23, .36, 0, .26, .39, .27);
    box(robot, metal, side * .23, .36, .124, .19, .26, .10, .035);
    box(robot, plate, side * .23, .105, .085, .37, .20, .51, .06);
    box(robot, rubber, side * .23, .041, .13, .38, .078, .54, .025);
    box(robot, accent, side * .23, .121, .349, .18, .032, .022, .01);
    const shoulder = place(robot, new THREE.CylinderGeometry(.151, .151, .19, 16), rubber, side * .43, 1.08, 0);
    shoulder.rotation.z = Math.PI / 2;
    const arm = new THREE.Group();
    arm.position.set(side * .54, 1.08, .014);
    arm.rotation.z = side * .19;
    robot.add(arm);
    box(arm, plate, side * .028, -.06, 0, .27, .27, .39, .07);
    box(arm, dark, side * .027, -.25, 0, .155, .18, .21);
    box(arm, metal, side * .025, -.397, .038, .22, .245, .29, .05);
    box(arm, accent, side * .025, -.37, .188, .11, .054, .021, .014);
    box(arm, rubber, side * .023, -.555, .04, .18, .12, .196, .04);
  }

  const head = new THREE.Group();
  head.position.set(0, 1.74, 0);
  robot.add(head);
  box(head, dark, 0, -.047, 0, wide + .01, .64, .64, .15);
  box(head, plate, 0, .027, -.012, wide, .65, .68, .16);
  box(head, accent, 0, .303, -.043, wide * .70, .107, .40, .045);
  box(head, dark, 0, -.026, .318, wide * .88, .46, .165, .1);
  box(head, glass, 0, -.022, .401, wide * .79, .36, .055, .08);
  for (const side of [-1, 1]) {
    const ear = place(head, new THREE.CylinderGeometry(.17, .17, .14, 20), dark, side * (wide / 2 + .028), -.014, -.04);
    ear.rotation.z = Math.PI / 2;
    const cap = place(head, new THREE.CylinderGeometry(.116, .116, .064, 20), accent, side * (wide / 2 + .094), -.014, -.04);
    cap.rotation.z = Math.PI / 2;
    const eye = box(head, glow, side * .159, .004, .435, index % 3 === 1 ? .066 : .14, index % 3 === 1 ? .103 : .068, .018, .022);
    if (index % 3 === 2) eye.rotation.z = side * .18;
  }
  box(head, dim, 0, -.104, .433, .16, .017, .012, .007);

  const mastX = index % 2 ? -.26 : .27;
  place(head, new THREE.CylinderGeometry(.03, .04, .21, 10), dark, mastX, .444, -.09);
  place(head, new THREE.SphereGeometry(.066, 12, 10), glow, mastX, .565, -.09);

  if (index === 0) robot.scale.setScalar(1.17);
  return { station, robot, head, halo, dim, selectionRing };
}
