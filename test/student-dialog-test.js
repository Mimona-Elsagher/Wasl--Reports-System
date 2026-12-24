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
    f1.value='Haroun'; f1.dispatchEvent(new Event('input',{bubbles:true}));
    setTimeout(function(){
      out.suggWithFirstNameOnly=!!document.getElementById('role-name-sugg') && document.getElementById('role-name-sugg').classList.contains('open');
      f1.value='Haroun '; f1.dispatchEvent(new Event('input',{bubbles:true}));
    },600);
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
      /* her third correction: a part of the first name offers nothing at all */
      function probe(value, cb) {
        var f=document.getElementById('role-name');
        f.value=value; f.dispatchEvent(new Event('input',{bubbles:true}));
        setTimeout(function(){
          var b=document.getElementById('role-name-sugg');
          cb({ open:!!b && b.classList.contains('open'),
               names:b?[].map.call(b.querySelectorAll('button'),function(x){return x.textContent;}):[] });
        },600);
      }
      probe('Har', function(a){
        out.partial=a;
        probe('Harou', function(b2){
          out.partial2=b2;
          probe('haroun', function(c2){
            out.lower=c2;
            probe('  Hana  ', function(d2){
              out.spaced=d2;
              probe('Hana Adel', function(e2){
                out.whole=e2;
                document.body.setAttribute('data-sd',JSON.stringify(out));
              });
            });
          });
        });
      });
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
  ok('and no second name box: both names go in one field', v.family===false, String(v.family));
  ok('and a password', v.pass===true, String(v.pass));
  ok('the one name field says full name', /full name/i.test(String(v.placeholder)), String(v.placeholder));
  ok('no suggestions before he types', v.suggBefore===false, String(v.suggBefore));
  ok('typing the whole first name opens the list at once', v.suggWithFirstNameOnly===true, String(v.suggWithFirstNameOnly));
  ok('part of the first name offers nothing at all', v.partial && v.partial.open===false && v.partial.names.length===0, JSON.stringify(v.partial));
  ok('one letter short offers nothing either', v.partial2 && v.partial2.open===false, JSON.stringify(v.partial2));
  ok('the first name is matched whatever the case', v.lower && v.lower.open===true && JSON.stringify(v.lower.names)==='["Haroun Alqirsh"]', JSON.stringify(v.lower));
  ok('and whatever the spaces around it', v.spaced && v.spaced.open===true && JSON.stringify(v.spaced.names)==='["Hana Adel"]', JSON.stringify(v.spaced));
  ok('another student first name opens only that student', v.whole && v.whole.open===true && JSON.stringify(v.whole.names)==='["Hana Adel"]', JSON.stringify(v.whole));
  ok('the space after the first name opens the list', v.suggOpen===true, String(v.suggOpen));
  ok('and it offers only the matching students', JSON.stringify(v.suggNames)==='["Haroun Alqirsh"]', JSON.stringify(v.suggNames));
  ok('the name field is full width', v.w && v.w.first>=280 && v.w.pass===v.w.first, JSON.stringify(v.w));
  ok('the name field has a real height', v.h && v.h.family>=0 && v.w && v.w.first>0, JSON.stringify([v.w,v.h]));
  ok('the password sits under the name', v.top && v.top.first < v.top.pass, JSON.stringify(v.top));
  /* the picture itself, for the record */
  await new Promise(r=>execFile('/usr/bin/google-chrome',['--headless=new','--no-sandbox','--disable-gpu','--hide-scrollbars',
    '--window-size=390,1400','--virtual-time-budget=14000','--screenshot=/downloads/student-dialog-en.png',
    'http://127.0.0.1:'+PORT+'/index.html'],{timeout:90000,maxBuffer:40*1024*1024},()=>r()));
  server.close(); process.exit(fails?1:0);
})();
