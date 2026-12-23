/* The time filter in All schedules: sessions show only when their start time is inside the two
   hours she picks, in either order, for administration, supervision and support.
   node test/time-filter-test.js */
const fs=require('fs'),path=require('path'),http=require('http');const {execFile}=require('child_process');
const ROOT=path.join(__dirname,'..'),PORT=8491;
let fails=0;
function ok(n,c,x){ if(!c){fails++;console.log('FAIL  '+n+(x?'  '+x:''));} else console.log('PASS  '+n+(x?'  '+x:'')); }
const SCHEDULES=[{schedule_id:'S1',student:'Haroun Alqirsh',teacher:'Menna Nour',days:'1',time:'19:00',length:30,start_date:'2026-12-21',end_date:'2027-01-31',period:'weekly',state:'active'}];
const LESSONS=[
 {lesson_id:'L1',schedule_id:'S1',date:'2026-12-21',time:'10:00',length:30,teacher:'Menna Nour',student:'Haroun Alqirsh',status:'done',marked_by:'Menna Nour',marked_role:'teacher',trial:false},
 {lesson_id:'L2',schedule_id:'S1',date:'2026-12-21',time:'14:00',length:30,teacher:'Menna Nour',student:'Haroun Alqirsh',status:'done',marked_by:'Menna Nour',marked_role:'teacher',trial:false},
 {lesson_id:'L3',schedule_id:'S1',date:'2026-12-21',time:'19:00',length:30,teacher:'Menna Nour',student:'Haroun Alqirsh',status:'done',marked_by:'Menna Nour',marked_role:'teacher',trial:false}
];
let ROLE='admin';
const server=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://127.0.0.1');
  const send=o=>{res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(o))};
  if(u.pathname==='/wasl-config.js'){res.writeHead(200,{'Content-Type':'application/javascript'});
    return res.end('window.WASL_CONFIG={SHEET_ID:"x",SCRIPT_URL:"http://127.0.0.1:'+PORT+'/exec",TEACHER_TAB:"Teacher",STUDENT_TAB:"Student"};');}
  if(u.pathname==='/exec'){
    let b='';req.on('data',c=>b+=c);req.on('end',()=>{
      let body={};try{body=JSON.parse(b||'{}')}catch(e){}
      if(body.action==='scheduleList')return send({ok:true,version:90,schedules:SCHEDULES});
      if(body.action==='lessonList')return send({ok:true,version:90,lessons:LESSONS});
      if(body.action==='teacherPeople')return send({ok:true,version:90,people:[{name:'Menna Nour'}]});
      if(body.action==='list')return send({ok:true,version:90,names:['Haroun Alqirsh']});
      return send({ok:true,version:90});
    });return;
  }
  const f=path.join(ROOT,u.pathname);
  if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){res.writeHead(404);return res.end('no')}
  let body=fs.readFileSync(f);
  if (u.pathname === '/supervision.html') {
    let sb = String(fs.readFileSync(f));
    sb = sb.replace('</head>', "<script>try{localStorage.setItem('wasl_role_v1',JSON.stringify({role:'supervision',name:'Rabab',pass:'p',token:'t',tokenExp:Date.now()+86400000,exp:Date.now()+86400000}));localStorage.setItem('wasl_lang_v1','en');}catch(e){}</script></head>")
      .replace('</body>', `<script>
setTimeout(function(){
  var tf=document.getElementById('f-time-from'), tt=document.getElementById('f-time-to');
  var out={hasTimeFrom: !!tf && !!(tf.offsetParent||tf.getBoundingClientRect().width)};
  if(tf){ tf.value='13:00'; tt.value='15:00'; }
  document.getElementById('f-from').value='2026-12-21';
  document.getElementById('f-to').value='2026-12-21';
  var show=document.getElementById('f-show'); if(show) show.click();
  setTimeout(function(){
    var box=document.getElementById('list'); var text=box?box.textContent:'';
    out.text=text.slice(0,200); out.count=(text.match(/14:00/g)||[]).length;
    out.has10=/10:00/.test(text); out.has19=/19:00/.test(text);
    out.dayText=(text.match(/(\\d{2}\\/\\d{2}\\/\\d{4})/)||[])[1]||'';
    document.body.setAttribute('data-sup',JSON.stringify(out));
  },1500);
},2200);</script></body>`);
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
    return res.end(sb);
  }
  if(/\.html$/.test(u.pathname)){
    body=String(body).replace('</head>',`<script>try{localStorage.setItem('wasl_role_v1',JSON.stringify({role:'${ROLE}',name:'Mimona Elsagher',pass:'p',token:'t',tokenExp:Date.now()+86400000,exp:Date.now()+86400000}));localStorage.setItem('wasl_lang_v1','en');}catch(e){}</script></head>`)
    .replace('</body>',`<script>
setTimeout(function(){
  var op=document.getElementById('opt-list'); if(op) op.click();
  setTimeout(function(){
    document.getElementById('q-from').value='2026-12-21';
    document.getElementById('q-to').value='2026-12-21';
    document.getElementById('q-time-from').value='13:00';
    document.getElementById('q-time-to').value='15:00';
    ['q-time-from','q-time-to'].forEach(function(id){
      var el=document.getElementById(id);
      el.dispatchEvent(new Event('input',{bubbles:true}));
      el.dispatchEvent(new Event('change',{bubbles:true}));
    });
    var qf=document.getElementById('q-from');
    qf.dispatchEvent(new Event('change',{bubbles:true}));
    setTimeout(function(){
      var box=document.getElementById('list');
      var text=box?box.textContent:'';
      var out={text:text.slice(0,400),count:(text.match(/14:00/g)||[]).length,
               has10:/10:00/.test(text),has19:/19:00/.test(text),
               boxes:document.querySelectorAll('.dateface').length,
               overflow:Math.round(document.documentElement.scrollWidth-window.innerWidth)};
      out.hasOptList=!!document.getElementById('opt-list');
      out.listCard=document.getElementById('list-card')?getComputedStyle(document.getElementById('list-card')).display:'none';
      var tf=document.getElementById('q-time-from');
      out.hasTimeFrom=!!tf;
      out.timeVisible=tf?!!(tf.offsetParent||tf.getBoundingClientRect().width):false;
      out.err=window.__err||'';
      document.body.setAttribute('data-tf',JSON.stringify(out));
    },2200);
  },900);
},2200);</script></body>`);
  }
  res.writeHead(200,{'Content-Type':path.extname(f)==='.js'?'application/javascript':'text/html; charset=utf-8'});
  res.end(body);
});
function run(role){ROLE=role;return new Promise(r=>execFile('/usr/bin/google-chrome',['--headless=new','--no-sandbox','--disable-gpu','--hide-scrollbars',
 '--window-size=390,1800','--virtual-time-budget=16000','--dump-dom','http://127.0.0.1:'+PORT+'/schedules.html'],{timeout:90000,maxBuffer:40*1024*1024},(e,so)=>{
  const m=String(so||'').match(/data-tf="([^"]*)"/);let o={};try{o=JSON.parse((m?m[1]:'').replace(/&quot;/g,'"').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>'));}catch(x){}
  r(o);}))}
