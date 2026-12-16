'use strict';

function showCorrelation() {
  const form = $('corrForm');
  if (form.onsubmit) return;
  const dataset = $('corrDataset'), source = $('corrSource');
  const samples = $('corrSamples'), runs = $('corrRuns');
  const status = $('corrSummary'), matrices = $('corrMatrices');
  const titles = {kendall:'Kendall Tau（τ-b）', spearman:'Spearman Rho（ρ）'};
  const saved = memory.get('correlation', {});
  dataset.value = saved.dataset || 'NAS201-C10';
  samples.value = saved.samples || 5000;
  runs.value = saved.runs || 3;
  const presets = ['archive','fixed','file','both'];
  const names = {archive:'Archive 2', file:'讀檔'};
  const isDefault = name => !['grad_norm','fisher','grasp'].includes(name);
  const controls = [];
  let report, revision = 0;

  function preset(config, key) {
    return key === 'both' ? config.choices : [config[key] || config.archive];
  }
  for (const [name, config] of Object.entries(info.correlation)) {
    const row = el('div'), label = el('label'), box = el('input');
    box.type = 'checkbox';
    box.value = name;
    box.checked = saved.metric_sources ? Object.hasOwn(saved.metric_sources,name) : saved.extra || isDefault(name);
    label.append(box,name);
    row.append(label);
    const previous = saved.choices?.[name] || saved.metric_sources?.[name];
    const restored = config.choices.filter(s => Array.isArray(previous) ? previous.includes(s) : previous === s);
    const control = {name,config,box,row,inputs:[],selected:restored.length ? restored : preset(config,saved.source)};
    if (config.choices.length === 1) {
      row.append(el('small','僅 ' + names[config.choices[0]]));
    } else {
      for (const key of config.choices) {
        const option = el('label'), input = el('input');
        option.className = 'corr-source';
        input.type = 'checkbox';
        input.value = key;
        input.setAttribute('aria-label',name + ' ' + names[key]);
        input.onchange = () => {
          const checked = control.inputs.filter(i => i.checked).map(i => i.value);
          box.checked = checked.length > 0;
          // Remember the last choice if the metric is later re-enabled.
          if (checked.length) control.selected = checked;
        };
        option.append(input,names[key]);
        row.append(option);
        control.inputs.push(input);
      }
    }
    controls.push(control);
    $('corrChoices').append(row);
  }
  function choices(selectedOnly) {
    return Object.fromEntries(controls.filter(c => !selectedOnly || c.box.checked).map(c => [c.name,c.selected]));
  }
  function syncControls() {
    for (const {box,inputs,selected,row} of controls) {
      for (const input of inputs) input.checked = box.checked && selected.includes(input.value);
      row.classList.toggle('off',!box.checked);
    }
    const active = controls.filter(c => c.box.checked);
    const count = active.reduce((n,c) => n + c.selected.length,0);
    $('corrSelected').textContent = '已選 ' + active.length + ' / ' + controls.length + ' 個指標 · ' + count + ' 欄';
    source.value = presets.find(key => controls.every(c => c.selected.join() === preset(c.config,key).join())) || 'custom';
    return count;
  }
  function selection() {
    return {dataset:dataset.value, source:source.value, samples:samples.valueAsNumber, runs:runs.valueAsNumber,
            metric_sources:choices(true)};
  }
  form.snapshot=()=>({...selection(),choices:choices(false)});
  function invalidate() {
    revision++;
    report = null;
    matrices.replaceChildren();
    $('corrPairs').hidden = true;
    $('corrMeta').hidden = $('corrProgress').hidden = true;
    $('corrPng').disabled = $('corrCsv').disabled = true;
    const enough = syncControls() >= 2;
    if(revision>1&&samples.validity.valid&&runs.validity.valid){
      memory.set('correlation',form.snapshot());
      saveView();
    }
    $('corrCalculate').disabled = !enough;
    status.textContent = enough ? '按「更新矩陣」套用設定。' : '請至少勾選兩欄，可選同一指標的兩個來源。';
    status.className = '';
  }
  async function calculate() {
    runs.max=dataset.value==='NAS101'?6:31;
    if(runs.valueAsNumber>Number(runs.max))runs.value=runs.max;
    invalidate();
    const id = revision;
    if ($('corrCalculate').disabled || !form.reportValidity()) return;
    $('corrCalculate').disabled = true;
    $('corrProgress').hidden = false;
    status.textContent = dataset.value + ' · 正在讀取隨機搜尋紀錄並計算相關係數…';
    try {
      const data = await api('correlation', selection());
      if (id !== revision) return;
      report = data;
      render();
    } catch (e) {
      if (id !== revision) return;
      status.className = 'error';
      status.textContent = e.message;
    } finally {
      if (id === revision) {
        $('corrProgress').hidden = true;
        $('corrCalculate').disabled = false;
      }
    }
  }
  function color(value) {
    if (value == null) return '#fff';
    const from = [255,236,142], to = value < 0 ? [248,104,107] : [99,190,123];
    return 'rgb(' + from.map((v,i) => Math.round(v + (to[i]-v)*Math.abs(value))).join(',') + ')';
  }
  function display(value, diagonal) {
    return diagonal ? '—' : value == null ? 'N/A' : value.toFixed(4);
  }
  function summary() {
    return report.dataset + ' · 隨機搜尋 · 每個 run ' + report.samples.toLocaleString() + ' 筆 · '
      + report.runs.length + ' runs · seed ' + report.runs.map(r => r.seed).join('、');
  }
  function caption(id) {
    const src = report.sources[id];
    return src.metric + ' · ' + src.kind;
  }
  function renderPairs() {
    const rows = $('corrPairRows');
    rows.replaceChildren();
    const first = new Map();
    report.metrics.forEach((id,j) => {
      const name = report.sources[id].metric;
      if (!first.has(name)) {first.set(name,j);return;}
      const i = first.get(name), tr = rows.insertRow(), th = el('th',name);
      th.scope = 'row';
      tr.append(th);
      for (const kind of Object.keys(titles)) {
        const value = report[kind][i][j], cell = tr.insertCell();
        cell.textContent = display(value,false);
        cell.style.backgroundColor = color(value);
        if (value != null) cell.title = value.toFixed(7);
      }
      const counts = report.counts[i][j] || [], cell = tr.insertCell();
      cell.textContent = counts.length + ' / ' + report.runs.length;
      cell.title = counts.length ? '有效筆數 ' + counts.join('、') : '沒有可計算的 run';
    });
    $('corrPairs').hidden = !rows.children.length;
  }
  function matrix(kind) {
    const block = el('section'), head = el('div'), legend = el('div');
    head.className = 'section-head';
    legend.className = 'corr-legend';
    legend.append('−1',el('i'),'0',el('i'),'+1');
    head.append(el('h2',titles[kind]), legend);
    const scroll = el('div'), table = el('table'), header = table.createTHead().insertRow();
    scroll.className = 'corr-scroll';
    scroll.tabIndex = 0;
    table.setAttribute('aria-label',report.dataset + ' ' + titles[kind]);
    const labels = report.metrics;
    header.append(el('th','指標'));
    for (const id of labels) {
      const src = report.sources[id], th = el('th',src.metric), badge = el('small',src.kind);
      th.scope = 'col';
      th.title = src.detail;
      badge.className = src.kind === '讀檔' ? 'read' : 'archive';
      th.append(badge);
      header.append(th);
    }
    const body = table.createTBody();
    for (const row of labels) {
      const src = report.sources[row], tr = body.insertRow(), label = el('th',src.metric), i = labels.indexOf(row);
      label.scope = 'row';
      if (row !== src.metric) {
        const badge = el('small',src.kind);
        badge.className = 'corr-row-source ' + (src.kind === '讀檔' ? 'read' : 'archive');
        label.append(badge);
      }
      tr.append(label);
      for (const col of labels) {
        const j = report.metrics.indexOf(col), value = report[kind][i][j];
        const cell = tr.insertCell(), counts = report.counts[i][j];
        cell.textContent = display(value,i===j);
        cell.style.backgroundColor = color(value);
        if (i !== j && src.metric === report.sources[col].metric) cell.className = 'paired';
        if (i !== j) cell.title = caption(row) + ' × ' + caption(col) + ' · ' + (counts ?
          value.toFixed(7) + ' · ' + counts.length + ' runs · 有效筆數 ' + counts.join('、') : '沒有可計算的 run');
      }
    }
    scroll.append(table);
    block.append(head,scroll);
    return block;
  }
  function render() {

    status.textContent = summary() + '（此批次共 ' + report.available + ' runs）';
    const missing = Object.entries(report.known_missing).map(([id,n]) => caption(id) + ' ' + n + ' 筆');
    $('corrMissing').textContent = missing.length ?
      'Suite-Zero 已知缺分按最差分數計入。' + missing.join('、') + '。' : '';
    $('corrFiles').textContent = [report.batch,
      ...report.runs.map(r => 'Run #' + r.run + ' · seed ' + r.seed + ' · ' + r.unique + ' 個不重複架構 · ' + r.file),
      '', ...report.metrics.map(id => caption(id) + ' · ' + report.sources[id].detail)
    ].join('\n');
    $('corrMeta').hidden = false;
    renderPairs();
    matrices.replaceChildren(...Object.keys(titles).map(matrix));
    $('corrPng').disabled = $('corrCsv').disabled = false;
  }
  function filename() {
    return [report.dataset,'correlation',report.source,report.runs.length+'runs',report.samples+'eval'].join('_');
  }
  function download(blob, name) {
    const a = el('a');
    a.download = name;
    a.href = URL.createObjectURL(blob);
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  function csv() {
    const rows = [['dataset','batch','seeds','samples_per_run','metric_a','source_a','detail_a',
      'metric_b','source_b','detail_b','kendall_tau_b','spearman_rho','valid_runs','valid_samples']];
    const names = report.metrics;
    for (const [index,a] of names.entries()) {
      for (const b of names.slice(index+1)) {
        const i = report.metrics.indexOf(a), j = report.metrics.indexOf(b);
        const counts = report.counts[i][j] || [];
        rows.push([report.dataset,report.batch,report.runs.map(r=>r.seed).join('|'),report.samples,
          report.sources[a].metric,report.sources[a].kind,report.sources[a].detail,
          report.sources[b].metric,report.sources[b].kind,report.sources[b].detail,
          report.kendall[i][j],report.spearman[i][j],counts.length,counts.join('|')]);
      }
    }
    const text = rows.map(row=>row.map(v=>'"'+String(v ?? '').replaceAll('"','""')+'"').join(',')).join('\r\n');
    download(new Blob(['\ufeff',text],{type:'text/csv;charset=utf-8'}),filename()+'.csv');
  }
  function png() {
    const names = report.metrics, width = Math.max(118, Math.ceil(640/names.length)), height = 30, left = 215;
    const w = left + width*names.length + 24, h = 128 + height*names.length;
    const canvas = el('canvas'), ctx = canvas.getContext('2d');
    canvas.width = w*2;
    canvas.height = (h*2+90)*2;
    ctx.scale(2,2);
    ctx.fillStyle = '#fff';
    ctx.fillRect(0,0,w,h*2+90);
    function text(value,x,y,font='16px',ink='#142a27') {
      ctx.fillStyle = ink;
      ctx.font = font + ' "Segoe UI", "Microsoft JhengHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(value,x,y,w-48);
    }
    text(summary(),w/2,36,'bold 23px');
    for (const [n,kind] of Object.keys(titles).entries()) {
      const top = n*h+158;
      text(titles[kind] + ' 相關係數矩陣',w/2,top-70,'bold 28px','#ad4c21');
      for (const [a,row] of names.entries()) {
        const i = report.metrics.indexOf(row), y = top+a*height;
        const mid = left+(a+.5)*width;
        const src = report.sources[row];
        text(src.metric,mid,top-32,'bold 16px');
        text(src.kind,mid,top-10,'14px',src.kind === '讀檔' ? '#275e9b' : '#116558');
        text(row === src.metric ? row : caption(row),left/2,y+21);
        for (const [b,col] of names.entries()) {
          const j = report.metrics.indexOf(col), value = report[kind][i][j], x = left+b*width;
          ctx.fillStyle = color(value);
          ctx.fillRect(x,y,width,height);
          text(display(value,i===j),x+width/2,y+21);
        }
      }
    }
    text('逐 run 計算後取平均 · 最小化方向 · ' + ($('corrMissing').textContent || '保留重複評估'),w/2,h*2+64);
    const name = filename()+'.png';
    canvas.toBlob(blob => blob ? download(blob,name) : message('無法產生矩陣 PNG。'));
  }
  form.onsubmit = event => {event.preventDefault();calculate();};
  samples.oninput = runs.oninput = invalidate;
  dataset.onchange = calculate;
  source.onchange = () => {
    for (const c of controls) c.selected = preset(c.config,source.value);
    calculate();
  };
  $('corrChoices').onchange = invalidate;
  for (const [id,check] of [['corrAll',()=>true],['corrNone',()=>false],['corrDefault',isDefault]]) {
    $(id).onclick = () => {
      for (const c of controls) c.box.checked = check(c.name);
      invalidate();
    };
  }
  $('corrCsv').onclick = csv;
  $('corrPng').onclick = png;
  return calculate();
}
