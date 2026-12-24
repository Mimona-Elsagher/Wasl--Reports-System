/* The student sign-in dialog: first name, family name, password; the list of names stays empty
   until he has typed his first name, then it offers the matching students.
   node test/student-dialog-test.js */
const fs=require('fs'),path=require('path'),http=require('http');const {execFile}=require('child_process');
const ROOT=path.join(__dirname,'..'),PORT=8521;
let fails=0;
function ok(n,c,x){ if(!c){fails++;console.log('FAIL  '+n+(x?'  '+x:''));} else console.log('PASS  '+n+(x?'  '+x:'')); }
const NAMES=['Haroun Alqirsh','Hana Adel','Salem KSA'];
const server=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://127.0.0.1');
  if(u.pathname==='/exec'){
    if(u.searchParams.get('action')) console.log('GET ' + u.search);
    res.writeHead(200,{'Content-Type':'application/json'});
    if(req.method==='GET'){
      const q=String(u.searchParams.get('prefix')||'').toLowerCase();
      const list=NAMES.filter(n=>!q||n.toLowerCase().indexOf(q)>-1);
      return res.end(JSON.stringify({ok:true,names:list}));
    }
    let b='';req.on('data',c=>b+=c);req.on('end',()=>res.end(JSON.stringify({ok:true,names:NAMES,version:92})));
    return;
  }
  if(u.pathname==='/wasl-config.js'){res.writeHead(200,{'Content-Type':'application/javascript'});
    return res.end('window.WASL_CONFIG={SCRIPT_URL:"http://127.0.0.1:'+PORT+'/exec"};');}
  const f=path.join(ROOT,u.pathname);
  if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){res.writeHead(404);return res.end('no')}
  let body=fs.readFileSync(f);
  if(/\.html$/.test(u.pathname)){
    body=String(body).replace('</body>',`<script>
setTimeout(function(){
  var out={};
  var btn=document.querySelector('[data-role="student"]'); if(btn) btn.click();
  setTimeout(function(){
    out.first=!!document.getElementById('role-name') && getComputedStyle(document.getElementById('role-name-wrap')).display!=='none';
    out.family=!!document.getElementById('role-name2') && getComputedStyle(document.getElementById('role-name2-wrap')).display!=='none';
    out.pass=!!document.getElementById('role-pass');
    out.placeholder=(document.getElementById('role-name')||{}).placeholder||'';
    out.suggBefore=document.getElementById('role-name-sugg')?document.getElementById('role-name-sugg').classList.contains('open'):false;
    var f1=document.getElementById('role-name');
    f1.value='Ha'; f1.dispatchEvent(new Event('input',{bubbles:true}));
    setTimeout(function(){
      var box=document.getElementById('role-name-sugg');
      out.suggOpen=!!box && box.classList.contains('open');
      out.suggNames=box?[].map.call(box.querySelectorAll('button'),function(b){return b.textContent;}):[];
      var i1=document.getElementById('role-name'), i2=document.getElementById('role-name2'), ip=document.getElementById('role-pass');
      var r1=i1.getBoundingClientRect(), r2=i2.getBoundingClientRect(), rp=ip.getBoundingClientRect();
      out.w={first:Math.round(r1.width), family:Math.round(r2.width), pass:Math.round(rp.width)};
      out.h={family:Math.round(r2.height)};
      out.top={first:Math.round(r1.top), family:Math.round(r2.top), pass:Math.round(rp.top)};
      out.overlap=Math.max(0, Math.min(r2.bottom, rp.top) - Math.max(r2.top, rp.top));
      out.cardW=Math.round(document.getElementById('role-card').getBoundingClientRect().width);
      document.body.setAttribute('data-sd',JSON.stringify(out));
    },700);
  },400);
},1800);</script></body>`);
  }
  res.writeHead(200,{'Content-Type':path.extname(f)==='.js'?'application/javascript':'text/html; charset=utf-8'});
  res.end(body);
});
function run(){return new Promise(r=>execFile('/usr/bin/google-chrome',['--headless=new','--no-sandbox','--disable-gpu','--hide-scrollbars',
 '--window-size=390,1400','--virtual-time-budget=14000','--dump-dom','http://127.0.0.1:'+PORT+'/index.html'],{timeout:90000,maxBuffer:40*1024*1024},(e,so)=>{
  const m=String(so||'').match(/data-sd="([^"]*)"/);let o={};try{o=JSON.parse((m?m[1]:'').replace(/&quot;/g,'"').replace(/&amp;/g,'&'));}catch(x){}
  r(o);}))}
(async()=>{await new Promise(r=>server.listen(PORT,r));
  const v=await run();
  ok('the dialog asks for a first name', v.first===true, JSON.stringify(v));
  ok('and a family name of its own', v.family===true, String(v.family));
  ok('and a password', v.pass===true, String(v.pass));
  ok('the first field says first name', /First name/i.test(String(v.placeholder)), String(v.placeholder));
  ok('no suggestions before he types', v.suggBefore===false, String(v.suggBefore));
  ok('typing a first name opens the list', v.suggOpen===true, String(v.suggOpen));
  ok('and it offers only the matching students', JSON.stringify(v.suggNames)==='["Haroun Alqirsh","Hana Adel"]', JSON.stringify(v.suggNames));
  ok('the family name is as wide as the first name', v.w && v.w.family===v.w.first && v.w.pass===v.w.first, JSON.stringify(v.w));
  ok('it has a real height', v.h && v.h.family>=36, JSON.stringify(v.h));
  ok('the three fields stack in order', v.top && v.top.first < v.top.family && v.top.family < v.top.pass, JSON.stringify(v.top));
  ok('nothing overlaps', v.overlap===0, String(v.overlap));
  /* the picture itself, for the record */
  await new Promise(r=>execFile('/usr/bin/google-chrome',['--headless=new','--no-sandbox','--disable-gpu','--hide-scrollbars',
    '--window-size=390,1400','--virtual-time-budget=14000','--screenshot=/downloads/student-dialog-en.png',
    'http://127.0.0.1:'+PORT+'/index.html'],{timeout:90000,maxBuffer:40*1024*1024},()=>r()));
  server.close(); process.exit(fails?1:0);
})();
