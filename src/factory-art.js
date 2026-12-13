import { drawEmployee } from './pixel-person.js';

const ink = '#131624';
const metal = '#596781';
const light = '#99abc2';
const yellow = '#ffc15e';
const colors = ['#6cdad4', '#a99afa', '#f9b66a', '#79bdff', '#ed90bd', '#badf7c'];
const glyphs = [
  ['1111100','1000110','1010001','1000001','1011101','1000001','1111111'],
  ['0111110','0100010','1110111','0100010','0111110','0001000','0011100'],
  ['1001111','0000000','1001110','0000000','1001111','0000000','1001100'],
  ['0001000','0010100','0100010','1000001','0100010','0010100','0001000'],
  ['0011100','0001000','0001000','0011100','0101010','0111110','1111111'],
  ['0000010','0000010','0001010','0001010','0101010','0101010','1111111'],
];

export function machineType(step, index) {
  const text = [step.skill, step.name, step.output].join(' ').toLowerCase();
  if (/test|kiểm thử/.test(text)) return 4;
  if (/implement|triển khai|code/.test(text)) return 3;
  if (/task|chia việc/.test(text)) return 2;
  if (/plan|kế hoạch/.test(text)) return 1;
  if (/spec|đặc tả|làm rõ/.test(text)) return 0;
  if (/report|báo cáo|bàn giao/.test(text)) return 5;
  return index % colors.length;
}

