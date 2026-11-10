// 切深色模式，再抓一遍变量 + 组件尺寸
const fs=require('fs'),path=require('path'),http=require('http');
const PORT=9400, OUT=path.join(__dirname,'..','evidence');
const get=p=>new Promise((res,rej)=>{const r=http.get({host:'127.0.0.1',port:PORT,path:p},s=>{let d='';s.on('data',c=>d+=c);s.on('end',()=>res(d))});r.on('error',rej);r.setTimeout(8000,()=>r.destroy(new Error('t')))});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
  const list=JSON.parse(await get('/json/list'));
  const page=list.find(t=>t.type==='page');
  const ws=new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r,j)=>{ws.onopen=r;ws.onerror=()=>j(new Error('ws'))});
  let id=0;const pend=new Map();
  ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pend.has(m.id)){const{res,rej}=pend.get(m.id);pend.delete(m.id);m.error?rej(new Error(JSON.stringify(m.error))):res(m.result)}};
  const send=(me,p={})=>new Promise((res,rej)=>{const mid=++id;pend.set(mid,{res,rej});ws.send(JSON.stringify({id:mid,method:me,params:p}))});
  await send('Runtime.enable');
  const ev=async(expr)=>{const r=await send('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true,userGesture:true});
    if(r.exceptionDetails) return {__err:r.exceptionDetails.exception?.description||'err'};
    return r.result.value;};

  // A. 精确测量关键区域尺寸
  const dims = await ev(`(()=>{
    const pick=(sel)=>{const el=document.querySelector(sel); if(!el) return null; const r=el.getBoundingClientRect(); const c=getComputedStyle(el);
      return {w:Math.round(r.width),h:Math.round(r.height),x:Math.round(r.left),y:Math.round(r.top),
        bg:c.backgroundColor,color:c.color,fs:c.fontSize,fw:c.fontWeight,lh:c.lineHeight,border:c.borderColor,padding:c.padding};};
    const out={};
    // 左侧 48 图标栏
    out.rail = pick('nav') || pick('[class*=sidebar]');
    // 尝试用坐标找：宽度在 40-60 之间的固定左栏
    const all=[...document.querySelectorAll('div,nav,aside')];
    const rail=all.find(el=>{const r=el.getBoundingClientRect(); return r.left<2&&r.width>=40&&r.width<=60&&r.height>500});
    if(rail){const r=rail.getBoundingClientRect();const c=getComputedStyle(rail);
      out.railFound={w:Math.round(r.width),bg:c.backgroundColor,borderRight:c.borderRightColor};}
    // 次级面板（243px 左右）
    const panel=all.find(el=>{const r=el.getBoundingClientRect(); return r.left>=40&&r.left<80&&r.width>=200&&r.width<=300&&r.height>500});
    if(panel){const r=panel.getBoundingClientRect();const c=getComputedStyle(panel);
      out.panelFound={w:Math.round(r.width),x:Math.round(r.left),bg:c.backgroundColor,borderRight:c.borderRightColor};}
    // 任务行高度
    const rows=[...document.querySelectorAll('[class*=task]')].filter(el=>{const r=el.getBoundingClientRect(); return r.height>25&&r.height<60&&r.width>400});
    if(rows.length){const r=rows[0].getBoundingClientRect();const c=getComputedStyle(rows[0]);
      out.rowFound={h:Math.round(r.height),fs:c.fontSize,lh:c.lineHeight,padding:c.padding};}
    // 侧栏条目高度
    const items=[...document.querySelectorAll('[class*=list],[class*=List]')].filter(el=>{const r=el.getBoundingClientRect(); return r.height>=28&&r.height<=44&&r.width>150&&r.width<260});
    if(items.length){const r=items[0].getBoundingClientRect();const c=getComputedStyle(items[0]);
      out.itemFound={h:Math.round(r.height),w:Math.round(r.width),fs:c.fontSize};}
    // body 字体
    out.bodyFont=getComputedStyle(document.body).fontFamily;
    out.bodyFs=getComputedStyle(document.body).fontSize;
    return out;
  })()`);

  // B. 尝试切深色：找主题按钮
  const themeTry = await ev(`(()=>{
    // 方法1：html/body 上的 class
    const cands=[...document.querySelectorAll('[class*=theme],[class*=Theme],[data-theme],[aria-label*=主题]')];
    return cands.map(c=>({tag:c.tagName,cls:(c.className||'').toString().slice(0,60),txt:(c.textContent||'').trim().slice(0,20)})).slice(0,10);
  })()`);

  // C. 深色变量的来源：找带 .dark 前缀的规则
  const darkVars = await ev(`(()=>{
    const out={};
    for(const sheet of document.styleSheets){
      let rules; try{rules=sheet.cssRules}catch(_){continue}
      const walk=(rs)=>{
        for(const r of rs){
          if(r.cssRules&&r.type!==7){walk(r.cssRules);continue}
          const sel=r.selectorText||'';
          if(/\\.dark|\\[data-theme.*dark|prefers-color-scheme://s*dark/.test(sel)&&r.style){
            for(const p of r.style){ if(p.startsWith('--')) out[p]=r.style.getPropertyValue(p).trim() }
          }
        }
      };
      try{walk(rules)}catch(_){}
    }
    return out;
  })()`);

  fs.writeFileSync(path.join(OUT,'webapp-dims.json'),JSON.stringify({dims,themeTry,darkVars},null,1));
  console.log('DIMS', JSON.stringify(dims,null,1));
  console.log('THEME CANDIDATES', JSON.stringify(themeTry));
  console.log('DARK VARS', Object.keys(darkVars).length);
})().catch(e=>{console.error('ERR',e.message);process.exit(1)});
