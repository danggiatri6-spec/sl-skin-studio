// Weighted thin-plate-spline photo-to-UV inverse mapping.
// Inputs are correspondence pairs: target UV (u,v) -> source photo pixel (x,y).
// This module does not invent UVs; it only evaluates a smooth inverse warp.
export function solveLinearSystem(A, b) {
      const n = b.length;
      const M = A.map((row, i) => [...row, b[i]]);
      for (let col = 0; col < n; col++) {
        let pivot = col;
        let maxAbs = Math.abs(M[col][col]);
        for (let r = col + 1; r < n; r++) {
          const val = Math.abs(M[r][col]);
          if (val > maxAbs) { maxAbs = val; pivot = r; }
        }
        if (maxAbs < 1e-12) continue;
        if (pivot !== col) {
          const tmp = M[col]; M[col] = M[pivot]; M[pivot] = tmp;
        }
        const diag = M[col][col];
        for (let j = col; j <= n; j++) M[col][j] /= diag;
        for (let r = 0; r < n; r++) {
          if (r === col) continue;
          const factor = M[r][col];
          if (Math.abs(factor) < 1e-12) continue;
          for (let j = col; j <= n; j++) M[r][j] -= factor * M[col][j];
        }
      }
      return M.map(row => row[n]);
    }

export function fitWeightedTPSResidual(pairs, sim, regLambda) {
      const n = pairs.length;
      const dim = n + 3;
      const K = Array.from({ length: dim }, () => new Array(dim).fill(0));
      const bx = new Array(dim).fill(0);
      const by = new Array(dim).fill(0);
      const kernel = r2 => (r2 > 1e-10 ? r2 * Math.log(r2) : 0);

      for (let i = 0; i < n; i++) {
        const pi = pairs[i];
        const rx = pi.x - (sim.a * pi.u - sim.b * pi.v + sim.tx);
        const ry = pi.y - (sim.b * pi.u + sim.a * pi.v + sim.ty);
        bx[i] = rx;
        by[i] = ry;
        for (let j = 0; j < n; j++) {
          if (i === j) {
            K[i][j] = regLambda / Math.max(0.15, pi.w || 1);
          } else {
            const du = pi.u - pairs[j].u;
            const dv = pi.v - pairs[j].v;
            K[i][j] = kernel(du * du + dv * dv);
          }
        }
        K[i][n] = 1; K[i][n + 1] = pi.u; K[i][n + 2] = pi.v;
        K[n][i] = 1; K[n + 1][i] = pi.u; K[n + 2][i] = pi.v;
      }

      const wx = solveLinearSystem(K, bx);
      const wy = solveLinearSystem(K, by);
      return (u, v) => {
        let dx = wx[n] + wx[n + 1] * u + wx[n + 2] * v;
        let dy = wy[n] + wy[n + 1] * u + wy[n + 2] * v;
        for (let i = 0; i < n; i++) {
          const du = u - pairs[i].u;
          const dv = v - pairs[i].v;
          const k = kernel(du * du + dv * dv);
          dx += wx[i] * k;
          dy += wy[i] * k;
        }
        return [dx, dy];
      };
    }
