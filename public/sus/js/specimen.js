// The loose specimen: a glowing six-legged creature from the lab. (x, y) is its spot on the floor plan,
// like a player's, with its feet at y + 12. mode: 0 wandering, 1 chasing, 2 feeding, 3 lunging.
function drawSpecimen(g, x, y, facing, t, mode, scale = 1) {
  const chase = mode === 1 || mode === 3, feeding = mode === 2, moving = !feeding;
  const speed = chase ? 18 : 10;
  const bob = moving ? Math.abs(Math.sin(t * speed)) * 1.5 : Math.sin(t * 6) * 1.2;
  g.save();
  g.translate(x, y + 12);
  g.scale(scale * (facing || 1), scale);
  g.fillStyle = 'rgba(0,0,0,0.3)';
  ellipsePath(g, 0, 0, 22, 6); g.fill();
  if (mode === 3) g.scale(1.15, 0.92);

  // Three legs a side, splayed out and scuttling: the far ones first, darker and higher up the body, then
  // the body, then the near ones from its underside.
  const legs = (near, color) => {
    g.strokeStyle = color; g.lineWidth = near ? 2.4 : 2.2; g.lineCap = 'round'; g.lineJoin = 'round';
    for (let i = 0; i < 3; i++) {
      const swing = moving ? Math.sin(t * speed + i * 2.1 + (near ? Math.PI : 0)) * 3.5 : 0;
      const hx = -7 + i * 7, hy = (near ? -8 : -13) - bob, spread = i - 1;
      g.beginPath();
      g.moveTo(hx, hy);
      g.lineTo(hx + spread * 8 + swing, hy - (near ? 4 : 8));
      g.lineTo(hx + spread * 13 + swing * 1.6, near ? 1.5 : -2);
      g.stroke();
    }
  };
  legs(false, '#0f1c15');

  g.translate(0, -bob);
  // abdomen with glowing spots, then the head
  g.fillStyle = '#24503a'; ellipsePath(g, -9, -15, 12.5, 9.5); g.fill();
  g.strokeStyle = INK; g.lineWidth = 2; g.stroke();
  const glow = 0.55 + 0.45 * Math.sin(t * 4);
  g.fillStyle = `rgba(150,255,100,${glow})`;
  for (const [sx, sy, r] of [[-13, -18, 1.8], [-8, -21, 1.4], [-5, -14, 1.6], [-14, -12, 1.2], [-9, -9.5, 1.1]]) { ellipsePath(g, sx, sy, r, r); g.fill(); }
  const dip = feeding ? 3 + Math.abs(Math.sin(t * 10)) * 2 : 0;
  g.save();
  g.translate(0, dip);
  g.fillStyle = '#2f6b4b'; ellipsePath(g, 6, -17, 10, 8.5); g.fill();
  g.strokeStyle = INK; g.lineWidth = 2; g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.12)'; ellipsePath(g, 3, -21, 5, 2.4); g.fill();
  // feelers
  g.strokeStyle = '#2f6b4b'; g.lineWidth = 1.5;
  for (const [ox, w] of [[8, 0], [11, 1.4]]) {
    g.beginPath(); g.moveTo(ox, -24); g.quadraticCurveTo(ox + 6, -31, ox + 11, -30 + Math.sin(t * 5 + w) * 2.5); g.stroke();
  }
  // three glowing eyes
  for (const [ex, ey, r] of [[9.5, -20.5, 1.7], [13, -18.5, 1.4], [6.5, -18.5, 1.3]]) {
    g.fillStyle = 'rgba(220,255,120,0.3)'; ellipsePath(g, ex, ey, r * 2, r * 2); g.fill();
    g.fillStyle = '#eaff7a'; ellipsePath(g, ex, ey, r, r); g.fill();
  }
  // jaws: shut while it wanders, gaping with fangs when it hunts or feeds
  const open = chase ? 1 : feeding ? Math.abs(Math.sin(t * 10)) : 0.15;
  g.fillStyle = '#4a0f1a'; ellipsePath(g, 13.5, -13, 4.2, 1 + 2.4 * open); g.fill();
  if (open > 0.3) {
    g.fillStyle = '#f4f0e0';
    g.beginPath(); g.moveTo(11.5, -14.5); g.lineTo(12.6, -11.5); g.lineTo(13.4, -14.5); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(14.2, -14.5); g.lineTo(15.1, -11.8); g.lineTo(16, -14.2); g.closePath(); g.fill();
    if (chase) { g.fillStyle = 'rgba(160,255,120,0.75)'; ellipsePath(g, 14, -9.5 + (t * 8) % 4, 0.9, 1.4); g.fill(); }
  }
  g.restore();
  g.translate(0, bob);
  legs(true, '#16261d');
  g.restore();
}
