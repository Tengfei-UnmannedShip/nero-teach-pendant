/**
 * NERO 离线正运动学。输入 J1~J7（度），输出 [X,Y,Z,Rx,Ry,Rz]（毫米、度）。
 * 仅计算名义几何模型，不包含标定补偿、反解、碰撞检测或任何硬件控制。
 * 参数依据：AgileX pyAgxArm/pyAgxArm/api/constants.py 的 NERO MDH 数据，
 * 及项目提供的法兰至夹爪 TCP 变换。角度区间为课堂练习设定，非设备实时限位。
 */
(() => {
  'use strict';
  const rad = Math.PI / 180;
  const freezeRows = (rows) => Object.freeze(rows.map((row) => Object.freeze(row)));
  const limits = freezeRows([
    [-155, 155],
    [-100, 100],
    [-158, 158],
    [-58, 123],
    [-158, 158],
    [-42, 50],
    [-90, 90],
  ]);
  // Craig 修正 DH，每行 [d (mm), a (mm), alpha (°), theta_offset (°)]。
  const mdh = [
    [138, 0, 0, 0],
    [0, 0, 90, 180],
    [310, 0, 90, 180],
    [0, 0, 90, 180],
    [270.01, 0, 90, 90],
    [0, 0, 90, 90],
    [23.5, 0, 90, 0],
  ];
  // 齐次变换用 3 × 4 存储，省略恒为 [0,0,0,1] 的最后一行。
  const flangeToTcp = [
    [0, 0, 1, 175],
    [-1, 0, 0, 0],
    [0, -1, 0, -23.5],
  ]; // 平移 [175,0,-23.5]，Rz(-90°) Ry(0°) Rx(-90°)。
  function compose(A, B) {
    return A.map((row) =>
      [0, 1, 2, 3].map(
        (j) => row[0] * B[0][j] + row[1] * B[1][j] + row[2] * B[2][j] + (j === 3 ? row[3] : 0),
      ),
    );
  }
  function fk(q, tool = true) {
    if (!Array.isArray(q) || q.length !== 7 || !mdh.every((_, i) => Number.isFinite(q[i]))) {
      throw new TypeError('正运动学需要七个有效关节角（度）');
    }
    let T = [
      [1, 0, 0, 0],
      [0, 1, 0, 0],
      [0, 0, 1, 0],
    ];
    for (let i = 0; i < mdh.length; i++) {
      const [d, a, alpha, offset] = mdh[i];
      const c = Math.cos((q[i] + offset) * rad),
        s = Math.sin((q[i] + offset) * rad);
      const u = Math.cos(alpha * rad),
        v = Math.sin(alpha * rad);
      T = compose(T, [
        [c, -s, 0, a],
        [u * s, u * c, -v, -v * d],
        [v * s, v * c, u, u * d],
      ]);
    }
    if (tool) T = compose(T, flangeToTcp);
    // R = Rz Ry Rx。俯仰角为 ±90° 时选取 Rz=0 的等价表示。
    const [x, y, z] = T;
    const cp = Math.hypot(x[0], y[0]);
    const rx = cp < 1e-10 ? Math.atan2(-y[2], y[1]) : Math.atan2(z[1], z[2]);
    const ry = Math.atan2(-z[0], cp);
    const rz = cp < 1e-10 ? 0 : Math.atan2(y[0], x[0]);
    return [x[3], y[3], z[3], rx / rad, ry / rad, rz / rad].map((n) => (Math.abs(n) < 1e-9 ? 0 : n));
  }
  // 五个虚拟示教点，仅供离线实验。取、放点约为 (-350, ±120, 20) mm。
  const demo = freezeRows([
    [7.4, -19.1, -8.1, 105.7, -2.5, -0.7, 70.2],
    [20.6, 25, -1.7, 92.3, 9.2, 17.9, 61.5],
    [20.1, 36.1, -1, 99.7, 14.5, 14.3, 42.6],
    [-9.9, 25.1, -11.8, 92.8, -5.9, -19.1, 60.5],
    [-10.1, 36.4, -11.7, 100.1, -9.7, -16.9, 41.4],
  ]);
  globalThis.NeroKin = Object.freeze({ limits, fk, demo });
})();
