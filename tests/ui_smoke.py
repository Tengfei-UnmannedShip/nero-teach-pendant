"""Playwright 离线验收。在项目根目录运行。设置 NERO_BROWSER 以指定本机 Chromium。"""
import json
import csv
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
with TemporaryDirectory() as tmp, sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('NERO_BROWSER') or None,args=['--disable-gpu'])
    ctx=browser.new_context(locale='zh-CN', viewport={'width':1366,'height':700},offline=True)
    page=ctx.new_page()
    page.set_default_timeout(4200)
    errors=[]
    page.on('pageerror', lambda e:errors.append(str(e)))
    page.on('request',lambda r:errors.append(r.url[:200]) if r.url.startswith(('http:', 'https:')) else None)
    page.goto((ROOT/'NERO_V1.0.html').as_uri())
    L=page.locator
    def button(key):return L('[data-act="'+key+'"]').first
    def act(key):button(key).click()
    def ok():L('#submit').click()
    def menu(label):L('#menu').get_by_text(label,exact=True).first.click()
    def step_menu(i):L('.step').nth(i-1).locator('button').click()
    def field(name):return L('#form [name="'+name+'"]')
    def until(s,timeout=5000):
        for _ in range(timeout//50):
            if page.evaluate(s):return
            page.wait_for_timeout(50)
        raise AssertionError((s,errors,L("#status").inner_text()))
    def download(func,file):
        with page.expect_download() as dl:func()
        path=Path(tmp)/file
        dl.value.save_as(path)
        return path
    def load(s):L('#file').set_input_files({'name':'course.json','mimeType':'application/json','buffer':s.encode()})
    assert L('.point').count()==5 and L('.step').count()==11
    assert L('#a3').inner_text()=='105.7°'
    act('about');ok()
    act('help');ok()
    act('toggleView')
    assert '285.04' in L('#coordNumbers').inner_text()
    act('flange');assert '285.04' not in L('#coordNumbers').inner_text()
    act('tcp')
    act('check');assert '已检查' in L('#dialog').inner_text();ok()
    act('step');until("document.querySelector('#runLabel').textContent==='继续'")
    assert not button('record').is_enabled()
    act('run');act('pause')
    until("document.querySelector('#runLabel').textContent==='继续'")
    assert '完成第 2 步' in L('#status').inner_text()
    act('run')
    until("document.querySelector('#status').textContent.includes('演练完成')",22000)
    assert L('.step.done').count()==11 and L('#currentGrip').inner_text()=='60 mm'
    act('logs')
    assert L('#chart svg').count()==1
    L('#metricPick').select_option('4')
    L('#chart').hover()
    assert '°' in L('#cursorNote').inner_text()
    trace=download(lambda:L('#aux').click(),'log.csv')
    with trace.open(encoding='utf-8-sig') as f: rows=list(csv.reader(f))
    assert all(len(r)==len(rows[0]) for r in rows)
    assert [int(r[3]) for r in rows if r[6]=='到达']==list(range(1,12))
    assert any(r[3]=='4' and r[-2]=='35' for r in rows)
    print('11 steps, pause/resume, TCP, CSV:',len(rows)-1,'samples')
    act('run');page.wait_for_timeout(420);act('stop')
    assert not button('stop').is_enabled() and '停止' in L('#status').inner_text()
    r=L('#a1').inner_text();page.wait_for_timeout(260);assert L('#a1').inner_text()==r
    act('toggleView')
    L('#j3 .jog').last.click()
    act('pose')
    field('q3').fill('125');ok();assert L('dialog').is_visible()
    field('q3').fill('123');ok();assert L('#j3 .jog').last.is_disabled()
    L('#j3 .jog').first.click();assert L('#a3').inner_text()=='122.5°'
    act('gripSettings');field('c').fill('21');ok();act('close')
    until("document.querySelector('#currentGrip').textContent==='21 mm' && !document.querySelector('[data-act=open]').disabled")
    act('record');field('title').fill('测试点 <1>');ok()
    assert L('.point').count()==6
    L('.point').last.locator('.pointName').click();assert '测试点 <1>' in L('#dialog').inner_text();ok()
    L('.point').last.locator('.more').click();menu('追加到程序')
    assert L('.step').count()==12
    L('.point').last.locator('.more').click();menu('删除点位')
    assert '引用' in L('dialog').inner_text();ok()
    act('add');field('type').select_option('comment');field('note').fill('实验注释');ok()
    L('.step').last.dblclick();field('note').fill('修改后的注释');ok()
    step_menu(13);menu('上移')
    assert '修改后的注释' in L('.step').nth(11).inner_text()
    page.keyboard.press('Control+c');page.keyboard.press('Control+v')
    assert L('.step').count()==14
    act('undo');assert L('.step').count()==13
    act('redo');assert L('.step').count()==14
    step_menu(13);menu('删除指令');ok()
    saved=download(lambda:act('save'),'project.json')
    obj=json.loads(saved.read_text(encoding='utf-8'))
    assert len(obj['steps'])==13 and obj['points'][-1]['q'][3]==122.5
    act('project')
    pts=download(lambda:menu('导出示教点 CSV'),'points.csv')
    assert len(pts.read_text(encoding='utf-8-sig').splitlines())==7
    act('project');menu('新建项目');field('title').fill('离线实验');ok()
    assert L('.step').count()==L('.point').count()==0
    act('check');assert '至少' in L('#dialog').inner_text();ok()
    load('{"bad":true}');L('#submit').wait_for();assert '无法打开' in L('#dialog').inner_text();ok()
    assert L('.point').count()==0
    load(saved.read_text(encoding='utf-8'))
    L('#submit').wait_for();ok()
    assert L('.step').count()==13 and L('.point').count()==6
    act('project');menu('载入方块取放示例')
    assert L('.point').count()==5
    L('.point').nth(1).locator('.more').click();menu('移动到此点');ok()
    until("document.querySelector('#status').textContent.includes('手动操作完成')")
    assert L('#a0').inner_text()=='20.6°'
    act('run');assert '起始姿态' in L('#dialog').inner_text();ok()
    act('stop')
    assert not errors,errors
    print('Jog, limit, stop, point CRUD, edit, undo, redo, project IO, zero external requests: OK')
    browser.close()
