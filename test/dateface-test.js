/* A date field the phone cannot push around: the box is the cell width, the visible text follows
   the value, and the value itself is exactly what was picked.
   node test/dateface-test.js */
const fs=require('fs'),path=require('path'),http=require('http');const {execFile}=require('child_process');
const ROOT=path.join(__dirname,'..'),PORT=8471; let LANG='en';
let fails=0;
function ok(n,c,x){ if(!c){fails++;console.log('FAIL  '+n+(x?'  '+x:''));} else console.log('PASS  '+n+(x?'  '+x:'')); }
const server=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://127.0.0.1');
  const js=s=>{res.writeHead(200,{'Content-Type':'application/javascript'});res.end(s)};
  if(u.pathname==='/exec'){
    if(req.method==='POST'){let b='';req.on('data',c=>b+=c);req.on('end',()=>{res.writeHead(200,{'Content-Type':'application/json'});
      res.end(JSON.stringify({ok:true,version:90,names:['Haroun Alqirsh'],teachers:['Menna Nour'],schedules:[],lessons:[],zones:[],people:[],places:[]}));});return;}
    res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify({ok:true,names:['Haroun Alqirsh'],version:90}));
  }
  if(u.pathname==='/wasl-config.js')return js('window.WASL_CONFIG={SCRIPT_URL:"http://127.0.0.1:'+PORT+'/exec",SHEET_ID:"x"};');
  if(u.pathname==='/wasl-session.js')return js('window.WASL_SESSION={read:function(){return {role:"admin",name:"Mimona Elsagher",pass:"p",token:"t",tokenExp:Date.now()+86400000};},token:function(){return "t";},clear:function(){}};');
  const f=path.join(ROOT,u.pathname);
  if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){res.writeHead(404);return res.end('no')}
  let body=fs.readFileSync(f);
  if(/\.html$/.test(u.pathname)){
    body=String(body).replace('</head>',`<script>try{localStorage.setItem('wasl_role_v1',JSON.stringify({role:'admin',name:'Mimona',pass:'p',token:'t',tokenExp:Date.now()+86400000,exp:Date.now()+86400000}));localStorage.setItem('wasl_lang_v1','${LANG}');}catch(e){}</script></head>`)
    .replace('</body>',`<script>
setTimeout(function(){
  var c=document.getElementById('one-card'); if(c) c.style.display='block';
  setTimeout(function(){
    var inp=document.getElementById('o-date'), t=document.getElementById('o-time');
    var out={};
    if(inp){ var b=inp.parentNode, cell=b.parentNode.getBoundingClientRect();
      out.boxW=Math.round(b.getBoundingClientRect().width); out.cellW=Math.round(cell.width);
      inp.value='2026-12-18'; inp.dispatchEvent(new Event('input',{bubbles:true}));
      out.shown=(b.querySelector('.dateface-show')||{}).textContent; out.value=inp.value;
      out.overflow=Math.round(document.documentElement.scrollWidth-window.innerWidth);
    }
    if(t){ var bt=t.parentNode; t.value='17:30'; t.dispatchEvent(new Event('input',{bubbles:true}));
      out.timeShown=(bt.querySelector('.dateface-show')||{}).textContent; out.timeValue=t.value;
      out.timeW=Math.round(bt.getBoundingClientRect().width);
    }
    out.build=(document.getElementById('wasl-build')||{}).textContent||'';
    out.html=inp&&inp.parentNode?String(inp.parentNode.outerHTML).slice(0,180):'none';
    out.cls=inp&&inp.parentNode?inp.parentNode.className:'none';
    document.body.setAttribute('data-df',JSON.stringify(out));
  },1200);
},2200);</script></body>`);
  }
  res.writeHead(200,{'Content-Type':path.extname(f)==='.js'?'application/javascript':'text/html; charset=utf-8'});
  res.end(body);
});
function run(lang){LANG=lang;return new Promise(r=>execFile('/usr/bin/google-chrome',['--headless=new','--no-sandbox','--disable-gpu','--hide-scrollbars',
  '--window-size=390,1600','--virtual-time-budget=15000','--dump-dom','http://127.0.0.1:'+PORT+'/schedules.html'],{timeout:90000,maxBuffer:40*1024*1024},(e,so)=>{
    const m=String(so||'').match(/data-df="([^"]*)"/); let o={}; try{o=JSON.parse((m?m[1]:'').replace(/&quot;/g,'"').replace(/&amp;/g,'&'));}catch(x){}
    r(o);}))}
(async()=>{await new Promise(r=>server.listen(PORT,r));
  let v=await run('en');
  ok('the date sits in a box we draw', typeof v.boxW==='number' && v.boxW>0, JSON.stringify(v));
  ok('the box is exactly the cell width', Math.abs(v.boxW-v.cellW)<=1, JSON.stringify([v.boxW,v.cellW]));
  ok('the picked date shows in our own words', v.shown==='18/12/2026', String(v.shown));
  ok('the value the page saves is unchanged', v.value==='2026-12-18', String(v.value));
  ok('the time shows too', v.timeShown==='5:30 PM', String(v.timeShown));
  ok('the time value is unchanged', v.timeValue==='17:30', String(v.timeValue));
  ok('nothing scrolls sideways', v.overflow<=0, String(v.overflow));
  ok('the build mark is on the page', !!v.build, String(v.build));
  v=await run('ar'); console.log('AR ' + JSON.stringify(v));
  ok('Arabic: the date shows day first in Arabic digits', v.shown==='١٨/١٢/٢٠٢٦', String(v.shown));
  ok('Arabic: the time reads in Arabic', /مساءً|م/.test(String(v.timeShown)), String(v.timeShown));
  ok('Arabic: the box is the cell width', Math.abs(v.boxW-v.cellW)<=1, JSON.stringify([v.boxW,v.cellW]));
  server.close(); process.exit(fails?1:0);
})();
