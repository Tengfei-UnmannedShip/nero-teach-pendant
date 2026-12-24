'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
require('../src/kinematics.js');
require('../src/project.js');
const { example, create, parse, check } = globalThis.NeroProject;
const { fk, demo, limits } = globalThis.NeroKin;

test('默认五点十一行程序可通过校验，副本之间不共享可变对象', () => {
  const a = example(),
    b = example();
  assert.equal(a.points.length, 5);
  assert.deepEqual(
    a.steps.map((s) => s.point || s.type),
    ['open', 'P2', 'P3', 'close', 'wait', 'P2', 'P4', 'P5', 'open', 'P4', 'P1'],
  );
  assert.deepEqual(check(a, demo[0]), { errors: [], warnings: [] });
  a.points[0].q[1] = 12;
  a.steps[1].point = 'P4';
  assert.deepEqual(b.points[0].q, demo[0]);
  assert.equal(b.steps[1].point, 'P2');
});

test('空项目和只有注释的项目可以保存加载，但不能运行', () => {
  const p = create('  课堂练习  ');
  assert.equal(p.name, '课堂练习');
  assert.deepEqual(parse(JSON.stringify(p)), p);
  assert.match(check(p, demo[0]).errors[0], /可执行/);
  p.steps = [{ type: 'comment', note: '夹取前先检查位置' }];
  assert.deepEqual(parse(JSON.stringify(p)), p);
  assert.match(check(p, demo[0]).errors[0], /可执行/);
  p.steps.push({ type: 'wait', seconds: 0.1, note: '工艺等待' });
  assert.deepEqual(parse(JSON.stringify(p)), p);
  assert.deepEqual(check(p, demo[0]).errors, []);
});

test('JSON 支持 BOM，未知字段与危险属性不进入项目', () => {
  const p = example(),
    dirt = structuredClone(p);
  dirt.serial = 'unused';
  dirt.steps[1].nested = {};
  dirt.points[0].url = 'unused';
  const s = JSON.stringify(dirt).replace('{"format":', '{"__proto__":{"a":123},"format":');
  const clean = parse('\uFEFF' + s);
  assert.deepEqual(clean, p);
  assert.equal(clean.a, undefined);
  assert.equal({}.a, undefined);
});

test('截断、未知版本、错误类型和超大项目均拒绝，校验本身不抛异常', () => {
  for (const content of ['{', 'false', 'null', '', '[]', '123', null, '中'.repeat(700000)]) {
    assert.throws(() => parse(content));
  }
  for (const invalid of [undefined, null, {}, 4, { ...example(), points: new Array(201) }]) {
    assert.ok(check(invalid, demo[0]).errors.length);
  }
  const cases = [
    (p) => {
      p.version = 2;
    },
    (p) => {
      p.robot = 'PIPER';
    },
    (p) => {
      p.speed = 5.5;
    },
    (p) => {
      p.name = '';
    },
    (p) => {
      p.steps = new Array(501);
    },
    (p) => {
      p.points[0].id = 'p1';
    },
    (p) => {
      p.points[0].id = 'P999999';
    },
    (p) => {
      p.points[0].id = 'P2';
    },
    (p) => {
      p.points[0].id = 'P0';
    },
    (p) => {
      p.points[0].name = 'a'.repeat(41);
    },
    (p) => {
      p.points[0].grip = -1;
    },
    (p) => {
      p.points[0].createdAt = '2026';
    },
    (p) => {
      p.points[0].q.pop();
    },
    (p) => {
      p.points[0].q[6] = 91;
    },
    (p) => {
      p.points[0].q[3] = NaN;
    },
    (p) => {
      p.points[0].q[1] = '0';
    },
    (p) => {
      p.steps[1].point = 'P999';
    },
    (p) => {
      p.steps[0].width = 70.01;
    },
    (p) => {
      p.steps[0].width = false;
    },
    (p) => {
      p.steps[3].force = 3.1;
    },
    (p) => {
      p.steps[3].force = 0;
    },
    (p) => {
      p.steps[3].force = Infinity;
    },
    (p) => {
      p.steps[1].speed = 31;
    },
    (p) => {
      p.steps[4].seconds = 600.1;
    },
    (p) => {
      p.steps[4].seconds = 0;
    },
    (p) => {
      p.steps[0].type = 'other';
    },
    (p) => {
      p.steps[0] = { type: 'comment', note: '    ' };
    },
    (p) => {
      p.steps[0].note = 'a'.repeat(201);
    },
  ];
  for (const edit of cases) {
    const p = example();
    edit(p);
    assert.throws(() => parse(JSON.stringify(p)), String(edit));
    assert.ok(check(p, demo[0]).errors.length, String(edit));
  }
});

test('角度与指令允许边界值，起始角越界时直接给出关节号', () => {
  const p = example();
  p.speed = 30;
  p.steps[0].width = 70;
  p.steps[1].speed = 1;
  p.steps[3].width = 0;
  p.steps[3].force = 0.1;
  p.steps[4].seconds = 600;
  p.points[1].q = limits.map((pair) => pair[0]);
  p.points[2].q = limits.map((pair) => pair[1]);
  assert.deepEqual(parse(JSON.stringify(p)), p);
  const start = demo[0].slice();
  start[3] = 124;
  assert.match(check(example(), start).errors.join(' '), /J4/);
});

test('校验以用户当前姿态为起点，识别低位警告和桌面以下的终点', () => {
  const p = example();
  p.steps = [{ type: 'move', point: 'P3', speed: 5 }];
  p.points[2].q[1] = 37.1;
  let result = check(p, demo[2]);
  assert.equal(result.errors.length, 0);
  assert.match(result.warnings[0], /不足 15 mm/);
  p.points[2].q[1] = 40.1;
  result = check(p, demo[2]);
  assert.match(result.errors[0], /第 1 步.*P3.*低于模拟桌面/);
  assert.match(check(p, p.points[2].q).errors[0], /起始姿态/);
});

test('起点和终点均在桌面上方时仍检查中间路径', () => {
  const p = example();
  const from = [-67, 81, 85, 122, -13, 27, -77];
  const to = [-131, 84, -24, 29, -4, 1, -63];
  p.points[3].q = to;
  p.steps = [
    { type: 'wait', seconds: 1 },
    { type: 'move', point: 'P4', speed: 3 },
  ];
  assert.ok(fk(from)[2] > 100 && fk(to)[2] > 100);
  const result = check(p, from);
  assert.match(result.errors[0], /第 2 步.*P4.*低于模拟桌面/);
});

test('往返路径分别报告对应步骤，更新点位后校验不沿用旧结果', () => {
  const p = example();
  p.steps = ['P3', 'P4', 'P3', 'P4'].map((point) => ({ type: 'move', point, speed: 5 }));
  p.points[2].q[1] = 40.1;
  const result = check(p, demo[2]);
  assert.equal(result.errors.length, 4);
  result.errors.forEach((msg, index) => assert.ok(msg.includes('第 ' + (index + 1) + ' 步')));
  p.points[2].q = [...demo[3]];
  assert.deepEqual(check(p, demo[3]), { errors: [], warnings: [] });
});
