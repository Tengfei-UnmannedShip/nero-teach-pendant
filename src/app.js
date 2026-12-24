// NERO V1.0 离线示教器。整个模块只读写浏览器内的虚拟设备，不访问物理接口。
(() => {
  'use strict';
  const K = window.NeroKin,
    P = window.NeroProject;
  const $ = (id) => document.getElementById(id),
    $$ = (s) => [...document.querySelectorAll(s)];
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const esc = (x) =>
    String(x ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
  const num = (n) => String(n).padStart(2, '0');
  const at = (n) => new Date(n).toLocaleTimeString('zh-CN', { hour12: false });
  const dp = (x) => +Number(x).toFixed(4);
  const text = (id, str) => {
    if ($(id).textContent !== String(str)) $(id).textContent = str;
  };
  const typeName = { move: 'MoveJ', open: '夹爪', close: '夹爪', wait: '等待', comment: '注释' };
  const fullName = {
    move: '关节运动 MoveJ',
    open: '夹爪张开',
    close: '夹爪闭合',
    wait: '等待',
    comment: '注释',
  };
  const defaultStatus = '离线演练 · 不发送运动指令';
  const key = 'nero-v1.draft';
  let project = P.example(),
    q = [...K.demo[0]],
    grip = 60,
    increment = 0.5,
    axis = 3;
  let gripPreset = { open: 60, close: 35, force: 0.35 };
  let showCoords = false,
    tcp = true,
    selected = 'P1',
    line = 0,
    clipboard = null,
    dirty = false;
  let past = [],
    future = [],
    validity = '',
    pc = 0,
    mode = 'idle',
    pauseAfter = false,
    continuous = false;
  let job = null,
    raf = 0,
    runStart = 0,
    runId = 0,
    log = [],
    data = [],
    dropped = 0,
    toastTimer,
    menuFns = [],
    drag = null,
    lastPose = null;
  const active = () => mode === 'running' || mode === 'manual';
  const locked = () => active() || mode === 'paused';
  const point = (id) => project.points.find((p) => p.id === id);
  const refs = (id) => project.steps.flatMap((s, i) => (s.point === id ? [i + 1] : []));
  const eventLog = (msg) => {
    log.unshift([at(Date.now()), msg]);
    if (log.length > 500) log.length = 500;
  };
  function notify(msg, error = false) {
    clearTimeout(toastTimer);
    text('toast', msg);
    $('toast').className = error ? 'err' : '';
    $('toast').hidden = false;
    toastTimer = setTimeout(() => ($('toast').hidden = true), error ? 4400 : 2400);
  }
  function status(msg = defaultStatus) {
    text('status', msg);
    $('info').title = msg;
  }
  function describe(s, full = false) {
    if (s.type === 'move')
      return s.point + '  ' + (point(s.point)?.name || '未定义') + (full ? ' · ' + s.speed + '%' : '');
    if (s.type === 'wait') return s.seconds + ' s';
    if (s.type === 'comment') return s.note;
    const target = full ? ' · ' + s.width + ' mm' + (s.type === 'close' ? ' · ' + s.force + ' N' : '') : '';
    return (s.type === 'open' ? '张开' : '闭合') + target;
  }
  // 统一的选择菜单、表单和确认对话框
  const dlg = $('dialog'),
    menu = $('menu');
  function hideMenu() {
    menu.hidden = true;
    menuFns = [];
  }
  function popup(el, items) {
    hideMenu();
    menuFns = items;
    menu.innerHTML = items
      .map((v, i) =>
        v
          ? `<button data-mi="${i}" ${v[3] ? 'disabled' : ''} class="${v[4] ? 'danger' : ''}"><span>${esc(v[0])}</span><small>${esc(v[2])}</small></button>`
          : '<hr>',
      )
      .join('');
    menu.hidden = false;
    const r = el.getBoundingClientRect(),
      w = menu.offsetWidth,
      h = menu.offsetHeight;
    menu.style.left =
      Math.max(8, Math.min(innerWidth - w - 8, r.left + w < innerWidth ? r.left : r.right - w)) + 'px';
    menu.style.top =
      Math.max(
        8,
        Math.min(innerHeight - h - 8, r.bottom + h < innerHeight ? r.bottom + 4 : r.top - h - 4),
      ) + 'px';
    menu.querySelector('button:enabled')?.focus({ preventScroll: true });
  }
  menu.onclick = (e) => {
    const item = menuFns[e.target.closest('button')?.dataset.mi];
    if (item && !item[3]) {
      hideMenu();
      item[1]();
    }
  };
  document.addEventListener('pointerdown', (e) => {
    if (!menu.hidden && !menu.contains(e.target)) hideMenu();
  });
  window.addEventListener('resize', hideMenu);
  function modal(title, html, ok = '知道了', submit, options = {}) {
    hideMenu();
    if (dlg.open) dlg.close();
    dlg.className = options.wide ? 'wide' : '';
    dlg.innerHTML = `<form id="form"><h3>${esc(title)}<button type="button" class="plain" id="dismiss" aria-label="关闭">${icon('cross')}</button></h3>
  <div class="content">${html}<div id="formErr" class="notice bad" role="alert" hidden></div></div>
  <div class="dialogBtns">${options.aux ? `<button type="button" class="aux" id="aux">${esc(options.aux[0])}</button>` : ''}
  ${submit ? '<button type="button" id="cancel">取消</button>' : ''}<button id="submit" type="submit" class="${options.red ? 'danger' : 'primary'}">${esc(ok)}</button></div></form>`;
    const form = $('form');
    $('dismiss').onclick = () => dlg.close();
    if ($('cancel')) $('cancel').onclick = () => dlg.close();
    if (options.aux)
      $('aux').onclick = () => {
        dlg.close();
        options.aux[1]();
      };
    form.onsubmit = (e) => {
      e.preventDefault();
      try {
        const result = submit?.(Object.fromEntries(new FormData(form)));
        if (result !== false && form === $('form')) dlg.close();
      } catch (err) {
        text('formErr', err.message);
        $('formErr').hidden = false;
      }
    };
    dlg.showModal();
    if (options.focus) {
      const el = form.elements[options.focus];
      el?.focus();
      el?.select?.();
    } else $('submit').focus({ preventScroll: true });
  }
  const ask = (title, txt, ok, fn, red = false) => modal(title, `<p>${esc(txt)}</p>`, ok, fn, { red });
  const input = (name, label, value = '', len = 40) =>
    `<label>${label}<input name="${name}" required maxlength="${len}" autocomplete="off" value="${esc(value)}"></label>`;
  const number = (name, label, v, min, max, step = 'any') =>
    `<label>${label}<input type="number" name="${name}" min="${min}" max="${max}" step="${step}" required value="${v}"></label>`;
  const notes = (v = '', required = false) =>
    `<label>${required ? '注释内容' : '备注（可选）'}<textarea maxlength="200" rows="2" name="note" ${required ? 'required' : ''}>${esc(v)}</textarea></label>`;
  const select = (name, label, opts, val) =>
    `<label>${label}<select name="${name}" required>${opts.map(([k, v]) => `<option value="${esc(k)}" ${String(k) === String(val) ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>`;
  function poseGrid(angles, tool = true) {
    const names = ['X', 'Y', 'Z', 'Rx', 'Ry', 'Rz'];
    return (
      '<div class="poseGrid">' +
      K.fk(angles, tool)
        .map(
          (v, i) =>
            `<div class="posCell"><small>${names[i]} · ${i < 3 ? 'mm' : '°'}</small>${v.toFixed(2)}</div>`,
        )
        .join('') +
      '</div>'
    );
  }
  const qGrid = (arr) =>
    '<div class="qTable">' +
    arr.map((x, i) => `<div class="posCell"><small>J${i + 1}</small>${dp(x)}°</div>`).join('') +
    '</div>';
  function setValidation(result = '') {
    validity = result;
    text('validation', { ok: '已校验', warn: '有提示', fail: '未通过' }[result] || '待校验');
    $('validation').className = result === 'ok' ? 'good' : result ? 'bad' : '';
  }
  function invalidate() {
    pc = 0;
    mode = 'idle';
    continuous = pauseAfter = false;
    setValidation();
    status();
    $('progress').style.width = '0%';
  }
  function draft() {
    try {
      localStorage.setItem(key, JSON.stringify(project));
    } catch {
      /* file:// 隐私模式仍可下载 */
    }
  }
  function copyState() {
    return { project: clone(project), line, selected };
  }
  function edit(change, msg) {
    if (locked()) return;
    const old = copyState();
    try {
      change();
      project = P.parse(JSON.stringify(project));
    } catch (e) {
      ({ project, line, selected } = old);
      throw e;
    }
    past.push(old);
    if (past.length > 65) past.shift();
    future = [];
    dirty = true;
    invalidate();
    draft();
    render();
    if (msg) {
      notify(msg);
      eventLog(msg);
    }
  }
  function undo(back) {
    if (locked()) return;
    const arr = back ? past : future;
    if (!arr.length) return;
    (back ? future : past).push(copyState());
    ({ project, line, selected } = arr.pop());
    dirty = true;
    invalidate();
    draft();
    render();
    notify(back ? '已撤销' : '已恢复');
  }
  function reset(p, changed = false) {
    project = p;
    past = [];
    future = [];
    clipboard = null;
    dirty = changed;
    invalidate();
    const first = point('P1') || project.points[0];
    q = [...(first?.q || K.demo[0])];
    grip = first?.grip ?? 60;
    selected = first?.id || '';
    line = 0;
    log = [];
    data = [];
    dropped = 0;
    runId = 0;
    axis = 3;
    eventLog('载入项目 · ' + p.name);
    render();
    $('steps').scrollTop = 0;
    $('points').scrollTop = 0;
  }
  function replaceProject(f) {
    if (locked()) return;
    if (dirty)
      ask('切换项目', '当前修改尚未导出。继续将替换本页项目，请确认已经保留需要的文件。', '继续', f);
    else f();
  }
  function download(name, body, mime) {
    const url = URL.createObjectURL(new Blob([body], { type: mime + ';charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_');
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  function save() {
    download(project.name + '.json', JSON.stringify(project, null, 2), 'application/json');
    dirty = false;
    draft();
    text('dirty', '');
    notify('已发起项目下载，请确认本地 JSON 文件');
  }
  function nameDialog(action) {
    const fresh = action === '新建项目',
      copy = action === '另存为';
    modal(
      action,
      input('title', '项目名称', fresh ? '新实验' : project.name + (copy ? ' 副本' : '')),
      fresh ? '创建' : '确定',
      (v) => {
        const name = P.create(v.title).name;
        if (fresh) reset(P.create(name), true);
        else {
          edit(() => (project.name = name));
          if (copy) save();
        }
      },
      { focus: 'title' },
    );
  }
  function openProject() {
    $('file').value = '';
    $('file').click();
  }
  $('file').onchange = async () => {
    const f = $('file').files[0];
    if (!f) return;
    try {
      if (f.size > 2097152) throw Error('项目文件超过 2 MiB');
      const p = P.parse(await f.text());
      replaceProject(() => {
        reset(p);
        notify('已载入 ' + p.name);
      });
    } catch (e) {
      modal('无法打开项目', `<div class="notice bad">${esc(e.message)}</div><p>当前项目保持不变。</p>`);
    }
  };
  function projectMenu(el) {
    let saved;
    try {
      saved = localStorage.getItem(key);
    } catch {}
    popup(el, [
      ['新建项目', () => replaceProject(() => nameDialog('新建项目')), '', locked()],
      ['打开 JSON 项目', openProject, 'Ctrl+O', locked()],
      ['保存项目', save, 'Ctrl+S'],
      ['另存为', () => nameDialog('另存为'), '', locked()],
      ['重命名项目', () => nameDialog('重命名项目'), '', locked()],
      null,
      ['载入方块取放示例', () => replaceProject(() => reset(P.example())), '', locked()],
      [
        '恢复最近草稿',
        () =>
          replaceProject(() => {
            try {
              reset(P.parse(saved), true);
            } catch (e) {
              notify(e.message, true);
            }
          }),
        '',
        locked() || !saved,
      ],
      null,
      ['导出示教点 CSV', exportPoints, '', !project.points.length],
      ['运行记录与数据', logs],
      ['快速上手', help, 'F1'],
    ]);
  }
  window.neroCanClose = () =>
    !(dirty || locked()) || confirm('仍有未导出的修改或正在进行的演练，确定关闭吗？');
  window.addEventListener('beforeunload', (e) => {
    if (dirty || locked()) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  // 关节区域只做静态结构指示，数值与正运动学面板跟随离线状态更新。
  function buildJoints() {
    $('increments').innerHTML = [0.1, 0.5, 1]
      .map((n) => `<button data-act="inc" data-n="${n}">${n}°</button>`)
      .join('');
    $('joints').innerHTML = K.limits
      .map(
        ([lo, hi], i) => `<div class="joint" id="j${i}" title="J${i + 1} · ${lo}° ～ ${hi}°">
 <button class="plain" data-act="joint" data-i="${i}">J${i + 1}</button>
 <button class="jog" data-act="jog" data-i="${i}" data-d="-1" aria-label="J${i + 1} 减小" title="J${i + 1} 反向点动">${icon('minus')}</button>
 <button class="angle" id="a${i}" data-act="angle" data-i="${i}" title="直接输入关节角度"></button>
 <button class="jog" data-act="jog" data-i="${i}" data-d="1" aria-label="J${i + 1} 增大" title="J${i + 1} 正向点动">${icon('plus')}</button></div>`,
      )
      .join('');
    const spots = [
      [19.5, 83, 9],
      [28.4, 47, 10.5],
      [40, 30.5, 7.8],
      [62, 14, 11.5],
      [74, 29, 7.6],
      [82.6, 51, 8.4],
      [86.6, 68, 6.1],
    ];
    $('hotspots').innerHTML = spots
      .map(
        ([x, y, d], i) =>
          `<button class="hotspot ${x > 70 ? 'left' : ''}" data-act="joint" data-i="${i}" aria-label="选中 J${i + 1}" style="left:${x}%;top:${y}%;width:${d}%"><span>J${i + 1}</span></button>`,
      )
      .join('');
  }
  function readings() {
    q.forEach((n, i) => {
      const j = $('j' + i),
        [lo, hi] = K.limits[i];
      text('a' + i, (Math.abs(n) < 0.05 ? 0 : n).toFixed(1) + '°');
      j.classList.toggle('active', i === axis);
      j.classList.toggle('near', Math.min(n - lo, hi - n) <= 2);
      const dot = $('hotspots').children[i];
      dot.classList.toggle('on', i === axis);
      dot.title = 'J' + (i + 1) + ' · ' + n.toFixed(1) + '°  [' + lo + '°, ' + hi + '°]';
      for (const b of j.querySelectorAll('.jog')) {
        const next = dp(n + increment * Number(b.dataset.d));
        b.disabled = locked() || next < lo || next > hi;
      }
    });
    text('currentGrip', +grip.toFixed(1) + ' mm');
    if (showCoords) {
      const vals = K.fk(q, tcp).map((v) => v.toFixed(2));
      if (!lastPose || lastPose.join() !== vals.join()) {
        $('coordNumbers').innerHTML = poseGrid(q, tcp);
        lastPose = vals;
      }
    }
  }
  function renderView() {
    $('figure').hidden = showCoords;
    $('coords').hidden = !showCoords;
    text('diagramTitle', showCoords ? '实时坐标' : '关节示意');
    text('diagramBadge', showCoords ? '模拟值' : '静态图');
    $('toggleView').innerHTML =
      icon(showCoords ? 'brand' : 'axes') + (showCoords ? '关节示意' : '实时坐标');
    if (showCoords) {
      $('coords').innerHTML =
        `<div class="seg"><button class="${tcp ? 'chosen' : ''}" data-act="tcp">夹爪 TCP</button><button class="${tcp ? '' : 'chosen'}" data-act="flange">法兰</button></div><div id="coordNumbers" style="width:100%"></div><p>基座坐标系 · 正运动学计算值</p>`;
      lastPose = null;
    }
    readings();
  }
  function chooseJoint(i) {
    axis = i;
    if (showCoords) {
      showCoords = false;
      renderView();
    } else readings();
  }
  function jog(i, d) {
    if (locked()) return;
    const n = dp(q[i] + d * increment),
      [low, high] = K.limits[i];
    if (n < low || n > high) return notify('已到模拟关节限位', true);
    axis = i;
    q[i] = n;
    manualChange('J' + (i + 1) + ' 点动至 ' + n.toFixed(1) + '°');
  }
  function manualChange(msg) {
    invalidate();
    eventLog(msg);
    readings();
    renderSteps();
    buttons();
    const z = K.fk(q)[2];
    if (z < 0) status('模拟 TCP 低于桌面 · 请调整关节');
  }
  function poseDialog(i) {
    if (locked()) return;
    if (i !== undefined) axis = i;
    const names = K.limits.map(([low, high], n) =>
      number('q' + n, `J${n + 1} (°) <small>${low} ～ ${high}</small>`, dp(q[n]), low, high),
    );
    modal(
      '输入离线关节角',
      `<p>直接设置模拟姿态。修改后请点击「记录点位」保存新点。</p><div class="qTable">${names.join('')}</div><p>不会改写已记录的示教点。</p>`,
      '应用角度',
      (v) => {
        q = q.map((_, n) => Number(v['q' + n]));
        manualChange('已输入模拟关节角');
        notify('模拟姿态已更新');
      },
      { focus: 'q' + (i ?? axis), wide: true },
    );
  }
  function gripSettings() {
    modal(
      '夹爪控制参数',
      `<div class="cols">${number('o', '张开目标 (mm)', gripPreset.open, 0, 70)}${number('c', '闭合目标 (mm)', gripPreset.close, 0, 70)}</div>${number('f', '模拟夹持力 (N)', gripPreset.force, 0.1, 3)}<p>用于手动操作和新增夹爪指令。已有指令保持原值。离线版只模拟开度，无法判断是否抓住物体。</p>`,
      '应用',
      (v) => {
        if (+v.o <= +v.c) throw Error('张开目标应大于闭合目标');
        gripPreset = { open: +v.o, close: +v.c, force: +v.f };
        notify('已更新夹爪参数');
      },
    );
  }
  function changeSpeed() {
    modal(
      '模拟速度上限',
      number('v', '全局速度上限 (%)', project.speed, 1, 30, 1) +
        '<p>可设 1% 至 30%。每条 MoveJ 使用指令速度和全局上限中的较小值。该比例用于课堂演练，不对应实机耗时。</p>',
      '确定',
      (v) => edit(() => (project.speed = +v.v)),
      { focus: 'v' },
    );
  }
  // 点位列表。选中、改变虚拟姿态和覆盖记录是彼此独立的操作。
  function renderPoints() {
    text('pointCount', project.points.length);
    if (!point(selected)) selected = project.points[0]?.id || '';
    $('points').innerHTML =
      project.points
        .map(
          (p) =>
            `<div data-point="${p.id}" class="point ${p.id === selected ? 'selected' : ''}"><button class="pointName" data-act="pickPoint" data-id="${p.id}" title="${esc(p.name)} · 单击查看详情">${icon('pin')}<strong>${p.id}</strong><span>${esc(p.name)}</span></button><button data-act="pointMenu" data-id="${p.id}" class="more plain" aria-label="${p.id} 操作">${icon('dots')}</button></div>`,
        )
        .join('') ||
      '<div class="empty">调整关节后，记录第一个点位<button data-act="record">＋ 记录起始位</button></div>';
  }
  function selectPoint(id) {
    selected = id;
    $$('.point').forEach((x) => x.classList.toggle('selected', x.dataset.point === id));
  }
  function pointDetails(p) {
    selectPoint(p.id);
    const used = refs(p.id);
    const html = `<b>记录的关节角</b>${qGrid(p.q)}<b>TCP · 基座坐标系</b>${poseGrid(p.q)}
 <p>记录开度 ${dp(p.grip)} mm　 ·　${esc(new Date(p.createdAt).toLocaleString('zh-CN'))}<br>
 ${used.length ? '程序引用步骤　' + used.join('、') : '目前没有指令引用此点'}${p.note ? '<br>备注　' + esc(p.note) : ''}</p>`;
    modal(
      p.id + '　' + p.name,
      html,
      '关闭',
      null,
      locked() ? {} : { aux: ['移动到此点', () => movePoint(p)] },
    );
  }
  function editPoint(kind, p) {
    if (locked()) return;
    if (kind !== 'rename' && project.points.length >= 200) return notify('示教点最多 200 个', true);
    let n = Math.max(0, ...project.points.map((x) => +x.id.slice(1))) + 1;
    if (n > 99999) {
      n = 1;
      while (point('P' + n)) n++;
    }
    const ren = kind === 'rename',
      id = ren ? p.id : 'P' + n;
    const initial = ren
      ? p.name
      : p
        ? p.name.slice(0, 35) + ' 副本'
        : project.points.length
          ? '点位 ' + n
          : '起始位';
    const rec = p || { q: [...q], grip };
    const title = ren ? '编辑点位' : p ? '复制点位' : '记录点位';
    modal(
      title + ' · ' + id,
      input('title', '点位名称', initial) +
        qGrid(rec.q) +
        poseGrid(rec.q) +
        `<p>夹爪开度 ${dp(rec.grip)} mm 仅作记录，程序通过独立指令控制夹爪。</p>` +
        notes(p?.note),
      ren ? '保存修改' : '保存点位',
      (v) => {
        edit(() => {
          if (ren) Object.assign(p, { name: v.title, note: v.note });
          else
            project.points.push({
              id,
              name: v.title,
              note: v.note,
              q: [...rec.q],
              grip: rec.grip,
              createdAt: new Date().toISOString(),
            });
          selected = id;
        }, id + ' 已保存');
        scrollPoint(id);
      },
      { focus: 'title' },
    );
  }
  function scrollPoint(id) {
    document.querySelector('div[data-point="' + id + '"]')?.scrollIntoView({ block: 'nearest' });
  }
  function updatePoint(p) {
    const used = refs(p.id);
    modal(
      '用当前位置覆盖 ' + p.id,
      `<p>${esc(p.name)} · ${used.length ? '将影响第 ' + used.join('、') + ' 步。' : '暂无引用步骤。'}覆盖后需要重新校验。</p><b>原关节角</b>${qGrid(p.q)}<b>新关节角</b>${qGrid(q)}<p>夹爪记录开度从 ${dp(p.grip)} mm 变为 ${dp(grip)} mm。</p>`,
      '确认覆盖',
      () =>
        edit(
          () => Object.assign(p, { q: [...q], grip, createdAt: new Date().toISOString() }),
          '已更新 ' + p.id,
        ),
    );
  }
  function movePoint(p) {
    ask(
      '移动到 ' + p.id + ' · ' + p.name,
      '将模拟关节运动，不改变夹爪开度。关节插值不保证 TCP 沿直线移动。',
      '开始模拟',
      () => {
        const r = P.check({ ...project, steps: [{ type: 'move', point: p.id, speed: project.speed }] }, q);
        if (r.errors.length) throw Error(r.errors[0]);
        manualMotion({ type: 'move', point: p.id, speed: project.speed });
      },
    );
  }
  function pointMenu(el, p) {
    selectPoint(p.id);
    const used = refs(p.id);
    popup(el, [
      ['查看详情', () => pointDetails(p)],
      ['移动到此点', () => movePoint(p), '', locked()],
      ['追加到程序', () => addMove(p.id), 'MoveJ', locked()],
      null,
      ['编辑名称与备注', () => editPoint('rename', p), '', locked()],
      ['用当前位置覆盖', () => updatePoint(p), '', locked()],
      ['复制点位', () => editPoint('copy', p), '', locked()],
      ['导出点位 CSV', () => exportPoints(p)],
      null,
      [
        '删除点位',
        () => {
          if (used.length)
            return modal(
              '无法删除 ' + p.id,
              '<p>第 ' + used.join('、') + ' 步正在引用此点，请先修改相应指令。</p>',
            );
          ask(
            '删除 ' + p.id,
            '确认删除「' + p.name + '」？',
            '删除',
            () =>
              edit(() => (project.points = project.points.filter((x) => x.id !== p.id)), '已删除 ' + p.id),
            true,
          );
        },
        '',
        locked(),
        true,
      ],
    ]);
  }

  // 图形化程序与编辑历史
  function renderSteps() {
    line = Math.min(Math.max(line, 0), Math.max(0, project.steps.length - 1));
    $('steps').innerHTML =
      project.steps
        .map((s, i) => {
          const focus = i === line && !locked() && mode !== 'complete',
            current = mode === 'running' && i === pc;
          const done = (mode === 'complete' || mode === 'running' || mode === 'paused') && i < pc;
          const next = (mode === 'paused' && i === pc) || (mode === 'running' && i === pc + 1);
          const label =
            (current ? '执行中 · ' : next ? '下一步 · ' : done ? '已完成 · ' : '') +
            fullName[s.type] +
            ' · ' +
            describe(s, true) +
            (s.type !== 'comment' && s.note ? ' · ' + s.note : '');
          const kind = ['open', 'close'].includes(s.type) ? 'brand' : s.type;
          return `<div class="step stepGrid ${focus ? 'selected' : ''} ${current ? 'executing' : ''} ${next ? 'pending' : ''} ${done ? 'done' : ''}" data-line="${i}" draggable="${!locked()}" title="${esc(label)}">
   <span>${done ? '✓ ' : next ? '› ' : current ? '▸ ' : ''}${num(i + 1)}</span><strong class="${s.type}">${icon(kind)}${typeName[s.type]}</strong>
   <span>${esc(describe(s))}</span><button class="more plain" data-act="stepMenu" data-i="${i}" aria-label="第 ${i + 1} 步操作">${icon('dots')}</button></div>`;
        })
        .join('') ||
      '<div class="empty">从一条动作开始编排<button data-act="add">＋ 添加指令</button></div>';
    text(
      'total',
      locked() && mode !== 'manual'
        ? `${Math.min(pc + 1, project.steps.length)} / ${project.steps.length} 步`
        : '共 ' + project.steps.length + ' 步',
    );
  }
  function focusLine(i, scroll = false) {
    if (locked() || !project.steps.length) return;
    if (mode === 'complete') {
      mode = 'idle';
      pc = 0;
      renderSteps();
      status();
      $('progress').style.width = '0%';
    }
    line = Math.max(0, Math.min(i, project.steps.length - 1));
    $$('.step').forEach((x) => x.classList.toggle('selected', +x.dataset.line === line));
    if (scroll) scrollLine(line);
  }
  function scrollLine(i) {
    $('steps').children[i]?.scrollIntoView({ block: 'nearest' });
  }
  function stepDialog(idx = project.steps.length, existing = false) {
    if (locked()) return;
    if (!existing && project.steps.length >= 500) return notify('最多 500 条指令', true);
    const s = existing ? project.steps[idx] : { type: project.points.length ? 'move' : 'open' };
    const types = Object.entries(fullName);
    const html =
      select('type', '指令类型', types, s.type) +
      '<div id="fields"></div>' +
      notes(s.note, s.type === 'comment');
    modal(
      existing
        ? '编辑第 ' + (idx + 1) + ' 步'
        : idx === project.steps.length
          ? '添加指令'
          : '在第 ' + (idx + 1) + ' 步前插入',
      html,
      existing ? '保存修改' : '添加',
      (v) => {
        const entry = { type: v.type, note: v.note.trim() };
        switch (v.type) {
          case 'move':
            if (!point(v.point)) throw Error('请先记录一个示教点');
            entry.point = v.point;
            entry.speed = +v.v;
            break;
          case 'close':
            entry.force = +v.force;
            entry.width = +v.w;
            break;
          case 'open':
            entry.width = +v.w;
            break;
          case 'wait':
            entry.seconds = +v.seconds;
            break;
        }
        edit(
          () => {
            project.steps.splice(idx, existing ? 1 : 0, entry);
            line = idx;
          },
          existing ? '指令已修改' : '已添加第 ' + (idx + 1) + ' 步',
        );
        scrollLine(line);
      },
    );
    const form = $('form');
    const refresh = () => {
      const t = form.elements.type.value,
        prev = s.type === t ? s : {};
      const field = $('fields');
      field.className = '';
      if (t === 'move') {
        field.className = 'cols';
        field.innerHTML = project.points.length
          ? select(
              'point',
              '目标点位',
              project.points.map((p) => [p.id, p.id + ' · ' + p.name]),
              prev.point || selected,
            ) + number('v', '指令速度 (%)', prev.speed ?? project.speed, 1, 30, 1)
          : '<p>请先记录示教点。</p>';
      } else if (t === 'open' || t === 'close') {
        field.className = t === 'close' ? 'cols' : '';
        field.innerHTML =
          number('w', '目标开度 (mm)', prev.width ?? gripPreset[t], 0, 70) +
          (t === 'close' ? number('force', '模拟夹持力 (N)', prev.force ?? gripPreset.force, 0.1, 3) : '');
      } else
        field.innerHTML =
          t === 'wait' ? number('seconds', '等待时间 (s)', prev.seconds ?? 0.5, 0.1, 600) : '';
      form.elements.note.required = t === 'comment';
      form.elements.note.parentNode.firstChild.textContent = t === 'comment' ? '注释内容' : '备注（可选）';
      $('formErr').hidden = true;
    };
    form.elements.type.onchange = refresh;
    refresh();
  }
  function addMove(id) {
    if (project.steps.length >= 500) return notify('指令数量已达上限', true);
    edit(() => {
      project.steps.push({ type: 'move', point: id, speed: project.speed });
      line = project.steps.length - 1;
    }, id + ' 已追加到程序');
    scrollLine(line);
  }
  function reorder(i, j) {
    if (locked() || i === j || i < 0 || j < 0 || i >= project.steps.length || j >= project.steps.length)
      return;
    edit(() => {
      const s = project.steps.splice(i, 1)[0];
      project.steps.splice(j, 0, s);
      line = j;
    });
    scrollLine(j);
  }
  function copyLine() {
    if (project.steps[line]) {
      clipboard = clone(project.steps[line]);
      notify('已复制第 ' + (line + 1) + ' 步');
    }
  }
  function pasteLine() {
    if (locked() || !clipboard) return;
    if (clipboard.point && !point(clipboard.point)) return notify('剪贴板引用的示教点已删除', true);
    if (project.steps.length >= 500) return notify('指令数量已达上限', true);
    edit(() => {
      line = project.steps.length ? line + 1 : 0;
      project.steps.splice(line, 0, clone(clipboard));
    });
    scrollLine(line);
  }
  function deleteLine() {
    if (locked() || !project.steps.length) return;
    const i = line;
    ask(
      '删除第 ' + (line + 1) + ' 步',
      fullName[project.steps[i].type] + ' · ' + describe(project.steps[i], true),
      '删除',
      () => edit(() => project.steps.splice(i, 1), '已删除指令，可撤销'),
      true,
    );
  }
  function stepMenu(el, i) {
    if (locked()) return;
    focusLine(i);
    popup(el, [
      ['编辑指令', () => stepDialog(i, true), '双击'],
      ['在前面插入', () => stepDialog(i)],
      ['在后面插入', () => stepDialog(i + 1)],
      null,
      ['上移', () => reorder(i, i - 1), 'Alt+↑', i === 0],
      ['下移', () => reorder(i, i + 1), 'Alt+↓', i === project.steps.length - 1],
      ['复制', copyLine, 'Ctrl+C'],
      ['粘贴至下方', pasteLine, 'Ctrl+V', !clipboard],
      null,
      ['删除指令', deleteLine, 'Del', false, true],
    ]);
  }
  function programMenu(el) {
    popup(el, [
      ['运行记录与数据', logs],
      ['导出轨迹 CSV', exportCSV, '', !data.length],
      null,
      ['撤销', () => undo(true), 'Ctrl+Z', locked() || !past.length],
      ['恢复', () => undo(false), 'Ctrl+Y', locked() || !future.length],
      ['粘贴指令', pasteLine, 'Ctrl+V', !clipboard || locked()],
      [
        '清空指令',
        () =>
          ask(
            '清空全部指令',
            '点位将保留，清空后可撤销。',
            '清空',
            () => edit(() => (project.steps = [])),
            true,
          ),
        '',
        locked() || !project.steps.length,
        true,
      ],
    ]);
  }
  const list = $('steps');
  list.addEventListener('dblclick', (e) => {
    const row = e.target.closest('.step');
    if (!locked() && row && !e.target.closest('button')) stepDialog(+row.dataset.line, true);
  });
  list.addEventListener('contextmenu', (e) => {
    const row = e.target.closest('.step');
    if (row) {
      e.preventDefault();
      stepMenu(row.querySelector('button'), +row.dataset.line);
    }
  });
  list.addEventListener('dragstart', (e) => {
    const r = e.target.closest('.step');
    if (!r || locked()) return e.preventDefault();
    drag = +r.dataset.line;
    e.dataTransfer.setData('text/plain', String(drag));
    e.dataTransfer.effectAllowed = 'move';
  });
  list.addEventListener('dragover', (e) => {
    if (drag === null) return;
    e.preventDefault();
    const r = e.target.closest('.step');
    $$('.drop').forEach((el) => el.classList.remove('drop'));
    r?.classList.add('drop');
  });
  list.addEventListener('drop', (e) => {
    e.preventDefault();
    const r = e.target.closest('.step');
    if (drag !== null && r) reorder(drag, +r.dataset.line);
    drag = null;
    $$('.drop').forEach((el) => el.classList.remove('drop'));
  });
  list.addEventListener('dragend', () => {
    drag = null;
    $$('.drop').forEach((el) => el.classList.remove('drop'));
  });
  // 运行管理：插值只改内存中的 q 和 grip，不调用设备接口。
  function checkView(result) {
    const list = (arr, cls) =>
      arr.length
        ? `<div class="notice ${cls}"><ul>${arr
            .slice(0, 20)
            .map((x) => '<li>' + esc(x) + '</li>')
            .join('')}</ul>${arr.length > 20 ? '另有 ' + (arr.length - 20) + ' 条' : ''}</div>`
        : '';
    return (
      list(result.errors, 'bad') +
      list(result.warnings, 'warn') +
      (!result.errors.length
        ? `<div class="notice">已检查 ${project.points.length} 个点位和 ${project.steps.length} 条指令。关节目标和模拟桌面高度检查通过。</div>`
        : '') +
      '<p>从当前模拟姿态检查。MoveJ 在关节空间采样，最大间隔为 0.5°。模拟桌面为基座 Z = 0 mm，仅检查夹爪 TCP，不代表真实的碰撞或可达性验证。</p>'
    );
  }
  function validate() {
    const r = P.check(project, q);
    setValidation(r.errors.length ? 'fail' : r.warnings.length ? 'warn' : 'ok');
    eventLog('程序校验 · ' + $('validation').textContent);
    return r;
  }
  function check() {
    const r = validate();
    modal('程序校验 · ' + $('validation').textContent, checkView(r));
  }
  function start(single, resumeOverride = false) {
    if (active()) return;
    if (mode === 'paused') {
      continuous = !single;
      pauseAfter = false;
      mode = 'running';
      eventLog(single ? '执行下一步' : '继续运行');
      beginLine();
      return;
    }
    const p = point('P1');
    if (
      !resumeOverride &&
      p &&
      project.steps.some((s) => s.type === 'move') &&
      p.q.some((v, i) => Math.abs(q[i] - v) > 0.05)
    ) {
      modal(
        '起始姿态与 P1 不一致',
        '<p>演练将从第 1 步开始。可以将模拟关节重置为 P1 后运行，也可以从当前位置重新校验并运行。</p>' +
          qGrid(q),
        '重置到 P1 后演练',
        () => {
          q = [...p.q];
          invalidate();
          render();
          start(single, true);
        },
        { aux: ['从当前位置演练', () => start(single, true)] },
      );
      return;
    }
    const r = validate();
    if (r.errors.length) {
      modal('暂时无法运行', checkView(r));
      return;
    }
    const go = () => {
      pc = 0;
      pauseAfter = false;
      continuous = !single;
      mode = 'running';
      runId++;
      runStart = performance.now();
      eventLog('第 ' + runId + ' 轮 · ' + (single ? '单步调试' : '连续演练'));
      beginLine();
    };
    if (r.warnings.length) modal('模拟路径高度提醒', checkView(r), '继续离线演练', go);
    else go();
  }
  function beginLine() {
    const s = project.steps[pc];
    line = pc;
    if (s.point) {
      selectPoint(s.point);
      scrollPoint(s.point);
    }
    renderSteps();
    scrollLine(pc);
    buttons();
    status(`第 ${pc + 1}/${project.steps.length} 步 · ${typeName[s.type]} ${describe(s)}`);
    eventLog(`${num(pc + 1)}　${typeName[s.type]}　${describe(s, true)}`);
    animate(s);
  }
  function manualMotion(s) {
    if (locked()) return;
    invalidate();
    mode = 'manual';
    runId++;
    runStart = performance.now();
    const msg = '手动 · ' + typeName[s.type] + ' ' + describe(s, true);
    eventLog(msg);
    status(msg);
    renderSteps();
    buttons();
    animate(s);
  }
  function animate(s) {
    const to = s.type === 'move' ? [...point(s.point).q] : [...q],
      dest = s.width ?? grip;
    const span = Math.max(...q.map((v, i) => Math.abs(v - to[i])));
    const speed = Math.min(project.speed, s.speed ?? project.speed);
    // 教学用时间缩放，采用五次平滑插值，首末速度和加速度均为零。
    const duration =
      s.type === 'move'
        ? Math.max(260, (span * 1000) / (speed * 5))
        : s.type === 'wait'
          ? s.seconds * 1000
          : s.type === 'comment'
            ? 160
            : Math.max(260, (Math.abs(grip - dest) * 1000) / (speed * 11));
    job = { s, from: [...q], to, width: grip, dest, start: performance.now(), duration, speed, last: 0 };
    sample('开始');
    raf = requestAnimationFrame(frame);
  }
  function frame(t) {
    if (!job) return;
    const j = job;
    const u = Math.min(1, Math.max(0, (t - j.start) / j.duration)),
      a = u * u * u * (10 - 15 * u + 6 * u * u);
    q = j.from.map((v, i) => v + a * (j.to[i] - v));
    grip = j.width + a * (j.dest - j.width);
    if (u >= 1) {
      q = j.to;
      grip = j.dest;
    }
    readings();
    $('progress').style.width = (mode === 'manual' ? u : (pc + u) / project.steps.length) * 100 + '%';
    if (u >= 1) {
      sample('到达');
      job = null;
      finishStep();
      return;
    }
    if (t - j.last >= 50) {
      sample('执行');
      j.last = t;
    }
    raf = requestAnimationFrame(frame);
  }
  function finishStep() {
    if (mode === 'manual') {
      status('手动操作完成 · 离线演练');
      mode = 'idle';
      $('progress').style.width = '0%';
      buttons();
      return;
    }
    pc++;
    if (pc >= project.steps.length) {
      mode = 'complete';
      line = 0;
      pauseAfter = false;
      const msg = `演练完成 · ${pc} 步 · ${((performance.now() - runStart) / 1000).toFixed(1)} s`;
      status(msg);
      eventLog(msg);
      renderSteps();
      buttons();
      return;
    }
    if (!continuous || pauseAfter) {
      mode = 'paused';
      pauseAfter = false;
      status(`完成第 ${pc} 步 · 下一步 ${pc + 1} / ${project.steps.length}`);
      eventLog('本步完成 · 等待继续');
      renderSteps();
      scrollLine(pc);
      buttons();
      return;
    }
    beginLine();
  }
  function pause() {
    if (mode !== 'running' || !continuous) return;
    pauseAfter = !pauseAfter;
    buttons();
    status(pauseAfter ? '将在第 ' + (pc + 1) + ' 步完成后暂停' : '继续运行 · 第 ' + (pc + 1) + ' 步');
  }
  function stop() {
    if (!locked()) return;
    cancelAnimationFrame(raf);
    if (job) sample('停止');
    job = null;
    q = q.map(dp);
    grip = dp(grip);
    invalidate();
    status('演练已停止 · 保留当前模拟姿态');
    eventLog('停止程序 · 已取消后续动作');
    render();
  }

  // 记录虚拟轨迹，导出 UTF-8 BOM，方便用表格软件打开。
  const qNames = Array.from({ length: 7 }, (_, i) => 'J' + (i + 1) + '_deg');
  const tcpNames = ['TCP_X_mm', 'TCP_Y_mm', 'TCP_Z_mm', 'TCP_Rx_deg', 'TCP_Ry_deg', 'TCP_Rz_deg'];
  function sample(state) {
    const { s, to, dest, speed } = job;
    data.push([
      new Date().toISOString(),
      runId,
      Math.round(performance.now() - runStart),
      mode === 'manual' ? 0 : pc + 1,
      s.type,
      s.point || '',
      state,
      speed,
      ...to.map(dp),
      ...q.map(dp),
      ...K.fk(q).map(dp),
      dp(dest),
      dp(grip),
      s.force ?? '',
    ]);
    if (data.length > 50000) {
      data.splice(0, 1000);
      dropped += 1000;
    }
  }
  function csv(name, rows) {
    const cell = (v) => {
      if (typeof v === 'number') return String(v);
      const t = String(v ?? '');
      return '"' + (/^[\t\r\n =+\-@]/.test(t) ? "'" : '') + t.replaceAll('"', '""') + '"';
    };
    download(name + '.csv', '\uFEFF' + rows.map((row) => row.map(cell).join(',')).join('\r\n'), 'text/csv');
    notify('已发起 CSV 下载');
  }
  function exportCSV() {
    if (!data.length) return notify('运行程序后可导出轨迹');
    csv(project.name + '_离线轨迹', [
      [
        'UTC',
        '轮次',
        '本轮经过_ms',
        '步骤_0为手动',
        '指令',
        '点位',
        '阶段',
        '模拟速度_pct',
        ...qNames.map((s) => '目标_' + s),
        ...qNames.map((s) => '模拟_' + s),
        ...tcpNames,
        '目标开度_mm',
        '模拟开度_mm',
        '模拟夹持力_N',
      ],
      ...data,
    ]);
  }
  function exportPoints(p) {
    csv(project.name + '_' + (p ? p.id : '示教点'), [
      ['编号', '名称', ...qNames, ...tcpNames, '开度_mm', '备注', 'UTC'],
      ...(p ? [p] : project.points).map((x) => [
        x.id,
        x.name,
        ...x.q,
        ...K.fk(x.q).map(dp),
        x.grip,
        x.note,
        x.createdAt,
      ]),
    ]);
  }
  // 根据当前会话中某轮采样绘图。纵轴为模拟数据，横轴为本轮经过的时间（含暂停）。
  // 导入导出只使用数据记录，不保存 SVG。
  function plotRun(rows, container) {
    const names = [
      'TCP 高度 Z (mm)',
      'TCP 横向 X (mm)',
      'TCP 纵向 Y (mm)',
      '夹爪开度 (mm)',
      ...qNames.map((_, i) => '关节 J' + (i + 1) + ' (°)'),
    ];
    const columns = [24, 22, 23, 29, 15, 16, 17, 18, 19, 20, 21];
    const runs = [...new Set(rows.map((r) => r[1]))].reverse();
    container.innerHTML = `<div class="plotbar">
 <select id="roundPick" aria-label="演练轮次">${runs.map((id) => `<option value="${id}">第 ${id} 轮</option>`).join('')}</select>
 <select id="metricPick" aria-label="曲线指标">${names.map((v, i) => `<option value="${i}">${v}</option>`).join('')}</select></div>
 <div id="chart"></div><div id="cursorNote" class="subtle"></div>`;
    function draw() {
      const records = rows.filter((r) => r[1] === +$('roundPick').value);
      const metric = +$('metricPick').value,
        k = columns[metric],
        units = metric >= 4 ? '°' : 'mm';
      const values = records.map((r) => r[k]);
      const t0 = records[0][2],
        t1 = Math.max(t0 + 1, records.at(-1)[2]);
      const max = Math.max(...values),
        min = Math.min(...values),
        pad = Math.max(0.5, (max - min) * 0.1);
      const yMax = max + pad,
        yMin = min - pad;
      const x = (t) => 58 + (552 * (t - t0)) / (t1 - t0),
        y = (v) => 12 + (122 * (yMax - v)) / (yMax - yMin);
      const grid = Array.from({ length: 4 }, (_, i) => {
        const gy = 12 + (122 * i) / 3,
          t = t0 + ((t1 - t0) * i) / 3;
        return `<path d="M58 ${gy}H610" stroke="#d9e2ee"/><text x="51" y="${gy + 4}" text-anchor="end">${(yMax - ((yMax - yMin) * i) / 3).toFixed(1)}</text><text y="154" x="${x(t)}" text-anchor="middle">${(t / 1000).toFixed(2)} s</text>`;
      }).join('');
      const marks = records.filter((r) => r[6] === '到达');
      const dots =
        marks.length > 60
          ? ''
          : marks
              .map(
                (r) =>
                  `<circle cx="${x(r[2])}" cy="${y(r[k])}" r="3.2" fill="#fff" stroke="#1555ed" stroke-width="2"/>`,
              )
              .join('');
      const line = records.map((r) => x(r[2]).toFixed(2) + ',' + y(r[k]).toFixed(2)).join(' ');
      $('chart').innerHTML =
        `<svg viewBox="0 0 648 163" role="img" aria-label="${names[metric]}模拟曲线">${grid}
   <polyline points="${line}" stroke="#0b55ed" fill="none" stroke-width="2.5" stroke-linejoin="round"/>${dots}
   <g id="hoverline" visibility="hidden"><path id="hoverpath" stroke="#456cae" stroke-dasharray="3 3"/><circle id="hoverpoint" r="4" fill="#0745e4"/></g></svg>`;
      const summary = () => {
        text(
          'cursorNote',
          `最小 ${min.toFixed(2)} ${units}　最大 ${max.toFixed(2)} ${units}　·　经过时间含暂停`,
        );
        $('hoverline').setAttribute('visibility', 'hidden');
      };
      summary();
      $('chart').onpointermove = (e) => {
        const rect = $('chart').getBoundingClientRect();
        const at = t0 + ((t1 - t0) * (((e.clientX - rect.left) * 648) / rect.width - 58)) / 552;
        let lo = 0,
          hi = records.length - 1;
        while (lo < hi) {
          const m = (lo + hi) >> 1;
          if (records[m][2] < at) lo = m + 1;
          else hi = m;
        }
        const r = lo > 0 && at - records[lo - 1][2] < records[lo][2] - at ? records[lo - 1] : records[lo];
        const xp = x(r[2]);
        $('hoverline').setAttribute('visibility', 'visible');
        $('hoverpath').setAttribute('d', `M${xp} 10V134`);
        $('hoverpoint').setAttribute('cx', xp);
        $('hoverpoint').setAttribute('cy', y(r[k]));
        text(
          'cursorNote',
          `${(r[2] / 1000).toFixed(2)} s　·　${r[3] ? '第 ' + r[3] + ' 步' : '手动'}　${typeName[r[4]]} ${r[5]}　·　${r[k].toFixed(2)} ${units}`,
        );
      };
      $('chart').onpointerleave = summary;
    }
    $('roundPick').onchange = draw;
    $('metricPick').onchange = draw;
    draw();
  }

  function logs() {
    modal(
      '运行记录 · 离线演练',
      `<p>当前会话已保留 ${data.length} 条模拟轨迹采样。${dropped ? '已移除最早的 ' + dropped + ' 条采样。' : ''}切换项目或关闭页面前请导出需要的数据。</p>
 <div id="plotRun" hidden></div><div class="scroll logScroll"><table class="infoTable"><thead><tr><th>本地时间</th><th>事件 · 最近 500 条</th></tr></thead><tbody>${log.map(([t, m]) => `<tr><td>${t}</td><td>${esc(m)}</td></tr>`).join('')}</tbody></table></div>`,
      '关闭',
      null,
      { wide: true, aux: data.length ? ['导出轨迹 CSV', exportCSV] : null },
    );
    if (data.length) {
      $('plotRun').hidden = false;
      plotRun(data.slice(), $('plotRun'));
    }
  }
  function help() {
    modal(
      'NERO 示教器 · 快速上手',
      `<div class="notice">离线版只操作模拟数值，不访问 CAN、相机或网络。</div>
 <ol><li>先用「校验」检查示例，再单步执行第 1 步。点击「继续」完成余下动作。</li>
 <li>点选 J1～J7 或示意图中的关节。用 ± 调整，点击角度可直接输入。切换「实时坐标」观察 TCP 或法兰数值。</li>
 <li>点「记录点位」保存当前模拟姿态。点击名称仅查看，点右侧 ··· 可覆盖、移动或追加到程序。</li>
 <li>「添加指令」默认追加到末尾。双击指令可编辑，拖动或用 ··· 菜单调整顺序。选中一行不会改变运行起点。</li>
 <li>运行和暂停期间禁止修改。要编辑请先点「停止程序」，当前模拟姿态会保留。</li>
 <li>点顶部项目名可新建、打开、恢复示例及导出点位。「保存」下载 JSON。「运行记录」导出离线 CSV。</li></ol>
 <p>快捷键　Ctrl+S 保存　Ctrl+O 打开　Ctrl+Z / Y 撤销与恢复　Ctrl+C / V 复制与粘贴指令　Alt+↑ / ↓ 调序　Esc 退出弹窗或停止模拟。</p>
 <p>静态示意图仅辅助认识关节。离线演练不模拟真实接触、物块动力学和连杆碰撞，示例点位不能直接用于实机。</p>`,
      '知道了',
      null,
      { wide: true },
    );
  }
  function about() {
    modal(
      '设备状态 · 仅限离线演练',
      `<div class="notice">此版本不含设备连接功能。所有读数和动作均由本地模型生成，不发送任何运动指令。</div><table class="infoTable"><tr><td>模型</td><td>NERO · 七轴</td></tr><tr><td>通信</td><td>未连接，不加载硬件驱动</td></tr><tr><td>夹爪</td><td>模拟开度 0～70 mm</td></tr><tr><td>工具平移</td><td>[175, 0, −23.5] mm</td></tr><tr><td>工具姿态</td><td>[−90, 0, −90] °</td></tr></table>
 <p>使用「实时坐标」检查虚拟姿态。程序以关节角作为运动依据，夹爪开合需单独编排。</p>`,
      '关闭',
      null,
      { aux: ['快速上手', help] },
    );
  }
  function buttons() {
    const busy = locked(),
      running = mode === 'running',
      paused = mode === 'paused';
    const editable = [
      'open',
      'close',
      'record',
      'pose',
      'angle',
      'add',
      'speed',
      'gripSettings',
      'stepMenu',
    ];
    for (const b of $$('[data-act]')) {
      const a = b.dataset.act;
      if (editable.includes(a)) b.disabled = busy;
      else if (a === 'undo' || a === 'redo') b.disabled = busy || !(a === 'undo' ? past : future).length;
      else if (a === 'run' || a === 'step') b.disabled = active() || !project.steps.length;
      else if (a === 'check') b.disabled = busy;
      else if (a === 'stop') b.disabled = !busy;
      else if (a === 'pause') b.disabled = !running || !continuous;
      else if (a === 'inc') {
        b.classList.toggle('chosen', increment === +b.dataset.n);
        b.disabled = busy;
      }
    }
    text('runLabel', paused ? '继续' : '运行');
    text('pauseLabel', pauseAfter ? '取消暂停' : '本步后暂停');
    text('logLabel', data.length ? '运行记录 · 曲线' : '运行记录');
    readings();
  }
  function render() {
    text('projectName', project.name);
    text('dirty', dirty ? '•' : '');
    text('speed', project.speed + '%');
    renderView();
    renderPoints();
    renderSteps();
    buttons();
  }
  const actions = {
    project: (el) => projectMenu(el),
    save,
    about,
    help,
    inc: (b) => {
      increment = +b.dataset.n;
      buttons();
    },
    joint: (b) => chooseJoint(+b.dataset.i),
    jog: (b) => jog(+b.dataset.i, +b.dataset.d),
    angle: (b) => poseDialog(+b.dataset.i),
    pose: () => poseDialog(),
    gripSettings,
    open: () => manualMotion({ type: 'open', width: gripPreset.open }),
    close: () => manualMotion({ type: 'close', width: gripPreset.close, force: gripPreset.force }),
    toggleView: () => {
      showCoords = !showCoords;
      renderView();
    },
    tcp: () => {
      tcp = true;
      renderView();
    },
    flange: () => {
      tcp = false;
      renderView();
    },
    record: () => editPoint('record'),
    pickPoint: (b) => pointDetails(point(b.dataset.id)),
    pointMenu: (b) => pointMenu(b, point(b.dataset.id)),
    undo: () => undo(true),
    redo: () => undo(false),
    add: () => stepDialog(),
    stepMenu: (b) => stepMenu(b, +b.dataset.i),
    programMenu,
    logs,
    speed: changeSpeed,
    check,
    step: () => start(true),
    run: () => start(false),
    pause,
    stop,
  };
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-act]');
    if (b && !b.disabled) {
      actions[b.dataset.act]?.(b);
      return;
    }
    const row = e.target.closest('.step');
    if (row) focusLine(+row.dataset.line);
  });
  document.addEventListener('keydown', (e) => {
    if (dlg.open) return;
    if (!menu.hidden) {
      if (e.key === 'Escape') {
        hideMenu();
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const bs = [...menu.querySelectorAll('button:enabled')];
        if (bs.length)
          bs[
            (bs.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length
          ].focus();
        e.preventDefault();
        return;
      }
      if (e.key === 'Tab') hideMenu();
      return;
    }
    if (e.repeat && (e.key === ' ' || e.key === 'Enter')) {
      e.preventDefault();
      return;
    }
    const k = e.key.toLowerCase(),
      ctrl = e.ctrlKey || e.metaKey;
    if (k === 'escape' && locked()) {
      stop();
      return;
    }
    if (k === 'f1') {
      e.preventDefault();
      help();
      return;
    }
    if (ctrl && k === 's') {
      e.preventDefault();
      save();
      return;
    }
    if (locked()) return;
    if (ctrl && ['o', 'z', 'y', 'c', 'v'].includes(k)) {
      e.preventDefault();
      ({ o: openProject, z: () => undo(!e.shiftKey), y: () => undo(false), c: copyLine, v: pasteLine })[
        k
      ]();
      return;
    }
    if (k === 'delete') deleteLine();
    if (k === 'arrowup' || k === 'arrowdown') {
      e.preventDefault();
      const next = line + (k === 'arrowup' ? -1 : 1);
      if (e.altKey) reorder(line, next);
      else focusLine(next, true);
    }
  });
  buildJoints();
  reset(project);
})();
