// Trace the ropes and seat in the original 1672 × 941 garden painting.
// The two suspension points form a parallelogram, keeping the seat level.
const ropes = [
  [388, 264, 363, 679], [391, 264, 395, 679],
  [497, 252, 481, 677], [499, 252, 513, 677],
];

export function drawSwing(c: CanvasRenderingContext2D, image: HTMLImageElement, age: number) {
  if (age < 0 || age > 6) return;
  const angle = .167 * Math.sin(3.8 * age) * Math.exp(-.68 * age);
  const dx = Math.sin(angle) * 417;
  const dy = (Math.cos(angle) - 1) * 417;
  c.save();
  c.scale(376/1672, 212/941);
  // Fill the small areas revealed by the moving ropes with adjacent foliage.
  for (const [x,y,end,bottom] of ropes) {
    c.save();
    c.beginPath();
    c.moveTo(x-8,y); c.lineTo(x+8,y); c.lineTo(end+10,bottom); c.lineTo(end-10,bottom);
    c.closePath(); c.clip();
    c.drawImage(image, x < 390 || x === 497 ? 51 : -49, 0);
    c.restore();
  }
  c.drawImage(image, 538,672,194,40, 342,672,194,40);
  for (const [x,y,end,bottom] of ropes) {
    c.save();
    const length = bottom-y;
    c.translate(x,y);
    c.transform(1,0,dx/length,1+dy/length,0,0);
    c.translate(-x,-y);
    c.beginPath();
    c.moveTo(x-5,y); c.lineTo(x+5,y); c.lineTo(end+5,bottom); c.lineTo(end-5,bottom);
    c.closePath(); c.clip();
    c.drawImage(image,0,0);
    c.restore();
  }
  c.translate(dx,dy);
  c.beginPath();
  c.moveTo(344,678); c.lineTo(532,674); c.lineTo(532,690);
  c.lineTo(519,693); c.lineTo(519,704); c.lineTo(503,704);
  c.lineTo(501,695); c.lineTo(404,699); c.lineTo(402,710);
  c.lineTo(381,710); c.lineTo(380,700); c.lineTo(351,706);
  c.lineTo(344,693); c.closePath(); c.clip();
  c.drawImage(image,0,0);
  c.restore();
}
