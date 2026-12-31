/**
 * Box around some of the points of a mesh: the smallest x, y, z and the largest x, y, z. The camera and the shadow map
 * leave out what they cannot see, and they trust this box. Never guess it from the square of a chunk: a long building,
 * a quay or a road can reach far over the border, and it would vanish as soon as the square is out of the picture.
 */
export function boxOf(points: ArrayLike<number>, from = 0, to = points.length / 3): number[] {
  const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let k = from; k < to; k++) {
    for (let a = 0; a < 3; a++) {
      const v = points[k * 3 + a]!;
      if (v < box[a]!) box[a] = v;
      if (v > box[a + 3]!) box[a + 3] = v;
    }
  }
  return box;
}
