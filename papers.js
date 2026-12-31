'use strict';
const paperLibrary=(()=>{
  const host=$('papers'),personalKey='johnny-papers-personal-v1';
  const labels={list:'論文列表',analysis:'研究分析',comparison:'實驗比較',stars:'我的最愛',answers:'我的答案'};
  const topics=paperTopics;
  const researchFields=['研究優先度','研究筆記','基準適合度','基準配對實驗','搬移實驗規劃'];
  const filters={q:'',versions:'',roles:'',tags:'',year:'',authors:'',venue:'',access:'',order:'desc',...topics.dimensions};
  const defaults={tab:'list',onlyStars:false,...filters,...paperComparison.defaults};
  let compareOnLoad=new URLSearchParams(location.search).get('compare');
  const e=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const wording=s=>s.replaceAll('支配','凌越');
  const norm=s=>wording(s.normalize('NFKC').toLowerCase().replace(/[\s‐–—\-_.,，、]/g,''));
  // Only adapt editorial text. Keep citations, reader files and personal notes intact.
  function displayPaper(p){
    const textFields=row=>Object.fromEntries(Object.entries(row).map(([k,v])=>[k,typeof v==='string'?wording(v):v]));
    const item={...p,name:wording(p.name),summary:wording(p.summary),fields:textFields(p.fields)};
    if(p.research){
      const r=item.research={...p.research};
      if(r.note)r.note=textFields(r.note);
      if(r.methods)r.methods=r.methods.map(textFields);
    }
    return topics.enrich(item);
  }
  const idOK=x=>typeof x==='string'&&/^[\da-f]{12}$/.test(x);
  const button=(act,text,extra='')=>'<button type="button" data-act="'+act+'" '+extra+'>'+text+'</button>';
  const pick=(key,value,label)=>button('pick',e(label),'data-key="'+key+'" data-value="'+e(value)+'"');
  const uniq=xs=>[...new Set(xs)];
  let catalog=[],index=new Map(),texts=new Map(),links=new Map(),matching=[],view={...defaults};
  let selected=new Set(),marked=new Set(),stars=new Set(),notes=[],answerSearch='',openRows=new Set(),folded=new Set();
  let timer,revision=0,discussion=[],dialogPapers=[],sourceQuestion='';
  const promptLabel='生成 Codex 提問 Prompt';
  const snapshot=()=>({...view,selected:[...selected]});
  function valid(v){
    return v&&paperComparison.valid(v)&&Object.hasOwn(labels,v.tab)&&typeof v.onlyStars==='boolean'&&
      Object.keys(filters).every(k=>typeof v[k]==='string'&&v[k].length<=400||Object.hasOwn(topics.dimensions,k)&&!Object.hasOwn(v,k))&&
      topics.orders.some(([order])=>order===v.order)&&Array.isArray(v.selected)&&v.selected.length<=5000&&v.selected.every(idOK)&&
      Object.keys(v).every(k=>k==='selected'||Object.hasOwn(defaults,k));
  }
  const remember=()=>memory.set('papers',snapshot());
  function verify(data){
    const strings=a=>Array.isArray(a)&&a.every(x=>typeof x==='string');
    if(data?.version!==1||!Array.isArray(data.stars)||!data.stars.every(idOK)||!Array.isArray(data.notes)||
      !data.notes.every(n=>n&&['title','q','a','date','mode','id'].every(k=>typeof n[k]==='string')&&
        /^[0-9a-f-]{36}$/.test(n.id)&&strings(n.refs)&&Array.isArray(n.ids)&&n.ids.every(idOK)))
      throw Error('請使用「個人備份」匯出的論文庫 JSON 檔。');
    return data;
  }
  function personal(){
    return {version:1,stars:[...stars],notes:notes.map(({id,title,date,q,a,mode,refs,ids})=>({id,title,date,q,a,mode,refs,ids}))};
  }
  function loadPersonal(){
    try{
      const raw=localStorage.getItem(personalKey);
      const d=raw?verify(JSON.parse(raw)):{stars:[],notes:[]};
      stars=new Set(d.stars);notes=d.notes;
    }catch{message('無法讀取個人資料，請檢查本機儲存空間。')}
  }
  function savePersonal(){
    try{localStorage.setItem(personalKey,JSON.stringify(personal()));return true}
    catch{message('瀏覽器沒有足夠空間，請立即匯出個人備份。');return false}
  }
  async function show(){
    const token=++revision;
    const saved=memory.get('papers',null);
    if(valid(saved)){const {selected:ids,...state}=saved;view={...defaults,...state};selected=new Set(ids)}
    if(compareOnLoad==='best')Object.assign(view,{variant:'best',benchmark:'all'});
    if(compareOnLoad==='1'||compareOnLoad==='best'){view.tab='comparison';compareOnLoad=null}
    loadPersonal();
    host.innerHTML='<section>正在載入 ENAS map 文獻…</section>';
    try{
      const data=(await readJSON('papers/catalog.bin')).map(displayPaper);
      if(token!==revision)return;
      catalog=data;
      index=new Map(data.map(p=>[p.id,p]));
      selected=new Set([...selected].filter(id=>index.has(id)));
      for(const p of data){
        texts.set(p.id,norm([p.title,p.name,...p.authors,p.venue,p.year,p.summary,...p.tags,...(p.aliases||[]),p.url,...Object.values(p.fields),JSON.stringify(p.research)].join(' ')));
        links.set(p.id,[]);
      }
      for(const p of data)for(const id of p.parents)links.get(id)?.push(p.id);
      await paperReader.init(data,()=>{if(activePage==='papers')layout()});
      if(token===revision)layout();
    }catch(err){
      if(token===revision)host.innerHTML='<section>論文庫載入失敗，請確認網路後重試。 '+button('retry','重新載入')+'</section>';
      console.error(err);
    }
  }
  function leave(){
    paperReader.close();
    ++revision;clearTimeout(timer);
    if($('pbDialog')?.open)$('pbDialog').close();
    resetDialog();host.replaceChildren();
  }
  function tabs(){
    $('pbTabs').innerHTML=Object.entries(labels).map(([key,label])=>{
      const n=key==='stars'?[...stars].filter(id=>index.has(id)).length:key==='answers'?notes.length:null;
      return button('tab',label+(n===null?'':' <small>'+n+'</small>'),'data-tab="'+key+'" aria-pressed="'+(view.tab===key)+'"');
    }).join('');
  }
  function select(key,title,options){
    return '<label>'+title+'<select data-field="'+key+'">'+options.map(([value,name])=>'<option value="'+e(value)+'"'+(view[key]===String(value)?' selected':'')+'>'+e(name)+'</option>').join('')+'</select></label>';
  }
  function field(key,title,first){
    const opts=paperCharts.counts(catalog,key);
    if(key==='roles'&&view.versions)for(const o of opts)o[1]=catalog.filter(p=>p.byVersion[view.versions]?.includes(o[0])).length;
    if(key==='year')opts.sort((a,b)=>b[0]-a[0]);
    if(key==='versions')opts.sort((a,b)=>b[0].localeCompare(a[0]));
    return select(key,title,[['',first],...opts.map(([s,n])=>[s,s+'（'+n+'）'])]);
  }
  function layout(){
    clearTimeout(timer);
    const years=catalog.map(p=>p.year);
    const answers=view.tab==='answers',comparison=view.tab==='comparison',standalone=answers||comparison;
    const online=paperReader.onlineLabel();
    host.innerHTML='<section class="pb-top"><div class="section-head"><div class="row"><h1>ENAS 論文庫</h1><span class="pb-badge">ENAS map</span><span class="pb-muted">'+Math.min(...years)+'–'+Math.max(...years)+' · 共 '+catalog.length+' 篇</span>'+(online?button('online',online,'class="primary"'):'')+button('library',paperReader.label())+'</div><div id="pbTabs" class="row"></div></div>'+
      (standalone?'':'<div class="pb-filters"><label class="pb-query">關鍵字<input type="search" id="pbQuery" maxlength="400" placeholder="搜尋方法、論文、作者、指標或摘要" value="'+e(view.q)+'"></label>'+
        field('versions','ENAS map 版本','全部版本')+field('roles','收錄類別','全部文獻')+field('year','出版年份','全部年份')+
        field('venue','出處','所有出處')+select('access','資料狀態',[['','全部資料'],['read','可讀中英全文'],['pdf','建庫時有 PDF'],['meta','僅書目與摘記']])+button('reset','清除篩選')+'</div>')+
      '</section><div id="pbGrid" '+(standalone?'':'class="pb-grid"')+'><aside id="pbSide" '+(standalone?'hidden':'')+'></aside><div id="pbMain"></div></div><div id="pbTray"></div>'+
      '<dialog id="pbDialog" aria-labelledby="pbDialogTitle"></dialog>';
    $('pbDialog').onclose=resetDialog;
    tabs();
    if(comparison)paperComparison.mount($('pbMain'),view,index,remember);
    else if(answers)answerPage();else results();
    remember();
  }
  function test(p,words,skipTopic=false){
    return (!view.onlyStars||stars.has(p.id))&&(!view.year||+view.year===p.year)&&
      (view.access==='read'?paperReader.bilingual(p):!view.access||p.full===(view.access==='pdf'))&&
      (!view.roles||(view.versions?p.byVersion[view.versions]:p.roles)?.includes(view.roles))&&
      ['versions','tags','authors','venue'].every(k=>!view[k]||skipTopic&&k==='tags'||[p[k]].flat().includes(view[k]))&&
      words.every(w=>texts.get(p.id).includes(w));
  }
  function side(base){
    const tags=paperCharts.counts(base,'tags').filter(([s])=>!topics.collections.includes(s));
    const topic=(name,n)=>button('topic','<span>'+e(name||'全部主題')+'</span><b>'+n+'</b>','data-topic="'+e(name)+'" aria-pressed="'+(view.tags===name)+'"');
    if(view.tags&&!topics.collections.includes(view.tags)&&!tags.some(t=>t[0]===view.tags))tags.unshift([view.tags,0]);
    $('pbSide').innerHTML='<section class="pb-topics"><h2>研究主題</h2><div class="pb-collections">'+topic('',base.length)+
      topics.collections.map(s=>topic(s,base.filter(p=>p.tags.includes(s)).length)).join('')+'</div><div class="pb-categories">'+tags.map(([s,n])=>topic(s,n)).join('')+'</div>'+
      '<details><summary>收錄與標記方式</summary><p>整合 ENAS map 初版、v2、v3、網路搜尋研究筆記、基準方法與搬移指南。相同書目只計一次，不同出版版本各自保留。</p><p>筆記含網路搜尋與既有館藏。研究優先度用來安排閱讀順序，基準適合度衡量方法的可比性。兩項分數皆不代表實驗勝率。PDF 狀態反映建庫時的本機檔案。</p></details></section>'+
      '<section class="pb-private"><h2>個人資料</h2><p>最愛和答案只存於此瀏覽器，換裝置時可匯出再匯入。</p>'+backupControls()+'</section>';
  }
  function results(){
    const keepRanking=view.tags===topics.baseline&&host.querySelector('.pb-research details[open] table');
    const words=view.q.trim().split(/\s+/).map(norm).filter(Boolean);
    const base=catalog.filter(p=>test(p,words,true));
    matching=base.filter(p=>(!view.tags||p.tags.includes(view.tags))&&topics.matches(p,view)).sort((a,b)=>topics.compare(a,b,view));
    side(base);
    const analysis=view.tab==='analysis';
    const chips=(view.tags?pick('tags','',view.tags+' ×'):'')+(view.authors?pick('authors','',view.authors+' ×'):'')+
      (view.onlyStars&&analysis?button('all','我的最愛 ×'):'');
    $('pbMain').innerHTML='<section class="pb-bar section-head"><div class="row"><h2>'+matching.length+' 篇'+(view.onlyStars?'最愛文獻':'論文')+'</h2>'+chips+'</div><div class="row">'+
      (!analysis?select('order','排序',topics.orders):'')+
      button('selectAll','勾選篩選結果',matching.length?'':'disabled')+button('switch',analysis?'回到論文列表':'查看趨勢','class="primary"')+'</div></section>'+
      (!analysis?topics.panel(matching,view,select):'')+
      (!matching.length?'<section class="pb-empty">'+(view.onlyStars&&!stars.size?'還沒有收藏。點選論文旁的星號即可加入最愛。':'沒有符合條件的論文。')+' '+button('all','顯示全部論文')+'</section>':
        analysis?paperCharts.render(view.versions?matching.map(p=>({...p,roles:p.byVersion[view.versions]})):matching,e):list());
    if(keepRanking&&$('pbMain').querySelector('.pb-research table'))$('pbMain').querySelector('.pb-research details').open=true;
    tray();remember();
  }
  function list(){
    const years=new Map(),scale=topics.scoreType(view.order);
    for(const p of matching){
      const group=scale?(topics.rating(p,view)?scale:'未評分'):p.year;
      if(!years.has(group))years.set(group,[]);
      years.get(group).push(p);
    }
    return '<section class="pb-list">'+[...years].map(([year,rows])=>
      '<details class="pb-year" data-year="'+year+'" '+(folded.has(year)?'':'open')+'><summary><b>'+year+(scale?'':' 年')+'</b><span>'+rows.length+' 篇</span></summary>'+
      rows.map(p=>'<article data-paper="'+p.id+'"><div class="pb-line">'+
        '<input type="checkbox" data-check="'+p.id+'" aria-label="勾選 '+e(p.name)+'" '+(selected.has(p.id)?'checked':'')+'>'+
        button('expand','<strong>'+e(view.tags===topics.notes?p.research.note.name:p.name)+'</strong><span>'+e(p.title)+'</span>','class="pb-title" aria-expanded="'+openRows.has(p.id)+'"')+
        '<div class="pb-by"><b>'+(scale?p.year+' · ':'')+e(p.venue)+'</b><small>'+e(p.authors[0]||'作者未收錄')+(p.authors.length>1?' 等':'')+'</small></div>'+
        '<div class="pb-tags">'+topics.badge(p,view)+(paperReader.has(p)?button('read',paperReader.bilingual(p)?'中英閱讀':'原文 PDF','class="pb-read"'):'')+
        topics.pdfLinks(p)+
        (view.tags===topics.notes?[p.research.note.topic,p.research.note.use]:view.tags===topics.baseline?[topics.rating(p,view)?.group||p.research.methods[0].group]:p.tags.slice(0,2)).map(t=>'<span>'+e(t)+'</span>').join('')+'</div>'+
        star(p)+'</div><div class="pb-detail" '+(openRows.has(p.id)?'> '+detail(p):'hidden>')+'</div></article>').join('')+'</details>').join('')+'</section>';
  }
  function star(p){
    const yes=stars.has(p.id);
    return button('star',yes?'★':'☆','aria-pressed="'+yes+'" class="pb-star" aria-label="'+(yes?'移除最愛':'加入最愛')+' '+e(p.name)+'"');
  }
  const external=p=>'<a href="'+e(p.url)+'" target="_blank" rel="noopener noreferrer">'+(p.search?'搜尋原文':'原文與出版資料')+' ↗</a>';
  const status=p=>[...p.versions.map(v=>v+' '+p.byVersion[v].join(' / ')),p.research?.note?.source].filter(Boolean).join('、')+' · '+(p.full?'有本機 PDF':'僅書目與摘記');
  function detail(p){
    const mapFields=Object.entries(p.fields).filter(([k])=>!researchFields.includes(k));
    const related=uniq([...p.parents,...links.get(p.id)]).map(id=>index.get(id)).filter(Boolean);
    return '<div class="section-head"><b>'+e(p.venue)+' · '+p.year+'</b><div class="row">'+(paperReader.has(p)?button('read',paperReader.bilingual(p)?'閱讀譯文與原文':'閱讀原文 PDF','class="primary"'):p.versions.length?button('library','本機全文'):'')+external(p)+'</div></div>'+
      '<div class="pb-authors">'+(p.authors.map(s=>pick('authors',s,s)).join('')||'作者未收錄')+'</div>'+
      '<div class="pb-muted">'+e(status(p))+' · '+e(p.tags.join('、'))+'</div><p><b>'+(!p.versions.length?'研究重點':p.brief?'題名導讀':'中文摘要')+'　</b>'+e(p.summary)+'</p>'+
      topics.detail(p,view)+
      (mapFields.length?'<details><summary>方法與比較欄位</summary><dl>'+mapFields.map(([k,v])=>'<dt>'+e(k)+'</dt><dd>'+e(v)+'</dd>').join('')+'</dl></details>':'')+
      (related.length?'<details><summary>關聯文獻（'+related.length+'）</summary><div class="row">'+related.map(q=>button('locate',e(q.name)+' · '+q.year,'data-id="'+q.id+'"')).join('')+'</div></details>':'')+
      '<div class="row">'+(paperComparison.includes(p.id)?button('tab','查看實驗比較','data-tab="comparison"'):'')+button('one',promptLabel,'class="primary"')+button('cite','複製書目')+'</div>';
  }
  function tray(){
    const t=$('pbTray');
    t.hidden=!selected.size;
    t.innerHTML=selected.size?'<strong>已選 '+selected.size+' 篇</strong>'+button('compare','彙整比較')+button('ask',promptLabel,'class="primary"')+button('clear','清除勾選'):'';
  }
  function locate(ids){
    Object.assign(view,filters,{tab:'list',onlyStars:false});
    const p=index.get(ids[0]);
    if(!p)return message('找不到此篇文獻。');
    openRows=new Set(ids);folded.delete(p.year);layout();
    host.querySelector('[data-paper="'+p.id+'"]').scrollIntoView({block:'start'});
  }

  const papers=()=>[...selected].map(id=>index.get(id)).filter(Boolean);
  function resetDialog(){
    if($('pbDialog'))$('pbDialog').replaceChildren();
    discussion=[];dialogPapers=[];sourceQuestion='';
  }
  function dialog(title,body,drawer=false){
    const d=$('pbDialog');
    d.classList.toggle('pb-drawer',drawer);
    d.innerHTML='<div class="pb-modal-head section-head"><h2 id="pbDialogTitle">'+e(title)+'</h2>'+button('close','×','aria-label="關閉"')+'</div>'+body;
    if(!d.open)d.showModal();
    d.scrollTop=0;
  }
  const fieldOrder=['搜尋方法','父代挑選','交配','突變','環境選擇','搜尋空間','指標','目標','訓練需求','資料集','Benchmark','基礎方法','搜尋對象','架構編碼','加速策略','規模與預算','核心特色','方法流程','限制'];
  function compare(){
    const ps=papers();
    if(!ps.length){$('pbDialog').close();return}
    const fields=[['出版',p=>p.year+' · '+p.venue],['作者',p=>p.authors.join('、')],['主題',p=>p.tags.join('、')],['收錄',status],['摘要',p=>(p.brief?'題名導讀 · ':'')+p.summary],
      ...[...researchFields,...fieldOrder].filter(k=>ps.some(p=>p.fields[k])).map(k=>[k,p=>p.fields[k]])];
    dialog('彙整比較 · '+ps.length+' 篇','<div class="section-head pb-modal-intro"><span>橫向比較 ENAS map 欄位。空白以「未收錄」標示。</span>'+button('ask',promptLabel,'class="primary"')+'</div>'+
      '<div class="pb-scroll"><table class="pb-compare"><thead><tr><th>項目</th>'+ps.map((p,i)=>'<th>['+(i+1)+'] '+e(p.name)+' '+button('drop','移除','data-id="'+p.id+'"')+'</th>').join('')+'</tr></thead><tbody>'+
      '<tr><th>論文</th>'+ps.map(p=>'<td>'+e(p.title)+'<br>'+external(p)+'</td>').join('')+'</tr>'+
      fields.map(([name,fn])=>'<tr><th>'+e(name)+'</th>'+ps.map(p=>'<td>'+(fn(p)?e(fn(p)):'<span class="pb-muted">未收錄</span>')+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>');
  }
  function ask(ps){
    if(!ps.length)return;
    dialogPapers=ps;
    dialog('Codex 提問 Prompt · '+ps.length+' 篇',
      '<details class="pb-basis"><summary>查看提問依據</summary>'+ps.map((p,i)=>'<p>['+(i+1)+'] '+e(p.name)+' · '+p.year+' · '+external(p)+'<br>'+e(p.summary)+'</p>').join('')+'</details>'+
      '<div id="pbHistory"></div><div class="pb-compose"><label>整理方式<select id="pbMode"><option value="codex">Codex 提問 Prompt</option><option value="local">本機整理 · 依欄位摘錄</option></select></label>'+
      '<div class="row">'+['比較研究方法與限制','比較父代挑選與環境選擇','比較指標與資料集','撰寫文獻回顧'].map(s=>button('example',s)).join('')+'</div>'+
      '<label>問題<textarea id="pbQ" rows="3" maxlength="8000" placeholder="想了解哪些做法或研究結果？"></textarea></label>'+
      '<label id="pbInclude" class="inline" hidden><input id="pbContext" type="checkbox" checked>附上最近 4 輪對話</label>'+
      '<div class="section-head">'+button('new','新對話')+button('send',promptLabel,'class="primary" id="pbSend"')+'</div>'+
      '<p id="pbNotice" role="status"></p>'+
      '<div id="pbManual" hidden><label>Codex Prompt（含編號書目與方法摘記）<textarea rows="7" id="pbPrompt" readonly spellcheck="false"></textarea></label>'+
      '<div class="row">'+button('copyPrompt','複製 Prompt','class="primary"')+button('downloadPrompt','下載 Markdown')+'</div>'+
      '<label>貼回 Codex 的回答<textarea id="pbPaste" rows="4" placeholder="貼上後加入對話，即可儲存或繼續追問"></textarea></label>'+button('accept','加入對話')+'</div></div>',true);
    $('pbQ').value=ps.length===1?'整理這篇論文的研究問題、方法、主要發現與限制。':'比較這些論文的研究方法、評估指標、實驗條件與限制。';
    generate(false);
  }
  function updateMode(){
    const local=$('pbMode').value==='local';
    $('pbInclude').hidden=local||!discussion.length;
    $('pbManual').hidden=true;
    $('pbSend').textContent=local?'整理摘記':promptLabel;
    $('pbNotice').textContent=local?'依問題關鍵字列出相符欄位。':'輸入問題後按 Enter 生成 Prompt，Shift+Enter 換行。';
  }
  function extract(q){
    const topics=[
      [/父代|選親|parent/i,'父代挑選'],[/交配|交叉|crossover/i,'交配'],[/突變|變異|mutation/i,'突變'],
      [/環境選擇|生存|\bES\b/i,'環境選擇'],[/指標|分數|proxy|metric/i,'指標'],[/限制|缺點|弱點/,'限制'],
      [/方法|搜尋策略|做法/,'搜尋方法'],[/方法|流程/,'方法流程'],[/特色|貢獻|創新/,'核心特色'],
      [/目標|objective/i,'目標'],[/搜尋空間|search space/i,'搜尋空間'],[/訓練|成本/,'訓練需求'],[/資料集|數據集/,'資料集'],[/benchmark|基準/i,'Benchmark'],
      [/加速|效率|成本/,'加速策略'],[/預算|規模|成本|族群|次數/,'規模與預算'],[/編碼/,'架構編碼'],[/基礎方法/,'基礎方法'],[/搜尋對象/,'搜尋對象']
    ].filter(([r])=>r.test(q)).map(x=>x[1]);
    const review=/回顧|摘要|總結/.test(q);
    return (review?'依據收錄摘要整理\n\n':topics.length?'':'未指定可辨識的比較欄位，以下列出各篇摘要與限制。\n\n')+
      dialogPapers.map((p,i)=>{
        const keys=topics.length?topics:review?[]:['限制'];
        return p.name+'（'+p.year+'）['+(i+1)+'] '+(p.brief?'題名導讀 · ':'')+p.summary+
          keys.map(k=>'\n'+k+'　'+(p.fields[k]||'未收錄')).join('');
      }).join('\n\n');
  }
  function turn(q,a,mode){
    const item={q,a,mode,id:crypto.randomUUID(),title:q.slice(0,90),date:new Date().toLocaleDateString('sv-SE'),
      refs:dialogPapers.map(paperIO.citation),ids:dialogPapers.map(p=>p.id)};
    discussion.push(item);
    $('pbHistory').insertAdjacentHTML('beforeend','<article><b>'+e(q)+'</b><div class="pb-prose">'+e(a)+'</div><div class="section-head"><small>'+e(mode)+'</small>'+
      button('save','存成我的答案','data-index="'+(discussion.length-1)+'"')+'</div></article>');
    $('pbQ').value='';$('pbPaste').value='';updateMode();
    $('pbHistory').lastElementChild.scrollIntoView({block:'start'});
  }
  function generate(select=true){
    const q=$('pbQ').value.trim(),m=$('pbMode').value;
    if(!q){$('pbNotice').textContent='請先輸入問題。';$('pbQ').focus();return}
    if(m==='local'){turn(q,extract(q),'本機摘記');return}
    sourceQuestion=q;
    $('pbPrompt').value=paperIO.prompt(dialogPapers,$('pbContext').checked?discussion:[],q);
    $('pbManual').hidden=false;
    $('pbNotice').textContent='已在本機生成。複製 Prompt 貼到 Codex，或下載 Markdown 當附件。';
    if(select){$('pbPrompt').select();$('pbPrompt').scrollTop=0}
  }
  async function copy(text,field){
    try{
      await navigator.clipboard.writeText(text);
      if(field)$(field).textContent='已複製到剪貼簿。';else message('已複製書目。');
    }catch{
      if(field){$('pbPrompt').select();$(field).textContent='請按 Ctrl+C 複製。'}
      else prompt('按 Ctrl+C 複製書目',text);
    }
  }
  function backupControls(){
    return '<div class="row">'+button('backup','匯出個人備份')+button('restore','匯入備份')+
      '<input type="file" id="pbFile" hidden accept=".json,application/json"></div>';
  }
  async function restore(file){
    if(!file)return;
    try{
      if(file.size>16*1024*1024)throw Error('備份檔過大。');
      const d=verify(JSON.parse(await file.text()));
      if(!confirm('要合併 '+d.stars.length+' 個最愛及 '+d.notes.length+' 則答案嗎？相同紀錄會保留本機版本。'))return;
      stars=new Set([...stars,...d.stars]);
      notes=[...new Map([...d.notes,...notes].map(n=>[n.id,n])).values()].sort((a,b)=>b.date.localeCompare(a.date));
      if(savePersonal())message('已合併個人備份。');
      if(activePage==='papers')layout();
    }catch{message('無法匯入，請選擇有效的論文庫個人備份 JSON。')}
  }
  function answerPage(){
    $('pbMain').innerHTML='<section><div class="section-head"><h2>我的答案</h2>'+backupControls()+'</div>'+
      '<p>答案與最愛只存於目前瀏覽器。個人備份包含兩者，與全站「複製設定」分開。</p>'+
      '<div class="row"><input type="search" id="pbFind" placeholder="搜尋問題、回答或論文" value="'+e(answerSearch)+'">'+
      '<label class="inline"><input type="checkbox" id="pbEvery">全選篩選結果</label>'+button('word','下載 Word')+button('md','下載 Markdown')+
      '<span id="pbCount" class="pb-muted"></span></div><div id="pbNotes"></div></section>';
    answerList();
  }
  const visibleNotes=()=>notes.filter(n=>norm([n.title,n.q,n.a,...n.refs].join(' ')).includes(norm(answerSearch)));
  function answerList(){
    const rows=visibleNotes();
    $('pbNotes').innerHTML=rows.map(n=>'<article data-note="'+n.id+'">'+
      '<input type="checkbox" aria-label="選取 '+e(n.title)+'" data-mark="'+n.id+'" '+(marked.has(n.id)?'checked':'')+'>'+
      '<details><summary><b>'+e(n.title)+'</b><small>'+e(n.date)+' · '+e(n.mode)+' · '+n.refs.length+' 篇文獻</small></summary>'+
      '<b>'+e(n.q)+'</b><div class="pb-prose">'+e(n.a)+'</div>'+n.refs.map(s=>'<p>'+e(s)+'</p>').join('')+
      button('review','重新比較來源')+'</details><div class="row">'+button('rename','改標題')+button('delete','刪除')+'</div></article>').join('')||
      '<p class="pb-empty">'+(notes.length?'沒有符合的答案。':'勾選論文並提問後，按「存成我的答案」即可在這裡查看。')+'</p>';
    noteCount();
  }
  function noteCount(){
    const rows=visibleNotes(),n=rows.filter(x=>marked.has(x.id)).length;
    $('pbCount').textContent='共 '+rows.length+' 則 · '+(n?'已選 '+n+' 則':'下載目前篩選結果');
    $('pbEvery').checked=n>0&&n===rows.length;$('pbEvery').indeterminate=n>0&&n<rows.length;
    for(const b of host.querySelectorAll('[data-act="word"],[data-act="md"],#pbEvery'))b.disabled=!rows.length;
  }

  function checkVisible(){
    for(const node of host.querySelectorAll('[data-check]'))node.checked=selected.has(node.dataset.check);
    tray();remember();
  }
  host.addEventListener('input',ev=>{
    const t=ev.target;
    if(t.id==='pbQ'&&$('pbMode').value==='codex')updateMode();
    if(t.id==='pbQuery'){
      view.q=t.value;clearTimeout(timer);remember();timer=setTimeout(results,135);
    }
    if(t.id==='pbFind'){answerSearch=t.value;answerList()}
  });
  host.addEventListener('toggle',ev=>{
    const t=ev.target;
    if(t.dataset.year)folded[t.open?'delete':'add'](Number(t.dataset.year)||t.dataset.year);
  },true);
  host.addEventListener('change',ev=>{
    const t=ev.target;
    if(t.dataset.field){
      view[t.dataset.field]=t.value;folded.clear();
      if(t.dataset.field==='versions'){
        const select=host.querySelector('[data-field="roles"]');
        select.parentElement.outerHTML=field('roles','收錄類別','全部文獻');
      }
      results();
    }
    if(t.dataset.check){selected[t.checked?'add':'delete'](t.dataset.check);tray();remember()}
    if(t.dataset.mark){marked[t.checked?'add':'delete'](t.dataset.mark);noteCount()}
    if(t.id==='pbEvery'){
      for(const n of visibleNotes())marked[t.checked?'add':'delete'](n.id);
      answerList();
    }
    if(t.id==='pbFile'){restore(t.files[0]);t.value=''}
    if(t.id==='pbMode')updateMode();
    if(t.id==='pbContext'&&!$('pbManual').hidden)generate(false);
  });
  host.addEventListener('keydown',ev=>{
    if(ev.target.id==='pbQ'&&ev.key==='Enter'&&!ev.shiftKey&&!ev.isComposing){ev.preventDefault();generate()}
  });
  host.addEventListener('click',ev=>{
    const b=ev.target.closest('[data-act]');
    if(!b||b.disabled)return;
    const {act,id,key,value,tab,topic}=b.dataset;
    const row=b.closest('[data-paper]'),p=index.get(row?.dataset.paper);
    const note=notes.find(n=>n.id===b.closest('[data-note]')?.dataset.note);
    switch(act){
      case 'online':paperReader.access();break;
      case 'library':paperReader.library();break;
      case 'read':paperReader.open(p);break;
      case 'retry':show();break;
      case 'tab':
        if(tab==='comparison')host.scrollIntoView({block:'start'});
        view.tab=tab;
        if(tab==='list'||tab==='stars')view.onlyStars=tab==='stars';
        layout();break;
      case 'switch':view.tab=view.tab==='analysis'?(view.onlyStars?'stars':'list'):'analysis';layout();break;
      case 'all':Object.assign(view,defaults);folded.clear();layout();break;
      case 'reset':Object.assign(view,filters);folded.clear();layout();break;
      case 'topic':{
        const next=view.tags===topic?'':topic;
        Object.assign(view,topics.dimensions,{tags:next,order:topics.defaultOrder(next)});
        folded.clear();results();break;
      }
      case 'pick':
        if(key==='tags')Object.assign(view,topics.dimensions,{order:topics.defaultOrder(value)});
        view[key]=value;view.tab=view.onlyStars?'stars':'list';folded.clear();layout();host.scrollIntoView();break;
      case 'jump':{
        const target=host.querySelector('article[data-paper="'+id+'"]');
        if(!target)break;
        target.closest('details').open=true;
        const expand=target.querySelector('[data-act=expand]');
        if(expand.getAttribute('aria-expanded')==='false')expand.click();
        const method=b.dataset.rank&&target.querySelector('[data-method="'+b.dataset.rank+'"]');
        if(method)method.open=true;
        (method?method.querySelector('summary'):expand).focus({preventScroll:true});
        (method||target).scrollIntoView({block:'start'});break;
      }
      case 'locate':locate([id]);break;
      case 'selectAll':for(const q of matching)selected.add(q.id);checkVisible();break;
      case 'clear':selected.clear();checkVisible();break;
      case 'expand':{
        const box=row.querySelector('.pb-detail'),open=box.hidden;
        openRows[open?'add':'delete'](p.id);box.hidden=!open;
        if(open&&!box.childElementCount)box.innerHTML=detail(p);
        b.setAttribute('aria-expanded',String(open));break;
      }
      case 'star':
        stars[stars.has(p.id)?'delete':'add'](p.id);
        savePersonal();tabs();
        if(view.onlyStars)results();else b.outerHTML=star(p);
        break;
      case 'cite':copy(paperIO.citation(p,0));break;
      case 'one':ask([p]);break;
      case 'compare':compare();break;
      case 'drop':selected.delete(id);checkVisible();compare();break;
      case 'close':$('pbDialog').close();break;
      case 'ask':ask(papers());break;
      case 'example':
        $('pbQ').value=b.textContent;
        if($('pbMode').value==='codex')generate(false);
        $('pbQ').focus();break;
      case 'send':generate();break;
      case 'new':
        if(discussion.length&&!confirm('要清除這段對話嗎？已儲存的答案會保留。'))return;
        discussion=[];$('pbHistory').replaceChildren();$('pbQ').value='';$('pbPaste').value='';updateMode();break;
      case 'copyPrompt':copy($('pbPrompt').value,'pbNotice');break;
      case 'downloadPrompt':paperIO.download('ENAS_Codex_Prompt_'+dialogPapers.length+'.md',$('pbPrompt').value,'text/markdown;charset=utf-8');break;
      case 'accept':{
        const a=$('pbPaste').value.trim();
        if(a)turn(sourceQuestion,a,'Codex · 貼回回答');else $('pbNotice').textContent='請先貼上回答。';
        break;
      }
      case 'save':{
        const item=discussion[Number(b.dataset.index)];
        if(!notes.some(n=>n.id===item.id))notes.unshift(item);
        if(savePersonal()){b.textContent='已儲存';b.disabled=true}
        else $('pbNotice').textContent='儲存空間不足，請立即匯出個人備份。';
        tabs();break;
      }
      case 'backup':paperIO.download('ENAS_論文庫_個人備份.json',JSON.stringify(personal(),null,2),'application/json');break;
      case 'restore':$('pbFile').click();break;
      case 'review':{
        const ps=note.ids.map(k=>index.get(k)).filter(Boolean);
        if(!ps.length)return message('目前版本找不到原文獻，請參考保留的書目。');
        selected=new Set(ps.map(p=>p.id));view.tab='list';view.onlyStars=false;layout();compare();break;
      }
      case 'rename':{
        const title=prompt('輸入答案標題',note.title)?.trim();
        if(title){note.title=title;savePersonal();answerList()}break;
      }
      case 'delete':
        if(confirm('確定刪除「'+note.title+'」嗎？刪除後無法復原。')){
          notes=notes.filter(x=>x!==note);marked.delete(note.id);savePersonal();answerList();tabs();
        }break;
      case 'word':case 'md':{
        const rows=visibleNotes(),checked=rows.filter(x=>marked.has(x.id));
        if(rows.length)paperIO.exportAnswers(checked.length?checked:rows,act==='word');break;
      }
    }
  });
  return {show,leave,snapshot,valid};
})();