// A station occupies a fixed pixel grid. The rail and cargo span the whole row in CSS.
export function drawStation(ctx, index, type, status, phase, crew) {
  const active = status === 'running';
  const failed = status === 'failed' || status === 'interrupted';
  const tint = colors[type];
  const lamp = active ? '#d5ff89' : failed ? '#ff816f' : status === 'passed' ? '#5ee1ba' : '#91a4be';
  const rect = (color, x, y, w, h) => { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); };
  const panel = (x, y, w, h, fill) => {
    rect(ink, x, y, w, h);
    rect(fill, x + 1, y + 1, w - 2, h - 2);
    rect('#ffffff35', x + 1, y + 1, w - 2, 1);
    rect('#0d102445', x + 1, y + h - 3, w - 2, 2);
  };
  const offset = Math.floor((ctx.canvas.width - 112) / 2);
  ctx.setTransform(1, 0, 0, 1, offset, 0);
  function wall() {
    rect('#292e43', 0, 0, 112, 96);
    // Tall windows, distant rooftops and riveted steel pillars.
    panel(7, 6, 99, 46, '#465478');
    for (let x = 9; x < 104; x += 8) {
      const n = (x * 11 + index * 13) % 19;
      rect('#343d5d', x, 18 + n, 7, 32 - n);
      for (let y = 21 + n; y < 47; y += 5) rect(y % 3 ? '#536487' : '#b99079', x + 2, y, 2, 2);
    }
    for (const x of [8, 31, 55, 79, 103]) rect('#222739', x, 7, 2, 44);
    rect('#262e43', 8, 26, 96, 2);
    panel(0, 0, 6, 74, '#414b67');
    for (let y = 7; y < 68; y += 12) rect('#8592a9', 2, y, 1, 1);
    for (const [y, color] of [[1,metal],[6,'#ac7552'],[55,metal],[61,'#615478']]) {
      rect(ink, 0, y, 112, 5);
      rect(color, 0, y + 1, 112, 3);
      rect('#ffffff33', 0, y + 1, 112, 1);
      panel(9, y - 1, 5, 7, color);
      panel(96, y - 1, 5, 7, color);
    }
    for (const x of [42,70]) rect(ink, x, 8, 2, 8);
    panel(35, 14, 44, 5, '#67738b');
    rect(active ? '#eeffc1' : '#c1d6eb', 39, 18, 36, 2);
    for (let y = 0; y < 41; y++) rect(active ? '#d2ff8117' : '#88c3ff0c', 38 - (y >> 1), 20 + y, 38 + (y >> 1) * 2, 1);

    rect('#414859', 0, 71, 112, 25);
    rect('#222940', 0, 71, 112, 3);
    for (const y of [75, 83, 93]) {
      rect('#31354a', 0, y, 112, 1);
      for (let x = y % 5; x < 112; x += 28) rect('#32394c', x, y + 1, 1, 7);
    }
  }
  wall();
  // Extend the building on short lines without stretching the worker or the machine.
  for (let distance = 112; distance < Math.ceil((ctx.canvas.width + 112) / 2); distance += 112) {
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(side * distance, 0);
      wall();
      for (const x of [12, 45, 79]) {
        panel(x, 48, 23, 32, metal);
        panel(x + 3, 52, 17, 9, '#232a40');
        for (const y of [66, 69, 72]) rect('#30374b', x + 4, y, 15, 1);
        rect(x === 45 ? yellow : '#71baa8', x + 6, 55, 4, 3);
      }
      ctx.restore();
    }
  }
  rect('#212437', 13, 82, 87, 4);
  // Console with a different readout for each type of work.
  panel(31, 49, 49, 34, '#596782');
  panel(33, 64, 16, 17, '#30364b');
  for (let y = 67; y <= 76; y += 3) rect(metal, 36, y, 10, 1);
  panel(51, 66, 26, 14, '#343c52');
  for (let x = 55; x < 74; x += 4) rect(x % 3 ? tint : metal, x, 69, 2, 2);
  rect(ink, 54, 74, 20, 3);
  rect(lamp, 54, 74, active ? 4 + (phase % 5) * 4 : status === 'passed' ? 20 : 3, 2);
  panel(30, 31, 50, 31, tint);
  panel(33, 34, 44, 24, '#152135');
  rect(tint + '24', 35, 36, 18, 19);
  glyphs[type].forEach((row, y) => [...row].forEach((cell, x) => {
    if (cell === '1') rect(tint, 37 + 2 * x, 38 + 2 * y, 2, 2);
  }));
  for (let y = 0; y < 5; y++) {
    const width = 5 + (y * 7 + type + (active ? phase : 0)) % 12;
    rect(y === 0 ? tint : '#6782a0', 56, 38 + y * 3, width, 1);
  }
  rect(lamp, 56, 53, 3, 1);
  if (active) rect('#f4ffd195', 34, 36 + (phase * 3 % 20), 42, 1);
  panel(28, 59, 54, 6, metal);
  rect(light, 37, 60, 21, 2);
  rect(lamp, 72, 61, 5, 2);
  rect(ink, 69, 26, 3, 5);
  panel(66, 23, 9, 6, lamp);
  if (active && phase % 3) rect('#cbff8030', 63, 20, 15, 11);

  if (type === 0 || type === 2) {
    // Document feeder and paper tray.
    panel(83, 47, 22, 36, metal);
    const feed = active ? phase % 8 : 4;
    panel(86, 31 - feed, 16, 22 + feed, '#dadfe7');
    for (let i = 0; i < 4; i++) rect('#778397', 89, 35 - feed + 3 * i, 8 - i % 3, 1);
    panel(82, 48, 24, 11, light);
    rect(ink, 85, 51, 18, 3);
    rect(tint, 87, 56, 4, 1);
    panel(86, 63, 16, 14, '#30364b');
    rect('#dadee8', 88, 65, 12, 3 + feed);
  } else if (type === 4 || type === 5) {
    // Test tubes double as a status display.
    panel(83, 65, 24, 18, metal);
    for (let i = 0; i < 2; i++) {
      const x = 83 + 13 * i;
      panel(x, 35 + i * 6, 11, 33 - i * 6, '#23334f');
      panel(x, 32 + i * 6, 11, 6, light);
      const fill = (active ? (phase + 3 * i) % 7 : 3) + 12 - i * 5;
      rect(i ? '#8dd5ed' : tint, x + 2, 65 - fill, 7, fill);
      rect('#ffffff85', x + 3, 40 + i * 6, 1, 22 - i * 6);
      rect('#ffffff95', x + 6, 61 - (phase % 5), 2, 2);
      rect(lamp, x + 3, 73, 5, 2);
    }
  } else {
    // Articulated pick-and-place arm.
    const joint = (x, y) => {
      panel(x - 4, y - 4, 9, 9, '#c88337');
      panel(x - 2, y - 2, 5, 5, metal);
    };
    const beam = (x, y, endX, endY) => {
      const length = Math.max(Math.abs(x - endX), Math.abs(y - endY));
      for (const size of [4, 2]) for (let i = 0; i <= length; i++) {
        rect(size === 4 ? ink : yellow, Math.round(x + (endX - x) * i / length) - size,
          Math.round(y + (endY - y) * i / length) - size, size * 2 + 1, size * 2 + 1);
      }
    };
    const lift = active ? [0,2,5,8,9,8,5,2][phase % 8] : 0;
    const reach = 79 - Math.floor(lift / 2);
    panel(85, 72, 21, 11, metal);
    for (let x = 87; x < 102; x += 5) rect(yellow, x, 74, 2, 4);
    beam(95, 69, 99, 43 + lift);
    beam(99, 43 + lift, reach, 34 + lift);
    joint(95, 69); joint(99, 43 + lift); joint(reach, 34 + lift);
    rect(ink, reach - 2, 38 + lift, 5, 5);
    rect(light, reach - 4, 42 + lift, 9, 2);
    for (const x of [-4,3]) rect(light, reach + x, 44 + lift, 2, 4);
    if (active && lift > 5) {
      rect('#fffab0', reach, 50 + lift, 2, 3);
      rect(yellow, reach + 4, 52 + lift, 2, 1);
    }
  }
  panel(9, 68, 15, 14, '#ad704a');
  rect('#fed28c', 15, 69, 3, 7);
  // The machine belongs to the step. Only Claude's transcript can put people here.
  if (!crew?.agents?.length) return;
  const { agents, selectedAgent } = crew;
  const capacity = Math.min(8, Math.floor((ctx.canvas.width - 4) / 26));
  const priority = (agent) => agent.id === 'claude' ? 0 : agent.id === selectedAgent ? 1 :
    agent.status === 'active' ? 2 : agent.status === 'error' ? 3 : 4;
  const workers = agents.length <= capacity ? agents :
    [...agents].sort((a, b) => priority(a) - priority(b)).slice(0, capacity).sort((a, b) => a.index - b.index);
  workers.forEach((agent, slot) => {
    const x = workers.length === 1 ? 25 : Math.round(56 + (slot - (workers.length - 1) / 2) * 26);
    const frame = active ? phase + agent.index * 3 : 0;
    drawEmployee(ctx, { x, y: 85, route: [], agent }, frame, agent.id === selectedAgent);
  });
}
