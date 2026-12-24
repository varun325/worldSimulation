export function spark(canvas: HTMLCanvasElement, data: number[], color: string) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth || 64, h = canvas.clientHeight || 20;
  if (canvas.width !== w * dpr) { canvas.width = w * dpr; canvas.height = h * dpr; }
  const g = canvas.getContext('2d')!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  if (data.length < 2) return;
  const lo = Math.min(...data), hi = Math.max(...data), mid = (lo + hi) / 2;
  const span = Math.max(hi - lo, Math.abs(mid) * 0.04, 1e-6); // near-flat series stay flat
  const min = mid - span / 2;
  const pts = data.map((v, i) => [(i / (data.length - 1)) * (w - 2) + 1, h - 2 - ((v - min) / span) * (h - 4)] as const);
  g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.lineTo(w - 1, h); g.lineTo(1, h); g.closePath(); g.fillStyle = color + '1F'; g.fill();
  g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.strokeStyle = color; g.lineWidth = 1.5; g.lineJoin = 'round'; g.stroke();
  const [lx, ly] = pts[pts.length - 1]; g.beginPath(); g.arc(lx, ly, 2, 0, 7); g.fillStyle = color; g.fill();
}
