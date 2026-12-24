// NERO 离线教学项目。项目文件只保存数据，导入时按白名单重建每个对象。
(() => {
  'use strict';

  const LIMITS = { points: 200, steps: 500, bytes: 2 * 1024 * 1024 };
  const kin = () => globalThis.NeroKin;

  function ensure(ok, message) {
    if (!ok) throw new Error(message);
  }
  function record(value, label) {
    ensure(value !== null && typeof value === 'object' && !Array.isArray(value), label + '应为对象');
  }
  function text(value, label, length, required = true) {
    ensure(typeof value === 'string', label + '应为文本');
    const result = value.trim();
    ensure(!required || result, label + '不能为空');
    ensure(result.length <= length, label + '最多 ' + length + ' 个字符');
    ensure(!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(result), label + '含有无效字符');
    return result;
  }
  function number(value, label, min, max, unit, integer = false) {
    ensure(
      Number.isFinite(value) && value >= min && value <= max && (!integer || Number.isInteger(value)),
      label + '须为 ' + min + ' 至 ' + max + ' ' + unit + (integer ? '（整数）' : ''),
    );
    return value;
  }
  function speed(value, label) {
    return number(value, label + '速度', 1, 30, '%', true);
  }
  function angles(q, label) {
    ensure(Array.isArray(q) && q.length === 7, label + '应含 7 个关节角度');
    return kin().limits.map(([low, high], i) =>
      number(q[i], label + ' J' + (i + 1) + ' 角度', low, high, '°'),
    );
  }
  function timestamp(value, label) {
    const iso = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/;
    ensure(
      typeof value === 'string' &&
        value.length <= 40 &&
        iso.test(value) &&
        Number.isFinite(Date.parse(value)),
      label + '记录时间应为 ISO 8601 格式',
    );
    return new Date(value).toISOString();
  }

  function create(name = '未命名项目') {
    return {
      format: 'nero-offline',
      version: 1,
      name: text(name, '项目名称', 40),
      robot: 'NERO',
      speed: 5,
      points: [],
      steps: [],
    };
  }

  function example() {
    const project = create('实验 01 · 方块取放');
    const now = new Date().toISOString();
    project.points = ['起始位', '取料上方', '取料位', '放料上方', '放料位'].map((name, i) => ({
      id: 'P' + (i + 1),
      name,
      q: kin().demo[i].slice(),
      grip: 60,
      note: '',
      createdAt: now,
    }));
    const move = (point) => ({ type: 'move', point, speed: 5 });
    project.steps = [
      { type: 'open', width: 60 },
      move('P2'),
      move('P3'),
      { type: 'close', width: 35, force: 0.35 },
      { type: 'wait', seconds: 0.5 },
      move('P2'),
      move('P4'),
      move('P5'),
      { type: 'open', width: 60 },
      move('P4'),
      move('P1'),
    ];
    return project;
  }

  function readPoint(point, index, ids) {
    const prefix = '第 ' + (index + 1) + ' 个点位';
    record(point, prefix);
    const id = point.id;
    ensure(typeof id === 'string' && /^P[1-9]\d{0,4}$/.test(id), prefix + '编号须在 P1 至 P99999 之间');
    ensure(!ids.has(id), '点位编号 ' + id + ' 重复');
    ids.add(id);
    return {
      id,
      name: text(point.name, id + ' 名称', 40),
      q: angles(point.q, id),
      grip: number(point.grip, id + ' 夹爪开度', 0, 70, 'mm'),
      note: point.note === undefined ? '' : text(point.note, id + ' 备注', 200, false),
      createdAt: timestamp(point.createdAt, id + ' '),
    };
  }

  function readStep(step, index, ids) {
    const prefix = '第 ' + (index + 1) + ' 步';
    record(step, prefix);
    const result = { type: step.type };
    switch (step.type) {
      case 'move':
        ensure(ids.has(step.point), prefix + '引用的点位不存在');
        result.point = step.point;
        result.speed = speed(step.speed, prefix);
        break;
      case 'open':
      case 'close':
        result.width = number(step.width, prefix + '夹爪开度', 0, 70, 'mm');
        if (step.type === 'close') {
          result.force = number(step.force, prefix + '模拟夹持力', 0.1, 3, 'N');
        }
        break;
      case 'wait':
        result.seconds = number(step.seconds, prefix + '等待时间', 0.1, 600, 's');
        break;
      case 'comment':
        result.note = text(step.note, prefix + '注释', 200);
        break;
      default:
        throw new Error(prefix + '指令类型不支持');
    }
    if (step.type !== 'comment' && step.note !== undefined) {
      result.note = text(step.note, prefix + '备注', 200, false);
    }
    return result;
  }

  // 允许导入尚未编完的空项目。至少一条可执行指令的要求留到运行前检查。
  function normalize(input) {
    record(input, '项目');
    ensure(
      input.format === 'nero-offline' && input.version === 1,
      '请选择 NERO 离线示教器 V1.0 的项目文件',
    );
    ensure(input.robot === 'NERO', '项目机型须为 NERO');
    ensure(
      Array.isArray(input.points) && input.points.length <= LIMITS.points,
      '示教点须为列表，最多 ' + LIMITS.points + ' 个',
    );
    ensure(
      Array.isArray(input.steps) && input.steps.length <= LIMITS.steps,
      '指令须为列表，最多 ' + LIMITS.steps + ' 条',
    );
    const project = create(text(input.name, '项目名称', 40));
    const ids = new Set();
    project.speed = speed(input.speed, '项目');
    project.points = Array.from(input.points, (p, i) => readPoint(p, i, ids));
    project.steps = Array.from(input.steps, (step, i) => readStep(step, i, ids));
    return project;
  }

  function parse(jsonText) {
    ensure(typeof jsonText === 'string', '请打开 JSON 文本文件');
    ensure(
      jsonText.length <= LIMITS.bytes && new TextEncoder().encode(jsonText).length <= LIMITS.bytes,
      '项目文件超过 2 MiB',
    );
    let raw;
    try {
      raw = JSON.parse(jsonText.replace(/^\uFEFF/, ''));
    } catch {
      throw new Error('JSON 格式错误，请检查项目文件是否完整');
    }
    return normalize(raw);
  }

  // 对各轴同步插值的 MoveJ 轨迹采样。仅判断 TCP 对基座 Z=0 平面的高度，
  // 无法判断夹爪、连杆和工装的实际碰撞情况。采样结果不作为实机安全证明。
  function minHeight(from, to) {
    const span = Math.max(...from.map((v, i) => Math.abs(to[i] - v)));
    const count = Math.max(1, Math.ceil(span / 0.5));
    let lowest = Infinity;
    for (let i = 0; i <= count; i++) {
      const pose = i === count ? to : from.map((v, j) => v + (to[j] - v) * (i / count));
      // 两个端点已分别检查。线性关节插值的各轴值都在对应端点范围内。
      const z = kin().fk(pose, true)[2];
      ensure(Number.isFinite(z), 'TCP 正运动学计算异常');
      lowest = Math.min(lowest, z);
    }
    return lowest;
  }

  function check(project, initialQ) {
    const errors = [],
      warnings = [];
    function height(label, z) {
      const display = label + ' TCP 最低高度 ' + z.toFixed(2) + ' mm';
      if (z < 0) errors.push(display + '，低于模拟桌面（Z = 0）');
      else if (z < 15) warnings.push(display + '，距模拟桌面不足 15 mm');
    }
    try {
      const p = normalize(project);
      if (!p.steps.some((s) => s.type !== 'comment')) {
        errors.push('请至少添加一条可执行指令');
      }
      let current = angles(initialQ, '起始姿态');
      height('起始姿态', minHeight(current, current));
      const targets = new Map(p.points.map((point) => [point.id, point.q]));
      // 相同两点之间的往返经过同一组样本。仅在本次校验中复用结果，
      // 下次修改点位或起始姿态后重新计算，保留每一行自己的诊断。
      const segments = new Map();
      let previousId = 'start';
      p.steps.forEach((step, i) => {
        if (step.type !== 'move') return;
        const target = targets.get(step.point);
        const key = [previousId, step.point].sort().join('/');
        if (!segments.has(key)) segments.set(key, minHeight(current, target));
        height('第 ' + (i + 1) + ' 步 → ' + step.point, segments.get(key));
        current = target;
        previousId = step.point;
      });
    } catch (error) {
      errors.push(error instanceof Error ? error.message : '项目校验失败');
    }
    return { errors, warnings };
  }

  globalThis.NeroProject = Object.freeze({ create, example, parse, check });
})();
