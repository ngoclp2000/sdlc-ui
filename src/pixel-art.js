import { officeSize, zones } from './workspace.js';

const ink = '#161621';
const edge = '#292333';
const accents = { read: '#79ccc1', edit: '#bf9be8', terminal: '#eeb278', sync: '#e1ca73', standby: '#df8f85' };
const bookColors = ['#e0ac69', '#7cae9e', '#af83c3', '#cd7b74', '#7eabc0', '#afb378', '#d6ad95'];

function drawing(context) {
  return (color, x, y, width, height) => {
    context.fillStyle = color;
    context.fillRect(x, y, width, height);
  };
}

function plant(rect, x, y, tall = false) {
  const top = tall ? y - 6 : y;
  rect('#291f29', x, y + 13, 17, 3);
  rect('#774d5b', x + 3, y + 7, 10, 7);
  rect('#b77068', x + 3, y + 7, 8, 3);
  rect('#224742', x + 7, top, 3, y + 8 - top);
  rect('#407763', x + 2, top + 2, 6, 4);
  rect('#559478', x + 9, top + 3, 6, 4);
  rect('#80ae85', x + 7, top, 4, 3);
  rect('#345c52', x + 1, y + 4, 5, 3);
}

function windowBay(rect, x, y, width, seed) {
  rect('#3a3346', x - 2, y - 1, width + 4, 29);
  rect('#171923', x, y, width, 25);
  rect('#28374a', x + 2, y + 2, width - 4, 20);
  rect('#35495c', x + 2, y + 2, width - 4, 5);
  for (let column = 3; column < width - 5; column += 9) {
    const height = 5 + (column * 5 + seed) % 12;
    rect('#202d3f', x + column, y + 22 - height, 7, height);
    if ((column + seed) % 3) rect('#9c896f', x + column + 2, y + 25 - height, 1, 2);
  }
  rect('#463d50', x + Math.floor(width / 2), y, 2, 24);
  rect('#776073', x - 3, y + 24, width + 6, 2);
  rect('#3d3245', x - 3, y + 26, width + 6, 2);
}

function floor(rect, x, y, width, height, dark, light, shade) {
  rect(dark, x, y, width, height);
  for (let row = 0; row < height; row += 8) {
    rect(shade, x, y + row, width, 1);
    for (let column = 0; column < width; column += 28) {
      const seam = column + (row % 16 ? 12 : 0);
      if (seam >= width) continue;
      rect(shade, x + seam, y + row, 1, Math.min(8, height - row));
      rect(light, x + seam + 2, y + row + 2, Math.min(13, Math.max(0, width - seam - 2)), 1);
    }
  }
}

function room(rect, zone, dark, light, shade) {
  const { bounds, door } = zones[zone];
  const [x, y, width, height] = bounds;
  const upper = zone === 'read' || zone === 'edit' || zone === 'terminal';
  const wall = upper ? 49 : 27;
  rect('#171620', x + 3, y + 6, width + 1, height + 2);
  rect(edge, x - 2, y - 3, width + 4, height + 4);
  floor(rect, x + 2, y + wall - 2, width - 4, height - wall + 1, dark, light, shade);
  rect('#4d4355', x, y, width, wall - 2);
  rect('#59495b', x, y, width, 12);
  rect('#392f42', x, y + wall - 5, width, 4);
  rect('#796476', x, y, width, 2);
  rect('#332b3b', x, y + 2, 3, height - 2);
  rect('#332b3b', x + width - 3, y + 2, 3, height - 2);
  if (upper) {
    rect('#302839', x, y + height - 6, width, 6);
    rect('#655362', x, y + height - 6, width, 2);
    rect(dark, door[0] - 17, y + height - 7, 34, 8);
    rect(light, door[0] - 16, y + height - 4, 32, 2);
  } else {
    rect('#292334', x, y + height - 4, width, 5);
    rect('#655362', x, y + height - 4, width, 1);
    rect('#262532', door[0] - 16, y, 32, wall);
    rect('#ab795c', door[0] - 18, y, 36, 2);
    rect('#725264', door[0] - 18, y, 3, wall);
    rect('#725264', door[0] + 15, y, 3, wall);
  }
}

