import React, { useEffect, useRef } from 'react';
import { drawEmployee } from './pixel-person';

// The same employees as in the pixel office, at a small workstation by the window.
export default function WorkshopScene() {
  const canvas = useRef(null);
  useEffect(() => {
    const c = canvas.current.getContext('2d');
    const rect = (x, y, w, h, color) => { c.fillStyle = color; c.fillRect(x, y, w, h); };
    const ink = '#101521';
    const green = '#c7f489';
    const sky = c.createLinearGradient(0, 0, 0, 62);
    sky.addColorStop(0, '#202943'); sky.addColorStop(1, '#9f819d');
    rect(0, 0, 240, 62, sky);
    for (let i = 0; i < 32; i++) rect(i * 37 % 240, i * 19 % 29, 1, 1, '#a2a3ce');
    rect(182, 9, 8, 10, '#ffe4b8'); rect(181, 10, 10, 8, '#ffe4b8'); rect(185, 8, 7, 8, '#394060');
    for (let i = 0; i < 20; i++) {
      const x = i * 13, y = 23 + i * 31 % 21;
      rect(x, y, 12, 62 - y, i % 2 ? '#383f5d' : '#474761');
      for (let j = 0; j < 6; j++) rect(x + 2 + j * 3 % 9, y + 3 + Math.floor(j / 3) * 4, 2, 2, (i + j) % 3 ? '#626581' : '#edbd8f');
    }
    for (const x of [0,44,99,152,205,238]) rect(x,0,3,62,'#212b41');
    rect(0, 30, 240, 2, '#212b41');
    rect(0, 57, 240, 39, '#272a3a'); rect(0, 57, 240, 3, '#515064');
    for (let i = 0; i < 4; i++) rect(0, 71 + i * 7, 240, 1, '#313346');
    for (const x of [21,119]) {
      rect(x+4, 60, 6, 22, ink); rect(x+73, 60, 6, 22, ink);
      rect(x, 60, 83, 6, ink); rect(x,60,83,3,'#c38c73');
      rect(x+42,51,4,9,ink); rect(x+34,58,20,2,ink);
      rect(x+21,26,47,29,ink); rect(x+23,28,43,24,'#1c2e40');
      rect(x+23,28,43,3,'#425165');
      for (let j=0;j<5;j++) rect(x+26+j%3*3,33+j*4, 8+(j*7+x)%18,2,[green,'#98bdf7','#c9a1f9'][j%3]);
      rect(x+11,53,6,7,'#f2cc90'); rect(x+9,54,2,4,'#d18a68');
      drawEmployee(c, {x:x+39,y:82,route:[],agent:{index:x === 21 ? 0 : 1,status:'active',work:{working:true,zone:'read'}}},x===21?0:2,false);
    }
    for (const x of [9,216]) {
      rect(x,66,13,14,'#be846e');rect(x-1,65,15,4,'#efb78c');
      for (const [dx,dy] of [[1,48],[7,39],[10,50],[-2,54]]) {
        rect(x+dx,dy,4,65-dy,'#4e876e');rect(x+dx,dy,5,5,'#9bc887');
      }
    }
    for (const x of [31,128]) {
      rect(x+20,0,2,9,ink);rect(x,9,42,3,ink);rect(x+2,12,38,2,'#ffe1ab');
    }
  }, []);
  return <canvas className="launch-scene" aria-hidden="true" ref={canvas} width="240" height="96"/>;
}