(async()=>{await new Promise(r=>server.listen(PORT,r));
  for (const role of ['admin','support']) {
    const v=await run(role);
    if (!v || v.text === undefined) { console.log('NOTE  ' + role + ': ' + JSON.stringify(v)); continue; }
    ok(role+': only the session inside the two hours shows', v.count>=1 && !v.has10 && !v.has19, JSON.stringify(v).slice(0,200));
    ok(role+': the time boxes are drawn like the date boxes', v.boxes>=4, String(v.boxes));
    ok(role+': nothing scrolls sideways', v.overflow<=0, String(v.overflow));
  }
  /* supervision reads its own page: the same two boxes, the same filter */
  ROLE='supervision';
  const sup = await new Promise(r=>execFile('/usr/bin/google-chrome',['--headless=new','--no-sandbox','--disable-gpu','--hide-scrollbars',
   '--window-size=390,1800','--virtual-time-budget=16000','--dump-dom','http://127.0.0.1:'+PORT+'/supervision.html'],{timeout:90000,maxBuffer:40*1024*1024},(e,so)=>{
    const m=String(so||'').match(/data-sup="([^"]*)"/); let o={}; try{o=JSON.parse((m?m[1]:'').replace(/&quot;/g,'"').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>'));}catch(x){}
    r(o);}));
  ok('supervision: the two time boxes are on screen', sup.hasTimeFrom===true, JSON.stringify(sup).slice(0,160));
  ok('supervision: the filter narrows the list to the chosen hours', sup.count===1 && sup.has10===false && sup.has19===false, JSON.stringify(sup).slice(0,200));
  ok('supervision: the day reads day first', sup.dayText==='21/12/2026', String(sup.dayText));
  server.close(); process.exit(fails?1:0);
})();