function monitor(rect, x, y, color, wide = false) {
  const width = wide ? 26 : 21;
  rect(ink, x, y, width, 15);
  rect('#55485e', x + 1, y, width - 2, 2);
  rect('#243140', x + 2, y + 2, width - 4, 9);
  rect('#496578', x + 3, y + 3, width - 6, 1);
  rect(color, x + 4, y + 5, width - 12, 1);
  rect(color, x + 4, y + 8, 6, 1);
  rect('#aaac88', x + width - 4, y + 12, 1, 1);
  rect('#1c1b25', x + 10, y + 14, 3, 4);
  rect('#403043', x + 7, y + 17, 9, 2);
}

function deskLamp(rect, x, y) {
  rect('#684b56', x - 1, y + 11, 11, 2);
  rect('#ad7460', x + 4, y + 2, 2, 10);
  rect('#b98062', x + 1, y, 8, 2);
  rect('#f7cb8a', x, y + 2, 10, 2);
  rect('#ffdd9e', x + 2, y + 3, 6, 1);
}

function desk(rect, x, y, color, variation) {
  rect('#231e2c', x - 22, y + 8, 49, 20);
  rect('#4b3440', x - 21, y + 18, 4, 10);
  rect('#4b3440', x + 18, y + 18, 4, 10);
  rect('#a2675d', x - 23, y, 46, 18);
  rect('#c4886a', x - 23, y, 46, 3);
  rect('#6e4950', x - 23, y + 15, 46, 6);
  rect('#463244', x - 23, y + 20, 46, 2);
  rect('#483b51', x - 10, y + 28, 21, 17);
  rect('#655468', x - 9, y + 29, 19, 12);
  rect('#826a78', x - 8, y + 40, 17, 3);
  monitor(rect, x - 13, y - 6, color, variation === 1);
  rect('#413646', x - 11, y + 14, 21, 2);
  rect('#caad9c', x - 10, y + 13, 18, 1);
  if (variation === 0) plant(rect, x + 9, y - 7);
  else if (variation === 1) deskLamp(rect, x + 12, y - 5);
  else {
    rect('#e3b79a', x + 12, y + 6, 7, 6);
    rect(color, x + 12, y + 6, 2, 6);
    rect('#774c58', x + 13, y + 8, 4, 1);
  }
}

function bookcase(rect, x, y) {
  rect('#372c3e', x, y, 32, 26);
  rect('#b37763', x, y, 32, 3);
  rect('#86565b', x, y + 3, 3, 22);
  rect('#86565b', x + 29, y + 3, 3, 22);
  [5, 9, 13, 18, 22].forEach((shift, index) => {
    rect(bookColors[index], x + shift, y + 11 - index % 3, 3, 7 + index % 3);
    rect(bookColors[(index + 3) % bookColors.length], x + shift, y + 20, 3, 3);
  });
  rect('#a76861', x, y + 17, 32, 2);
  rect('#875760', x, y + 24, 32, 2);
}

function lounge(rect) {
  room(rect, 'standby', '#463748', '#4b3b4d', '#3b3042');
  const x = 47;
  rect('#5b4053', x - 8, 272, 134, 71);
  rect('#715165', x - 5, 275, 128, 65);
  rect('#67485e', x - 1, 279, 121, 58);
  rect('#925e72', x - 5, 276, 128, 2);
  rect('#925e72', x - 5, 337, 128, 2);
  rect('#312737', x, 255, 104, 42);
  rect('#a85764', x + 4, 254, 96, 21);
  rect('#c56e74', x + 5, 254, 94, 5);
  rect('#bd646f', x + 4, 267, 96, 22);
  rect('#774251', x + 4, 284, 96, 9);
  rect('#d48685', x + 6, 268, 91, 2);
  rect('#9d5463', x + 51, 269, 2, 15);
  rect('#d17b81', x, 266, 8, 23);
  rect('#d17b81', x + 96, 266, 8, 23);
  rect('#e0ad86', x + 11, 263, 12, 11);
  rect('#b37069', x + 11, 271, 12, 3);
  rect('#98aaa1', x + 78, 261, 12, 12);
  rect('#5f7777', x + 78, 270, 12, 3);
  rect('#332637', x + 21, 314, 60, 18);
  rect('#a76861', x + 22, 309, 58, 14);
  rect('#bd8170', x + 22, 309, 58, 3);
  rect('#744957', x + 22, 322, 58, 6);
  rect('#d8ba9a', x + 44, 313, 7, 5);
  rect('#4f3c4b', x + 46, 314, 3, 2);
  rect('#6d7f76', x + 56, 313, 13, 6);
  rect('#87998d', x + 57, 313, 10, 1);
  bookcase(rect, 33, 230);
  rect('#654956', 180, 250, 66, 35);
  rect('#a67b70', 178, 248, 70, 15);
  rect('#bc9480', 178, 248, 70, 2);
  rect('#7f5d65', 180, 263, 66, 4);
  rect('#906b6d', 205, 269, 1, 12);
  rect('#c19180', 198, 271, 4, 2);
  rect('#c19180', 210, 271, 4, 2);
  rect('#332b3a', 221, 237, 16, 21);
  rect('#9b8990', 222, 238, 14, 10);
  rect('#453945', 223, 248, 8, 5);
  rect('#dfb48e', 225, 251, 5, 4);
  deskLamp(rect, 185, 242);
  plant(rect, 225, 326, true);
}

