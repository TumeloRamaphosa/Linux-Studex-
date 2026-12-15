// PixelBots: tiny animated departmental workers drawn on a canvas, one per agent.
// 12x12 sprite, scaled up with crisp pixels. Honors prefers-reduced-motion.
const SPRITE = [
  '....aaaa....',
  '...a....a...',
  '..bbbbbbbb..',
  '..bweebewb..',
  '..bbbbbbbb..',
  '...bbbbbb...',
  '.cbbbbbbbbc.',
  '.cbbddddbbc.',
  '..bbbbbbbb..',
  '...bb..bb...',
  '...bb..bb...',
  '..ccc..ccc..',
];

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (s) => Math.max(0, Math.min(255, Math.round(((n >> s) & 255) * f)));
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

export function mountFloor(canvas, agents) {
  const S = 4, W = 12 * S, gap = 34;
  canvas.width = Math.max(1, agents.length) * (W + gap) + gap;
  canvas.height = 12 * S + 46;
  const ctx = canvas.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let frame = 0, raf;

  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    agents.forEach((a, i) => {
      const x0 = gap + i * (W + gap);
      const bob = still ? 0 : Math.round(Math.sin((frame + i * 9) / 9) * 1.5);
      const typing = !still && Math.floor((frame + i * 5) / 6) % 2 === 0;
      // desk
      ctx.fillStyle = '#26262b';
      ctx.fillRect(x0 - 6, 12 * S + 10, W + 12, 8);
      ctx.fillStyle = '#e8661c';
      ctx.fillRect(x0 + W / 2 - 6, 12 * S + 4, 12, 6); // screen glow
      SPRITE.forEach((row, y) => [...row].forEach((ch, x) => {
        if (ch === '.') return;
        let col = a.color;
        if (ch === 'a') col = shade(a.color, 0.7);
        if (ch === 'c') col = shade(a.color, 0.55);
        if (ch === 'd') col = '#0a0a0b';
        if (ch === 'w') col = '#f5f5f2';
        if (ch === 'e') col = '#0a0a0b';
        let dy = bob;
        if (ch === 'c' && y === 6 && typing) dy += 1;
        ctx.fillStyle = col;
        ctx.fillRect(x0 + x * S, y * S + 2 + dy, S, S);
      }));
      ctx.fillStyle = '#c9c9c4';
      ctx.font = '10px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(a.name.split(' ')[0].slice(0, 9), x0 + W / 2, 12 * S + 34);
    });
    frame++;
    if (!still) raf = requestAnimationFrame(draw);
  }
  draw();
  return () => cancelAnimationFrame(raf);
}
