import { drawSwing } from './swing';
import type { DestinationId } from '@/world/types';

// Coordinates use a common 376 × 212 view of the full paintings. Canvas and
// image share object-fit and object-position even in portrait orientation.
export function roomMotion(canvas: HTMLCanvasElement, room: Exclude<DestinationId, 'home'>, image: HTMLImageElement, impulse: {current: number}) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const c = ctx;
  c.setTransform(canvas.width / 376, 0, 0, canvas.height / 212, 0, 0);

  // All lanterns and fireflies use the same falloff, at different scales.
  const glow = document.createElement('canvas');
  glow.width = glow.height = 256;
  const brush = glow.getContext('2d')!;
  const halo = brush.createRadialGradient(128, 128, 0, 128, 128, 128);
  halo.addColorStop(0, '#fff6bb');
  halo.addColorStop(.25, '#ffb63b99');
  halo.addColorStop(1, '#ff841000');
  brush.fillStyle = halo;
  brush.fillRect(0, 0, 256, 256);

  function light(x: number, y: number, r: number, strength: number) {
    c.globalAlpha = strength;
    c.drawImage(glow, x-r, y-r, r*2, r*2);
  }

  function shaft(x: number, y: number, t: number) {
    c.save();
    c.translate(x, y);
    c.rotate(.69 + .05*Math.sin(.48*t));
    const beam = c.createLinearGradient(0, -29, 0, 29);
    beam.addColorStop(0, '#ffecae00');
    beam.addColorStop(.52, '#ffecae55');
    beam.addColorStop(.62, '#ffecae20');
    beam.addColorStop(.74, '#ffecae44');
    beam.addColorStop(1, '#ffecae00');
    c.fillStyle = beam;
    c.globalAlpha = .58 + .21*Math.sin(.86*t);
    c.fillRect(0, -29, 224, 58);
    c.restore();
  }

  function breeze(t: number, leaves: boolean) {
    for (let i = 0; i < 19; i++) {
      const phase = i*17.1 + t*(.6+i%3*.27);
      const x = (i*137 + t*(3+i%4) + 12*Math.sin(phase)+440)%440 - 30;
      const y = (i*79 + t*(5+i%5))%242 - 15;
      c.save();
      c.translate(x,y);
      c.rotate(phase + Math.sin(phase));
      c.scale(1, Math.cos(phase*1.4));
      c.globalAlpha = .78;
      if (leaves) {
        c.fillStyle = ['#ffcd55','#ba6c21','#c7c856'][i%3];
        c.beginPath();
        c.moveTo(-3,0);
        c.quadraticCurveTo(0,-3,3,0);
        c.quadraticCurveTo(0,3,-3,0);
        c.fill();
      } else {
        c.fillStyle = ['#ff7255','#ffdb6a','#89c7bf','#f9aa68'][i%4];
        c.fillRect(-1.5,-.85,3,1.7);
      }
      c.restore();
    }
  }

  function draw(t: number) {
    c.clearRect(0,0,376,212);
    c.globalAlpha = 1;
    const age = (performance.now() - impulse.current) / 1000;
    switch (room) {
      case 'conversations':
        light(33,43,27,.58 + .12*Math.sin(3*t));
        light(368,41,14,.64 + .1*Math.sin(4*t));
        c.save();
        c.beginPath();
        c.moveTo(183,59); c.lineTo(308,20); c.lineTo(308,145);
        c.lineTo(197,181); c.lineTo(197,133); c.lineTo(183,133); c.closePath();
        c.clip();
        c.strokeStyle = '#e6f6ff';
        c.lineWidth = .48;
        for (let i=0; i<156; i++) {
          const y = (i*83.8 + t*(72+i%7*10))%205;
          const x = 183 + (i*47.6)%150 - y*.12;
          c.globalAlpha = .35 + .14*(i%4);
          c.beginPath(); c.moveTo(x,y); c.lineTo(x-1,y+8); c.stroke();
        }
        c.restore();
        break;
      case 'calls':
        light(115,100,42,.48 + .14*Math.sin(.74*t));
        for (let i=0; i<6; i++) {
          const x = (t*12 + 112)%340 - i*8;
          const y = 50 + Math.sin(.65*t+i)*3 + Math.abs(i-2)*4;
          if (x<88 || x>320) continue;
          c.globalAlpha = Math.min(1,(x-88)/20,(320-x)/22);
          const flap = Math.sin(5*t+i)*1.4;
          c.strokeStyle = '#412619'; c.lineWidth = .55;
          c.beginPath(); c.moveTo(x-2.3,y+flap);
          c.quadraticCurveTo(x-1,y-1,x,y);
          c.quadraticCurveTo(x+1,y-1,x+2.3,y+flap); c.stroke();
        }
        break;
      case 'memories':
        shaft(21,34,t);
        light(216,24,23,.5+.16*Math.sin(2*t));
        light(165,109,31,.32+.22*Math.sin(t));
        break;
      case 'activities':
        light(200,32,28,.52+.2*Math.cos(t*1.7));
        breeze(t,false);
        break;
      case 'family':
        drawSwing(c, image, age);
        light(157,114,34,.53+.19*Math.sin(.95*t));
        breeze(t,true);
        break;
      case 'together':
        [[37,70],[324,54],[306,65],[336,79],[46,184],[97,164],[148,155],[277,129],[329,125],[343,191],[180,128],[224,126]].forEach(([x,y],i) =>
          light(x,y, i<4 ? 16 : 11,.61+.19*Math.sin(t*3.3+i)+.13*Math.cos(t*7+i*4)));
        for (let i=0; i<20; i++) {
          const phase = t*.75+i*2.4;
          light(24+i*17+6*Math.cos(phase),110+i*47%88+7*Math.sin(phase),2.4,.5+.48*Math.sin(phase*2));
        }
        break;
      case 'ai-companion': {
        light(325,51,17,.48+.21*Math.cos(2*t));
        const f = age < 8 ? age : (t+1)%8;
        if (f<1.6) {
          const x = 264 - 91*f, y = 7 + 48*f;
          const trail = c.createLinearGradient(x,y,x+35,y-18);
          trail.addColorStop(0,'#fff9dc'); trail.addColorStop(1,'#9acbff00');
          c.globalAlpha = Math.sin(Math.PI*f/1.6);
          c.strokeStyle = trail; c.lineWidth = .55;
          c.beginPath(); c.moveTo(x,y); c.lineTo(x+35,y-18); c.stroke();
          light(x,y,2.1,c.globalAlpha);
        }
        break;
      }
      case 'settings':
        shaft(38,45,t);
        c.save();
        c.translate(326.6,34.6);
        c.rotate(Math.floor(Date.now()/1000)%60*Math.PI/30);
        c.strokeStyle = '#642110'; c.lineWidth = .68;
        c.beginPath(); c.moveTo(0,3); c.lineTo(0,-17); c.stroke();
        c.restore();
        light(80,58,15,.42+.16*Math.sin(3*t));
        break;
    }
  }
  return { draw, dispose() { c.clearRect(0,0,376,212); } };
}