function meeting(rect) {
  room(rect, 'sync', '#473c45', '#51434b', '#3d343f');
  windowBay(rect, 352, 222, 69, 3);
  windowBay(rect, 427, 222, 68, 7);
  windowBay(rect, 501, 222, 63, 13);
  rect('#54504c', 347, 266, 211, 70);
  rect('#61554d', 350, 269, 205, 64);
  rect('#756453', 353, 272, 199, 58);
  rect('#6a574d', 358, 277, 188, 48);
  zones.sync.seats.forEach(({ x, y }) => {
    rect('#343041', x - 12, y - 12, 24, 16);
    rect('#6f566a', x - 10, y - 11, 20, 13);
    rect('#947481', x - 10, y - 10, 20, 2);
  });
  rect('#382c3d', 368, 266, 163, 45);
  rect('#805456', 365, 267, 162, 43);
  rect('#ae7563', 365, 266, 162, 33);
  rect('#cd9875', 365, 266, 162, 3);
  rect('#925d5b', 365, 298, 162, 5);
  rect('#443342', 380, 304, 4, 12);
  rect('#443342', 507, 304, 4, 12);
  [395, 438, 478].forEach((x, index) => {
    rect('#daaa83', x, 274, 18, 14);
    rect('#513b4a', x + 2, 275, 13, 8);
    rect(accents.sync, x + 4, 276, 8, 1);
    rect('#a77b6e', x + 5, 285, 8, 1);
    rect(index === 1 ? '#94a49b' : '#d79b81', x + 21, 282, 5, 5);
  });
  plant(rect, 566, 310, true);
  plant(rect, 329, 282, true);
  deskLamp(rect, 509, 269);
}

export function drawOffice(context) {
  const rect = drawing(context);
  rect('#1a1923', 0, 0, officeSize.width, officeSize.height);
  rect('#14141d', 12, 16, 602, 350);
  rect('#3a303e', 14, 16, 596, 345);
  rect('#64505e', 16, 18, 592, 1);
  floor(rect, 17, 20, 590, 339, '#302b3a', '#363041', '#272431');
  for (let x = 24; x < 603; x += 19) {
    rect('#68566a', x, 191, 10, 1);
    rect('#51445a', x + 7, 210, 10, 1);
  }
  rect('#43374a', 19, 180, 587, 1);
  rect('#43374a', 19, 217, 587, 1);
  for (const [index, id] of ['read', 'edit', 'terminal'].entries()) {
    const { bounds, seats } = zones[id];
    const [x, y] = bounds;
    room(rect, id, ['#423b47', '#494052', '#4b3a45'][index], ['#514756', '#53485a', '#55434d'][index], '#373040');
    windowBay(rect, x + 10, y + 11, 79, index * 8);
    windowBay(rect, x + 94, y + 11, 80, index * 9 + 2);
    for (const [seat, { x: spot }] of seats.entries()) desk(rect, spot, 102, accents[id], (seat + index) % 3);
    plant(rect, x + 8, 147, true);
    rect('#554654', x + 152, 151, 20, 13);
    rect('#7c5d68', x + 153, 151, 18, 2);
    rect('#6a515e', x + 154, 156, 17, 2);
    rect('#ba9a82', x + 160, 157, 5, 1);
  }
  lounge(rect);
  meeting(rect);
}
