// 从已登录的 webapp 提取：全部 SVG / CSS 变量 / keyframes / 侧栏图标序列 / 主区结构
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

  // A. 侧栏（左 48px 图标栏）每个图标：位置 + 层级 + label + 完整 svg
  const rail = await ev(`(()=>{
    const out=[];
    // 找所有 svg，按 x 坐标归到左侧栏（x < 50）
    const svgs=[...document.querySelectorAll('svg')];
    svgs.forEach(s=>{
      const r=s.getBoundingClientRect();
      if(r.width===0||r.height===0) return;
      if(r.left>56) return;
      let p=s.closest('[role=button],button,a,li,[data-testid],[aria-label]');
      let label='';
      // 往上找最多 4 层，取 aria-label / title / data-*
      let cur=s;
      for(let i=0;i<5&&cur;i++){
        label=label||cur.getAttribute?.('aria-label')||cur.getAttribute?.('title')||'';
        cur=cur.parentElement;
      }
      out.push({top:Math.round(r.top),left:Math.round(r.left),w:Math.round(r.width),
        label, cls:s.getAttribute('class')||'', vb:s.getAttribute('viewBox'),
        html:s.outerHTML.replace(/\\s+/g,' ')});
    });
    out.sort((a,b)=>a.top-b.top);
    return out;
  })()`);

  // B. 主内容区所有 svg（标题栏 / 任务行）
  const contentSvgs = await ev(`(()=>{
    const out=[];
    [...document.querySelectorAll('svg')].forEach(s=>{
      const r=s.getBoundingClientRect();
      if(r.width===0) return;
      out.push({top:Math.round(r.top),left:Math.round(r.left),w:Math.round(r.width),
        cls:s.getAttribute('class')||'', vb:s.getAttribute('viewBox'), html:s.outerHTML.replace(/\\s+/g,' ')});
    });
    return out.sort((a,b)=>a.top-b.top||a.left-b.left).slice(0,80);
  })()`);

  // C. CSS 变量（从 documentElement + 各组件的 computed style 里提）
  const vars = await ev(`(()=>{
    const out={};
    const st=getComputedStyle(document.documentElement);
    for(let i=0;i<st.length;i++){const p=st[i]; if(p.startsWith('--')) out[p]=st.getPropertyValue(p).trim()}
    // 也从 body / #root 收集
    ['body','#root','#app'].forEach(sel=>{
      const el=document.querySelector(sel); if(!el) return;
      const c=getComputedStyle(el);
      for(let i=0;i<c.length;i++){const p=c[i]; if(p.startsWith('--')&&!out[p]) out[p]=c.getPropertyValue(p).trim()}
    });
    return out;
  })()`);

  // D. @keyframes
  const kf = await ev(`(()=>{
    const out=[];
    for(const sheet of document.styleSheets){
      let rules; try{rules=sheet.cssRules}catch(_){continue}
      const walk=(rs)=>{
        for(const r of rs){
          if(r.cssRules&&r.type!==7) { walk(r.cssRules); continue }
          if(r.type===7||r.constructor.name==='CSSKeyframesRule'){
            out.push('@keyframes '+r.name+' {'+[...r.cssRules].map(k=>k.cssText).join('')+'}');
          }
        }
      };
      try{walk(rules)}catch(_){}
    }
    return [...new Set(out)];
  })()`);

  // E. 任务行 DOM
  const rowDom = await ev(`(()=>{
    const rows=[...document.querySelectorAll('[class*=taskRow],[class*=TaskRow],[class*=task-row]')];
    if(!rows.length){
      // 兜底：找含 checkbox 的行
      const cb=[...document.querySelectorAll('input[type=checkbox],[class*=checkbox]')];
      if(cb.length){
        let p=cb[0]; for(let i=0;i<6&&p;i++){p=p.parentElement}
        return p?{fallback:true,html:p.outerHTML.replace(/\\s+/g,' ').slice(0,3000)}:null;
      }
      return null;
    }
    return {cls:rows[0].className, html:rows[0].outerHTML.replace(/\\s+/g,' ').slice(0,3000)};
  })()`);

  // F. 组件类名清单
  const classes = await ev(`(()=>{
    const set=new Set();
    document.querySelectorAll('[class]').forEach(el=>{
      const c=el.getAttribute('class')||'';
      c.split(/\\s+/).forEach(x=>{if(x&&!x.startsWith('sc-'))set.add(x)});
    });
    return [...set].slice(0,400);
  })()`);

  const dump={rail,contentSvgs,vars,kf,rowDom,classes};
  fs.writeFileSync(path.join(OUT,'webapp-extract.json'),JSON.stringify(dump,null,1));
  console.log('rail icons:', Array.isArray(rail)?rail.length:rail);
  console.log('content svgs:', Array.isArray(contentSvgs)?contentSvgs.length:0);
  console.log('css vars:', vars&&!vars.__err?Object.keys(vars).length:0);
  console.log('keyframes:', Array.isArray(kf)?kf.length:0);
  console.log('rowDom:', rowDom&&!rowDom.__err?(rowDom.fallback?'fallback':'ok'):'none');
  console.log('classes:', Array.isArray(classes)?classes.length:0);
})().catch(e=>{console.error('ERR',e.message);process.exit(1)});
