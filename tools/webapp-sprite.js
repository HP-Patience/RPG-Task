// 取官方 SVG sprite：所有 <symbol> / <defs> / 内联 sprite 的完整内容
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

  // 1) 所有 symbol
  const symbols = await ev(`(()=>{
    const out=[];
    document.querySelectorAll('symbol').forEach(s=>{
      out.push({id:s.id, vb:s.getAttribute('viewBox'), html:s.outerHTML.replace(/\\s+/g,' ')});
    });
    return out;
  })()`);

  // 2) 页面上所有被 <use> 引用的 id
  const used = await ev(`(()=>{
    const set=new Set();
    document.querySelectorAll('use').forEach(u=>{
      const h=u.getAttribute('xlink:href')||u.getAttribute('href')||'';
      if(h.startsWith('#')) set.add(h.slice(1));
    });
    return [...set];
  })()`);

  // 3) 是否有外部 sprite 文件
  const extSprites = await ev(`(()=>{
    const out=[];
    document.querySelectorAll('svg use').forEach(u=>{
      const h=u.getAttribute('xlink:href')||u.getAttribute('href')||'';
      if(h&&!h.startsWith('#')) out.push(h);
    });
    return [...new Set(out)];
  })()`);

  fs.writeFileSync(path.join(OUT,'webapp-sprite.json'),JSON.stringify({symbols,used,extSprites},null,1));
  console.log('symbols:', symbols.length);
  console.log('used ids:', used.length, used.slice(0,40).join(', '));
  console.log('external sprite refs:', extSprites.length ? extSprites.slice(0,5) : 'none');
  if(symbols.length){
    console.log('--- symbol ids ---');
    console.log(symbols.map(s=>s.id).join(', '));
  }
})().catch(e=>{console.error('ERR',e.message);process.exit(1)});
