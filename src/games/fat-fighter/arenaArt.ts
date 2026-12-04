import * as THREE from 'three';

function paintedTexture(width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext('2d')!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function gymBackdrop(): THREE.CanvasTexture {
  return paintedTexture(2048, 896, (ctx) => {
    const wall = ctx.createLinearGradient(0, 0, 0, 896);
    wall.addColorStop(0, '#121522');
    wall.addColorStop(0.44, '#252232');
    wall.addColorStop(1, '#171b28');
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, 2048, 896);

    // Ribbed walls and pools of colored light beyond the ropes.
    for (const [x, color] of [[495, '#276c6a'], [1553, '#8c4537']] as const) {
      const light = ctx.createRadialGradient(x, 345, 20, x, 345, 550);
      light.addColorStop(0, color);
      light.addColorStop(1, '#00000000');
      ctx.fillStyle = light;
      ctx.fillRect(0, 0, 2048, 896);
    }
    for (let x = 24; x < 2048; x += 95) {
      ctx.fillStyle = '#11172260';
      ctx.fillRect(x, 0, 19, 896);
      ctx.fillStyle = '#ad9ca31c';
      ctx.fillRect(x + 19, 0, 2, 896);
    }
    for (const y of [116, 426, 488, 730]) {
      ctx.fillStyle = '#10141ede';
      ctx.fillRect(0, y, 2048, 13);
      ctx.fillStyle = '#b3adc025';
      ctx.fillRect(0, y, 2048, 2);
    }

    const colors = ['#384f60', '#765044', '#465773', '#514558', '#43615b', '#805f47'];
    const faces = ['#835948', '#ac7358', '#735357', '#656589'];
    for (let row = 0; row < 3; row++) {
      const base = 564 + row * 96;
      ctx.fillStyle = '#121b29';
      ctx.fillRect(0, base + 43, 2048, 6);
      for (let seat = 0; seat < 34; seat++) {
        const x = seat * 63 + (row % 2) * 29 - 38;
        const seed = seat * 19 + row * 31;
        const y = base + Math.sin(seed) * 12;
        ctx.fillStyle = colors[(seed * 5) % colors.length];
        ctx.beginPath();
        ctx.roundRect(x - 19, y + 11, 40, 48, 15);
        ctx.fill();
        ctx.fillStyle = faces[seed % faces.length];
        ctx.beginPath();
        ctx.ellipse(x, y, 15 + seed % 4, 19, -0.08, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#232538';
        ctx.beginPath();
        ctx.ellipse(x - 1, y - 12, 17, 9, -0.12, Math.PI, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#242438a6';
        ctx.fillRect(x - 7, y - 2, 3, 4);
        ctx.fillRect(x + 4, y - 2, 3, 4);
        if (seed % 7 === 0) {
          ctx.strokeStyle = colors[(seed + 3) % colors.length];
          ctx.lineWidth = 8;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(x + 13, y + 36);
          ctx.lineTo(x + 29, y + 16);
          ctx.lineTo(x + 33, y - 9);
          ctx.stroke();
        }
      }
      ctx.fillStyle = '#333b4f';
      ctx.fillRect(0, base + 51, 2048, 4);
    }

    ctx.textAlign = 'center';
    for (const [x, base, ink, icon, label] of [
      [474, '#16494b', '#a5e1c7', '◆', '珍珠加满'],
      [1574, '#703b39', '#ffbe88', '✦', '加餐加练']
    ] as const) {
      ctx.fillStyle = '#161926';
      ctx.fillRect(x - 106, 194, 212, 200);
      ctx.fillStyle = base;
      ctx.fillRect(x - 100, 200, 200, 188);
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2;
      ctx.strokeRect(x - 85, 215, 170, 158);
      ctx.fillStyle = ink;
      ctx.font = 'bold 68px "Microsoft YaHei", sans-serif';
      ctx.fillText(icon, x, 308);
      ctx.font = 'bold 28px "Microsoft YaHei", sans-serif';
      ctx.fillText(label, x, 350);
    }

    ctx.fillStyle = '#151a27';
    ctx.beginPath();
    ctx.roundRect(673, 170, 702, 228, 34);
    ctx.fill();
    ctx.strokeStyle = '#643d38';
    ctx.lineWidth = 18;
    ctx.stroke();
    ctx.shadowBlur = 25;
    ctx.shadowColor = '#ff8e52';
    ctx.strokeStyle = '#ffab67';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.font = '900 94px "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#fff1c6';
    ctx.fillText('宵夜拳馆', 1024, 298);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#8de0d0';
    ctx.font = 'bold 25px system-ui, sans-serif';
    ctx.fillText('LAST BITE BOXING CLUB', 1024, 351);

    for (const side of [-1, 1]) {
      for (let i = 0; i < 11; i++) {
        const x = 1024 + side * (369 + i * 60);
        const y = 405 + Math.sin(i * 0.32) * 21 - i * 1.8;
        ctx.shadowColor = side === -1 ? '#61ded0' : '#ff9a60';
        ctx.shadowBlur = 16;
        ctx.fillStyle = side === -1 ? '#b4eee1' : '#ffd39c';
        ctx.beginPath();
        ctx.arc(x, y, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });
}

export function ringCanvas(): THREE.CanvasTexture {
  return paintedTexture(1536, 864, (ctx) => {
    const fill = ctx.createRadialGradient(768, 432, 90, 768, 432, 760);
    fill.addColorStop(0, '#465268');
    fill.addColorStop(1, '#202c43');
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, 1536, 864);
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#a5bdc617';
    for (let y = 12; y < 864; y += 9) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(1536, y);
      ctx.stroke();
    }
    for (const [x, color] of [[72, '#438a88'], [1464, '#a55d4a']] as const) {
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.35;
      ctx.beginPath();
      ctx.moveTo(x, 60);
      ctx.lineTo(x + (x < 768 ? 165 : -165), 432);
      ctx.lineTo(x, 804);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#b6d1d391';
    ctx.lineWidth = 3;
    ctx.strokeRect(64, 54, 1408, 756);
    ctx.strokeStyle = '#b6d1d34d';
    ctx.strokeRect(80, 70, 1376, 724);
    ctx.translate(768, 450);
    ctx.save();
    ctx.scale(0.74, 1);
    ctx.beginPath();
    ctx.arc(0, 0, 160, 0, 2 * Math.PI);
    ctx.setLineDash([14, 6]);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#c4dcda64';
    ctx.font = '900 64px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('宵', 0, 22);
    ctx.font = '800 21px system-ui, sans-serif';
    ctx.fillText('BOXING CLUB', 0, 67);
  });
}
