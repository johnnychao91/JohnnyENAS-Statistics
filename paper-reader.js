'use strict';
// Online encrypted articles and optional local files share the same bilingual reader.
const paperReader=(()=>{
  const dialog=document.createElement('dialog');
  dialog.id='pr';dialog.setAttribute('aria-labelledby','prTitle');
  document.body.append(dialog);
  const offline=location.protocol==='file:'&&document.getElementById('prLocal');
  const online=!offline&&typeof paperOnline!=='undefined'?paperOnline:null;
  let loading;
  const entries=new Map(),matches=new Map(),lookup=new Map();
  let initialized=false,redraw,root,revision=0,current,mode='both',size=16,fromShelf=false,query='',observer;
  const blobs=new Set();
  const make=(tag,s,cls)=>{const n=document.createElement(tag);if(s!=null)n.textContent=s;if(cls)n.className=cls;return n};
  const btn=(s,fn,cls)=>{const b=make('button',s,cls);b.type='button';b.onclick=fn;return b};
  const safeFile=s=>/^[^\\/:*?"<>|]+$/.test(s)&&s!=='.'&&s!=='..';
  const stem=s=>s.replace(/\.pdf$/i,'');
  const mapped=p=>matches.get(p.id)||[];
  const preferred=p=>mapped(p).find(r=>r.dual)||online?.doc(p)||mapped(p)[0];
  function cancel(){
    ++revision;observer?.disconnect();loading?.abort();
    for(const url of blobs)URL.revokeObjectURL(url);
    blobs.clear();dialog.replaceChildren();
  }
  function close(){if(dialog.open)dialog.close();cancel()}
  dialog.onclose=()=>{if(!dialog.open)cancel()};
  function frame(title,reader=false){
    cancel();dialog.className=reader?'pr-reading':'';
    const head=make('div',null,'pr-head'),h=make('h2',title);h.id='prTitle';
    const exit=btn('×',close);exit.setAttribute('aria-label','關閉閱讀視窗');
    if(reader&&fromShelf)head.append(btn('‹ 本機全文',library));
    head.append(h,exit);dialog.append(head);
    if(!dialog.open)dialog.showModal();
    dialog.scrollTop=0;return revision;
  }
  async function digest(s){
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));
    return [...new Uint8Array(bytes,0,6)].map(x=>x.toString(16).padStart(2,'0')).join('');
  }
  // Store a read-only folder handle, never the PDF, text, or image files.
  async function handle(action,value){
    const db=await new Promise((resolve,reject)=>{
      const op=indexedDB.open('enas-paper-reader',1);
      op.onupgradeneeded=()=>op.result.createObjectStore('folders');
      op.onsuccess=()=>resolve(op.result);op.onerror=()=>reject(op.error);
    });
    try{
      return await new Promise((resolve,reject)=>{
        const t=db.transaction('folders',action==='get'?'readonly':'readwrite'),s=t.objectStore('folders');
        const op=action==='get'?s.get('source'):action==='put'?s.put(value,'source'):s.delete('source');
        t.oncomplete=()=>resolve(op.result);t.onabort=()=>reject(t.error);
      });
    }finally{db.close()}
  }
  function item(map,name){
    if(!map.has(name))map.set(name,{name,images:new Map()});
    return map.get(name);
  }
  function addFile(map,parts,ref){
    const name=parts.at(-1);
    if(/\.pdf$/i.test(name)){
      const zh=/_zh_rerender\.pdf$/i.test(name);
      const it=item(map,stem(name).replace(/_zh_rerender$/i,''));
      it[zh?'zhpdf':'pdf']??=ref;return;
    }
    const key=parts.at(-2);
    if(!key||/_zh_rerender$/i.test(key))return;
    if(name===key+'_translated.json')item(map,key).json=ref;
    else if(name==='final_'+key+'_en.md')item(map,key).en=ref;
    else if(name==='final_'+key+'_zh.md')item(map,key).zh=ref;
    else if(key==='images'&&parts.length>=3&&/\.jpe?g$/i.test(name))
      item(map,parts.at(-3)).images.set(name,ref);
  }
  async function scan(folder){
    const map=new Map();
    async function walk(dir,parts){
      for await(const [name,ref] of dir.entries()){
        if(ref.kind==='file')addFile(map,[...parts,name],ref);
        else if(name==='images'&&parts.length)item(map,parts.at(-1)).imageFolder=ref;
        else if(parts.length<5&&name!=='vectors'&&/^(?:data|output|0_|(?:19|20)\d\d_)/i.test(name))await walk(ref,[...parts,name]);
      }
    }
    if(!/^(?:\.ai-paper-assister-data|output|data)$/i.test(folder.name))throw Error('請選擇 .ai-paper-assister-data 或其中的 output 資料夾。');
    await walk(folder,[]);return map;
  }
  async function index(map){
    const list=[...map.values()].filter(r=>r.json||r.en||r.zh||r.pdf||r.zhpdf||r.packed);
    if(!list.length)throw Error('未找到翻譯資料或 PDF，請選擇正確的資料夾。');
    list.sort((a,b)=>a.name.localeCompare(b.name));
    await Promise.all(list.map(async r=>{
      r.hash=await digest(r.name);r.paper=lookup.get(r.hash);
      r.dual=!!(r.packed||r.json||(r.zh&&r.en));
    }));
    matches.clear();entries.clear();
    for(const r of list){
      entries.set(r.name,r);
      if(!r.paper)continue;
      const id=r.paper.id;
      if(!matches.has(id))matches.set(id,[]);
      matches.get(id).push(r);
    }
    for(const list of matches.values())list.sort((a,b)=>Number(b.dual)-Number(a.dual)||Number(b.hash===b.paper.id)-Number(a.hash===a.paper.id));
  }
  async function init(catalog,refresh){
    redraw=refresh;
    if(online)await online.init();
    if(initialized)return;
    initialized=true;
    for(const p of catalog)for(const id of [p.id,...p.localIds||[]])lookup.set(id,p);
    if(offline){
      const map=new Map();
      for(const rec of JSON.parse(offline.textContent))Object.assign(item(map,rec.name),rec);
      await index(map);
    }else try{
      root=await handle('get');
      if(root&&await root.queryPermission({mode:'read'})==='granted')await index(await scan(root));
    }catch{root=null}
  }
  function label(){
    return entries.size?'本機全文 · '+[...matches.values()].filter(list=>list.some(x=>x.dual)).length+' 篇可對照':root?'重新授權本機全文':online?'本機檔案（選用）':'連結本機全文';
  }
  async function access(article){
    if(!online)return;
    const rev=frame('線上中英全文');
    dialog.className='pr-access';
    const form=make('form',null,'pr-intro'),status=make('p');
    status.setAttribute('role','status');dialog.append(form);
    if(online.error){
      form.append(make('p',online.error),btn('重新載入',async()=>{
        await online.init();
        if(rev===revision){redraw();if(!online.error)close()}
      }));return;
    }
    if(online.ready){
      form.append(make('p',online.saved?'這個瀏覽器已記住閱讀權限。':'本次使用期間已解鎖，關閉或重新整理網頁後需要再次輸入閱讀碼。'),
        btn('鎖定全文並忘記此裝置',async()=>{
          try{await online.lock();redraw();if(rev===revision)close()}
          catch{status.textContent='無法清除閱讀權限，請檢查瀏覽器儲存設定。'}
        }),status);return;
    }
    const input=make('input'),remember=make('input'),label=make('label','私人閱讀碼'),keep=make('label'),submit=make('button','解鎖','primary');
    input.type='password';input.autocomplete='off';input.required=true;input.maxLength=64;
    input.placeholder='貼上閱讀卡上的 32 位閱讀碼';input.spellcheck=false;
    remember.type='checkbox';remember.checked=true;
    label.append(input);keep.className='inline';keep.append(remember,'在這個瀏覽器記住我');
    form.append(make('p',article?article.name:'每台裝置首次閱讀時，請輸入私人閱讀碼或用手機掃描閱讀卡。'),label,keep,
      make('small','閱讀碼與展示站密碼不同。共用裝置請取消勾選。'),status,submit);
    form.onsubmit=async e=>{
      e.preventDefault();submit.disabled=true;status.textContent='驗證中…';
      try{
        await online.unlock(input.value,remember.checked);
        input.value='';redraw();
        if(rev!==revision)return;
        if(remember.checked&&!online.saved)message('瀏覽器未能記住權限，本次仍可閱讀。');
        if(article)read(article);else close();
      }catch{
        status.textContent='無法解鎖，請核對私人閱讀碼。';submit.disabled=false;input.select();
      }
    };
    input.focus();
  }
  function library(){
    fromShelf=true;
    const rev=frame('本機全文');
    const intro=make('div',null,'pr-intro'),tools=make('div',null,'row'),status=make('p');
    status.setAttribute('role','status');
    const ready=entries.size>0;
    intro.append(make('p',ready?'依檔名與已核對的別名連結 ENAS map。未配對的檔案仍可在這裡閱讀。':'選擇 .ai-paper-assister-data 資料夾，內含 data 原文 PDF 與 output 翻譯檔。瀏覽器只在本機讀取，不會把全文上傳。'),tools,status);
    dialog.append(intro);
    async function connect(read,dir){
      status.textContent='正在整理本機檔案…';
      try{
        const map=await read();
        if(rev!==revision)return;
        await index(map);root=dir;
        try{await handle(dir?'put':'delete',dir)}catch{}
        if(rev===revision){redraw();library()}
      }catch(err){status.textContent=err.name==='AbortError'?'已取消。':'無法連結。'+err.message}
    }
    if(!offline){
      if(root)tools.append(btn(ready?'重新掃描':'允許讀取',()=>connect(async()=>{
        if(await root.requestPermission({mode:'read'})!=='granted')throw Error('需要讀取權限。');
        return scan(root);
      },root),'primary'));
      if(window.showDirectoryPicker)tools.append(btn('選擇資料夾',async()=>{
        try{
          const dir=await window.showDirectoryPicker({mode:'read',id:'enas-papers'});
          await connect(()=>scan(dir),dir);
        }catch(err){if(err.name!=='AbortError')status.textContent='請改用單次載入資料夾。'}
      },root?'':'primary'));
      const input=make('input');input.type='file';input.webkitdirectory=true;input.multiple=true;input.hidden=true;
      input.onchange=()=>connect(async()=>{
        const map=new Map();
        for(const f of input.files){
          const parts=f.webkitRelativePath.split('/');
          if(!/^(?:\.ai-paper-assister-data|output|data)$/i.test(parts[0]))throw Error('資料夾名稱不符。');
          addFile(map,parts,f);
        }
        return map;
      },null);
      tools.append(input,btn('單次載入資料夾',()=>input.click()));
      if(root||ready)tools.append(btn('解除連結',async()=>{
        root=null;matches.clear();entries.clear();await handle('delete').catch(()=>{});redraw();library();
      }));
    }
    if(!ready)return;
    const filter=make('input'),results=make('div',null,'pr-results');
    filter.type='search';filter.value=query;filter.placeholder='搜尋本機檔名、論文或方法';
    const render=()=>{
      query=filter.value;
      const list=[...entries.values()].reverse().filter(r=>[r.name,r.paper?.name,r.paper?.title].join(' ').toLowerCase().includes(query.toLowerCase().trim()));
      status.textContent='顯示 '+list.length+' / '+entries.size+' 筆，含 '+list.filter(r=>r.dual).length+' 組中英資料。';
      results.replaceChildren(...list.map(r=>{
        const b=btn('',()=>read(r));
        b.append(make('b',r.paper?.name||r.name),make('small',r.paper?r.name:'未配對至 ENAS map'),make('span',r.dual?'中英對照':r.json||r.zh||r.en?'閱讀':'PDF'));
        return b;
      }));
    };
    filter.oninput=render;intro.append(filter);dialog.append(results);render();
  }
  async function file(ref){return ref instanceof File?ref:ref.getFile()}
  async function url(ref,rev){
    if(offline)return ref;
    const f=await file(ref);
    if(rev!==revision)return '';
    const u=URL.createObjectURL(f);blobs.add(u);return u;
  }
  async function decode(r){
    if(r.online)return online.article(r);
    if(offline){
      const buf=Uint8Array.from(atob(r.packed),c=>c.charCodeAt(0));
      return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
    }
    if(r.json)try{return JSON.parse(await (await file(r.json)).text())}catch(err){if(!r.en&&!r.zh)throw err}
    const text=async ref=>ref?(await file(ref)).text():'';
    return {title:r.name,sections:[{title:'全文',content:[{type:'text',content:await text(r.en),translated_content:await text(r.zh)}]}]};
  }

  async function showImage(img,r,rev){
    try{
      const name=img.dataset.src.replace(/^(?:\.\/)?images\//,'');
      if(!safeFile(name)||!/\.(?:jpe?g|png|webp)$/i.test(name))throw Error();
      if(r.online){
        const data=await online.image(r,name,loading.signal);
        if(rev===revision){img.src=URL.createObjectURL(data);blobs.add(img.src)}
        return;
      }
      const ref=offline?r.imageBase+encodeURIComponent(name):r.images.get(name)||await r.imageFolder.getFileHandle(name);
      const src=await url(ref,rev);
      if(src&&rev===revision)img.src=src;
    }catch{
      if(rev!==revision)return;
      if(!r.online){img.replaceWith(make('small','圖檔未找到，可開啟原文 PDF 檢視。'));return}
      const retry=btn('插圖載入失敗，點此重試',()=>{retry.replaceWith(img);showImage(img,r,rev)});
      img.replaceWith(retry);
    }
  }
  function typeset(tag,content,cls,block=false){
    const node=make(tag,null,cls),source=String(content??'');
    function formula(tex,display,raw){
      const span=make('span',null,display?'pr-display':'pr-inline');
      try{
        if(!window.katex||tex.length>8000)throw Error();
        katex.render(tex,span,{output:'mathml',displayMode:display,strict:'ignore',
          trust:false,throwOnError:true,maxExpand:500,maxSize:15});
        node.append(span);
      }catch{node.append(make('code',raw))}
    }
    if(block)formula(source.trim().replace(/^\$\$|\$\$$/g,''),true,source);
    else{
      let offset=0;
      for(const m of source.matchAll(/\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g)){
        node.append(source.slice(offset,m.index));
        formula(m[1]??m[2],!!m[1],m[0]);offset=m.index+m[0].length;
      }
      node.append(source.slice(offset));
    }
    return node;
  }
  async function read(r){
    if(r.online&&!online.ready)return access(r);
    const rev=frame(r.paper?.name||r.name,true);
    loading=new AbortController();
    const menu=make('div',null,'pr-menu'),doc=make('div',null,'pr-doc');
    doc.tabIndex=0;doc.style.fontSize=size+'px';
    const status=make('p',r.online?'正在載入並解密全文…':'正在開啟本機全文…');
    doc.append(status);dialog.append(menu,doc);
    const buttons=[];
    const jump=make('select');jump.setAttribute('aria-label','前往章節');
    function position(){
      const top=doc.getBoundingClientRect().top;
      return [...doc.children].find(n=>n.getBoundingClientRect().bottom>top);
    }
    function apply(next,focus=true){
      const row=focus?position():null;
      mode=next;doc.dataset.mode=mode;
      for(const b of buttons)b.setAttribute('aria-pressed',String(b.dataset.mode===mode));
      if(row)doc.scrollTop=row.offsetTop;
      if(focus)memory.set('paperReaderMode',mode);
    }
    function zoom(diff){
      const anchor=position();
      size=Math.min(26,Math.max(13,size+diff));doc.style.fontSize=size+'px';
      if(anchor)doc.scrollTop=anchor.offsetTop;
      memory.set('paperReaderSize',size);
    }
    const many=r.paper&&!r.online?mapped(r.paper):[];
    if(many.length>1){
      const choose=make('select');choose.setAttribute('aria-label','檔案版本');
      for(const x of many)choose.add(new Option(x.name,x.name,false,x===r));
      choose.onchange=()=>read(entries.get(choose.value));menu.append(choose);
    }
    const text=r.online||r.json||r.packed||r.en||r.zh;
    if(text){
      for(const [code,title] of [['zh','中文譯文'],['en','英文原文'],['both','中英對照']]){
        const b=btn(title,()=>apply(code));b.dataset.mode=code;buttons.push(b);menu.append(b);
      }
      menu.append(jump,btn('字－',()=>zoom(-1)),btn('字＋',()=>zoom(1)));
    }
    if(r.online&&r.paper.url?.startsWith('https://')){
      const a=make('a',r.paper.search?'搜尋原文 ↗':'原文來源 ↗');
      a.href=r.paper.url;a.target='_blank';a.rel='noopener noreferrer';menu.append(a);
    }
    for(const [ref,title] of [[r.pdf,'原文 PDF'],[r.zhpdf,'譯文 PDF']]){
      if(!ref)continue;
      const a=make('a',title+' ↗');a.target='_blank';a.rel='noopener noreferrer';menu.append(a);
      url(ref,rev).then(u=>{
        if(rev!==revision||!u)return;
        a.href=u;
        if(!text&&ref===(r.pdf||r.zhpdf)){
          const embed=make('iframe');embed.title=title;embed.src=u;doc.replaceChildren(embed);
        }
      }).catch(()=>{a.textContent=title+' 無法讀取';if(!text)status.textContent='請重新連結資料夾。'});
    }
    if(!text)return;
    try{
      const d=await decode(r);
      if(rev!==revision)return;
      doc.replaceChildren();
      const targets=[];
      function pair(tag,zh,en,cls=''){
        const row=make('div',null,'pr-pair '+cls);
        row.append(typeset(tag,zh||en,'pr-zh'),typeset(tag,en||zh,'pr-en'));doc.append(row);return row;
      }
      function heading(tag,zh,en){
        const row=pair(tag,zh,en,'pr-heading');
        jump.add(new Option(zh||en||'章節',String(targets.length)));targets.push(row);
      }
      function sections(nodes){
        for(const s of nodes||[]){
          if(s.title||s.translated_title)heading(s.level>1?'h4':'h3',s.translated_title,s.title);
          for(const b of s.content||[]){
            if(typeof b==='string'){doc.append(make('p',b,'pr-common'));continue}
            if(!b)continue;
            if(b.type==='figure'){
              const img=make('img');img.dataset.src=String(b.src||'');img.alt=b.alt||'論文插圖';img.loading='lazy';
              const f=make('figure');f.append(img);doc.append(f);
              img.onerror=()=>img.replaceWith(make('small','圖檔無法讀取，請對照原文 PDF。'));
              img.onclick=()=>img.classList.toggle('pr-large');
              observer.observe(img);
            }else if(b.type==='formula')doc.append(typeset('div',b.content,'pr-formula',true));
            else if(b.content||b.translated_content)pair('p',b.translated_content,b.content);
          }
          sections(s.children);
        }
      }
      observer=new IntersectionObserver(items=>{
        for(const entry of items)if(entry.isIntersecting&&rev===revision){
          observer.unobserve(entry.target);showImage(entry.target,r,rev);
        }
      },{root:doc,rootMargin:'650px'});
      heading('h2',d.translated_title,d.title||r.name);
      if(d.authors_info&&typeof d.authors_info==='string')doc.append(make('p',d.authors_info,'pr-common'));
      sections(d.sections);
      jump.onchange=()=>{doc.scrollTop=targets[+jump.value].offsetTop};
      doc.onscroll=()=>{
        let i=targets.length-1;
        while(i>0&&targets[i].offsetTop>doc.scrollTop+15)i--;
        jump.value=String(i);
      };
      const saved=memory.get('paperReaderMode','both');
      apply(['zh','en','both'].includes(saved)?saved:'both',false);
      const font=memory.get('paperReaderSize',16);
      size=Number.isInteger(font)&&font>=13&&font<=26?font:16;doc.style.fontSize=size+'px';
      doc.scrollTop=0;
    }catch{
      if(rev!==revision)return;
      if(r.online)doc.replaceChildren(make('p','全文暫時無法載入，請檢查網路或開啟原文來源。'),btn('重試',()=>read(r)));
      else doc.textContent='讀取失敗，請重新連結資料夾或開啟上方 PDF。';
    }
  }
  return {init,label,library,close,access,onlineLabel:()=>online?.label(),has:p=>!!preferred(p),bilingual:p=>!!preferred(p)?.dual,
    open(p){fromShelf=false;const r=preferred(p);if(r)read(r);else library()}};
})();
