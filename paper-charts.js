'use strict';
const paperCharts=(()=>{
  const colors=['#086859','#2869bc','#be6227','#8853b1','#ad375f'];
  function counts(rows,key){
    const m=new Map();
    for(const p of rows)for(const name of new Set([p[key]].flat()))m.set(name,(m.get(name)||0)+1);
    return [...m].sort((a,b)=>b[1]-a[1]||String(a[0]).localeCompare(String(b[0]),'zh-TW'));
  }
  function render(rows,e){
    const years=counts(rows,'year').map(x=>x[0]).sort((a,b)=>a-b);
    const pick=(key,value,label)=>'<button data-act="pick" data-key="'+key+'" data-value="'+e(value)+'">'+label+'</button>';
    function chart(title,key){
      const all=key==='year',series=all?[['篇數',rows.length]]:counts(rows,key).slice(0,5);
      if(!series.length)return '<section><h2>'+title+'</h2>沒有可辨識的作者。</section>';
      const values=series.map(([v])=>years.map(y=>rows.filter(p=>p.year===y&&(all||[p[key]].flat().includes(v))).length));
      const top=Math.max(...values.flat()),step=Math.max(1,Math.ceil(top/4));
      const w=all?1040:535,h=194,dx=(w-60)/years.length;
      const x=i=>40+(i+.5)*dx,y=n=>h-169*n/(4*step);
      let svg='<svg viewBox="0 0 '+w+' 225" role="img" aria-label="'+title+'，詳細數字見下方表格">';
      for(let j=0;j<=4;j++){
        const pos=y(j*step);
        svg+='<path d="M36 '+pos+' H'+(w-12)+'" stroke="#dbe9e4"/><text x="28" y="'+(pos+4)+'" text-anchor="end">'+(j*step)+'</text>';
      }
      years.forEach((yr,i)=>{
        if(i%Math.ceil(years.length/(all?17:9))===0&&x(years.length-1)-x(i)>35||i===years.length-1)
          svg+='<text text-anchor="middle" x="'+x(i)+'" y="216">'+yr+'</text>';
      });
      values.forEach((nums,j)=>{
        if(!all)svg+='<polyline fill="none" stroke="'+colors[j]+'" stroke-width="2" points="'+nums.map((n,i)=>x(i)+','+y(n)).join(' ')+'"/>';
        nums.forEach((n,i)=>{
          const info=e(series[j][0])+' · '+years[i]+' 年 · '+n+' 篇';
          if(all){
            const bw=Math.min(dx*.68,58);
            svg+='<g data-act="pick" data-key="year" data-value="'+years[i]+'"><title>'+info+'</title><rect x="'+(x(i)-bw/2)+'" y="'+y(n)+'" height="'+(h-y(n))+'" width="'+bw+'" rx="3" fill="#188270"/><text x="'+x(i)+'" y="'+(y(n)-6)+'" text-anchor="middle">'+n+'</text></g>';
          }else if(n)svg+='<circle data-act="pick" data-key="'+key+'" data-value="'+e(series[j][0])+'" cx="'+x(i)+'" cy="'+y(n)+'" r="3.9" stroke="white" fill="'+colors[j]+'"><title>'+info+'</title></circle>';
        });
      });
      const legend=all?'':series.map(([s,n],i)=>pick(key,s,'<i style="background:'+colors[i]+'"></i>'+e(s)+' · '+n)).join('');
      return '<section class="pb-chart '+(all?'pb-wide':'')+'"><h2>'+title+'</h2><div class="row">'+legend+'</div>'+svg+'</svg>'+
        '<details><summary>查看逐年數據</summary><div class="pb-scroll"><table><thead><tr><th>年份</th>'+series.map(([s])=>'<th>'+e(s)+'</th>').join('')+'</tr></thead><tbody>'+
        years.map((yr,i)=>'<tr><th>'+pick('year',yr,yr)+'</th>'+values.map(ns=>'<td>'+ns[i]+'</td>').join('')+'</tr>').join('')+'</tbody></table></div></details></section>';
    }
    const main=rows.filter(p=>p.roles.includes('主文獻')).length;
    const topics=counts(rows,'tags');
    return '<div class="pb-analysis"><section class="pb-wide"><div class="section-head"><h2>研究趨勢</h2><b>'+rows.length+' 篇 · 主文獻 '+main+' 篇</b></div>'+
      '<p>依目前篩選結果統計，只列有收錄的年份。每篇的共同作者各計一次，未列名的作者不計。點選年份、作者或出處可查看論文。</p></section>'+
      chart('逐年論文數','year')+chart('主要作者 · 前 5 名','authors')+chart('主要出處 · 前 5 名','venue')+
      '<section class="pb-wide"><h2>研究主題與收錄範圍</h2><p>按題名、方法和分類關鍵字標記。同一篇可跨主題、版本與角色，欄位不宜相加。</p><div class="pb-scroll"><table><thead><tr><th>研究主題</th><th>共計</th><th>主文獻</th><th>Neighbor</th><th>有 PDF</th><th>近三個收錄年份</th></tr></thead><tbody>'+
      topics.map(([name,n])=>{
        const group=rows.filter(p=>p.tags.includes(name));
        return '<tr><th>'+pick('tags',name,e(name))+'</th><td>'+n+'</td><td>'+group.filter(p=>p.roles.includes('主文獻')).length+'</td><td>'+group.filter(p=>p.roles.includes('Neighbor')).length+'</td><td>'+group.filter(p=>p.full).length+'</td><td>'+group.filter(p=>years.slice(-3).includes(p.year)).length+'</td></tr>';
      }).join('')+'</tbody></table></div></section></div>';
  }
  return {counts,render};
})();
