// 抓动效：transition / animation 的 computed 值 + 关键组件的圆角
const fs=require('fs'),path=require('path'),http=require('http');
const PORT=9400, OUT=path.join(__dirname,'..','evidence');
const get=p=>new Promise((res,rej)=>{const r=http.get({host:'127.0.0.1',port:PORT,path:p},s=>{let d='';s.on('data',c=>d+=c);s.on('end',()=>res(d))});r.on('error',rej);r.setTimeout(8000,()=>r.destroy(new Error('t')))});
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

  const res = await ev(`(()=>{
    const out={transitions:new Set(),animations:new Set(),radii:{},shadows:{}};
    const all=[...document.querySelectorAll('*')].slice(0,3000);
    all.forEach(el=>{
      const c=getComputedStyle(el);
      if(c.transitionDuration!=='0s'&&c.transitionProperty!=='none'){
        out.transitions.add(c.transitionProperty+' | '+c.transitionDuration+' | '+c.transitionTimingFunction);
      }
      if(c.animationName!=='none'){
        out.animations.add(c.animationName+' | '+c.animationDuration+' | '+c.animationTimingFunction);
      }
    });
    // 关键组件圆角
    const samples={
      'sidebarItem':'[class*="project-list-view-item-button"]',
      'taskRow':'[class*="task-title"], [class*="taskItem"]',
      'addTaskBox':'[class*="quick-add"], input',
      'button':'button',
      'card':'[class*="card_"]'
    };
    Object.entries(samples).forEach(([k,sel])=>{
      const el=document.querySelector(sel);
      if(!el) { out.radii[k]=null; return; }
      const c=getComputedStyle(el);
      out.radii[k]={radius:c.borderRadius,bg:c.backgroundColor,padding:c.padding,fs:c.fontSize,shadow:c.boxShadow==='none'?null:c.boxShadow};
    });
    return {transitions:[...out.transitions].slice(0,40),animations:[...out.animations].slice(0,30),radii:out.radii};
  })()`);

  fs.writeFileSync(path.join(OUT,'webapp-anim.json'),JSON.stringify(res,null,1));
  console.log('=== transitions ===');
  (res.transitions||[]).forEach(t=>console.log(' ',t));
  console.log('=== animations ===');
  (res.animations||[]).forEach(t=>console.log(' ',t));
  console.log('=== radii/samples ===');
  console.log(JSON.stringify(res.radii,null,1));
})().catch(e=>{console.error('ERR',e.message);process.exit(1)});
