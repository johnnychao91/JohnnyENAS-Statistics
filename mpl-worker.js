'use strict';
// Only runtime packages are fetched from the CDN. All series stay in this worker.
const base='https://cdn.jsdelivr.net/pyodide/v0.29.3/full/';
const step=label=>postMessage({step:label});
async function asset(path,options){
  const response=await fetch(path,options);
  if(!response.ok)throw Error(path+' '+response.status);
  return response;
}
async function installFont(){
  const bytes=new Uint8Array(await (await asset('./NotoSansTC-Regular.ttf.gz')).arrayBuffer());
  if(bytes[0]!==31||bytes[1]!==139)return bytes;
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
async function boot(){
  step('正在載入瀏覽器版 Python…');
  const [font,source,loader]=await Promise.all([
    installFont(),asset('./figure.py?v=overlay1').then(r=>r.text()),
    asset(base+'pyodide.js',{integrity:'sha256-cY1A8cAV3SXsckzI/E4jJdakWpKuIlEh/2lT8iShb3I='}).then(r=>r.arrayBuffer())
  ]);
  const url=URL.createObjectURL(new Blob([loader],{type:'text/javascript'}));
  try{importScripts(url)}finally{URL.revokeObjectURL(url)}
  const py=await loadPyodide({indexURL:base});
  step('正在載入 Matplotlib 與數值套件…');
  await py.loadPackage('matplotlib');
  step('正在準備圖表與中文字型…');
  py.FS.writeFile('/tmp/tc.ttf',font);
  py.runPython(source);
  return py;
}
const runtime=boot();
runtime.then(()=>postMessage({ready:true}),err=>postMessage({error:String(err)}));
self.onmessage=async({data:{id,payload,width,height,view,format,orbit}})=>{
  try{
    const py=await runtime;
    if(payload){
      py.globals.set('spec_json',JSON.stringify(payload));
      py.globals.set('size_json',JSON.stringify([width,height]));
      py.runPython('try:\n    create(json.loads(spec_json), *json.loads(size_json))\nfinally:\n    del spec_json');
    }
    py.globals.set('view_json',JSON.stringify(view||null));
    if(orbit){
      const matrix=JSON.parse(py.runPython('camera(json.loads(view_json))'));
      postMessage({id,matrix});return;
    }
    py.globals.set('fmt',format||'');
    const result=py.runPython('export(fmt) if fmt else draw(json.loads(view_json))');
    try{
      const [meta,bytes]=format?[null,result.toJs()]:result.toJs();
      postMessage({id,meta:meta&&JSON.parse(meta),bytes},[bytes.buffer]);
    }finally{result.destroy()}
  }catch(err){postMessage({id,error:String(err)})}
};
