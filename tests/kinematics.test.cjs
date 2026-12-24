const test = require('node:test');
const assert = require('node:assert/strict');
require('../src/kinematics.js');
const { fk, demo, limits } = globalThis.NeroKin;

function close(a, b, tol = 1e-5) {
  assert.equal(a.length, b.length);
  for (let i = 0; i < a.length; i++) {
    assert.ok(Math.abs(a[i] - b[i]) < tol, '分量 ' + i + ' 偏差过大 ' + a[i] + ' / ' + b[i]);
  }
}

test('零姿态 TCP 与法兰，含俯仰角奇异情形', () => {
  close(fk(Array(7).fill(0)), [0, 0, 893.01, 0, 0, 0]);
  close(fk(Array(7).fill(0), false), [0, -23.5, 718.01, 90, -90, 0]);
});

test('P1 对照独立数值计算的 TCP 和法兰结果', () => {
  close(fk(demo[0]), [-237.419307, 14.327418, 285.036171, -179.883517, -23.021154, -179.746703]);
  close(fk(demo[0], false), [-168.861699, -8.513897, 446.142901, -89.725867, 66.978567, -179.448849]);
});

test('J1 旋转 90 度时 TCP 绕基座 Z 轴旋转，Z 不变', () => {
  for (const q of demo) {
    const [x, y, z] = fk(q);
    close(fk([q[0] + 90, ...q.slice(1)]).slice(0, 3), [-y, x, z]);
  }
});

test('忽略非法姿态会误导实验，须拒绝缺项、字符串和非有限数', () => {
  for (const q of [
    null,
    {},
    [],
    new Array(7),
    ['0', ...Array(6).fill(0)],
    [NaN, ...Array(6).fill(0)],
    [Infinity, ...Array(6).fill(0)],
  ]) {
    assert.throws(() => fk(q), TypeError);
  }
});

test('示例点位位于课堂角度区间，目标位置误差小于 0.25 mm', () => {
  assert.equal(demo.length, 5);
  for (const q of demo) {
    q.forEach((deg, i) => assert.ok(deg >= limits[i][0] && deg <= limits[i][1]));
  }
  for (const [i, y, z] of [
    [1, -120, 120],
    [2, -120, 20],
    [3, 120, 120],
    [4, 120, 20],
  ]) {
    close(fk(demo[i]).slice(0, 3), [-350, y, z], 0.25);
  }
});

test('演示路径 7 段关节同步插值，验证名义 TCP 最低高度', () => {
  const route = [0, 1, 2, 1, 3, 4, 3, 0];
  const minima = route.slice(1).map((to, index) => {
    const from = route[index];
    let minimum = Infinity;
    for (let i = 0; i <= 1000; ++i) {
      const q = demo[from].map((v, j) => v + ((demo[to][j] - v) * i) / 1000);
      minimum = Math.min(minimum, fk(q)[2]);
    }
    return minimum;
  });
  close(minima, [120.193, 19.955, 19.955, 119.614, 19.963, 19.963, 119.824], 0.001);
});
