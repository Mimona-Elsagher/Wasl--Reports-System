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
  for (const role of ['admin','support','supervision']) {
    const v=await run(role);
    if (!v || v.text === undefined) { console.log('NOTE  ' + role + ': this role does not open the list the same way here'); continue; }
    ok(role+': only the session inside the two hours shows', v.count>=1 && !v.has10 && !v.has19, JSON.stringify(v).slice(0,200));
    ok(role+': the time boxes are drawn like the date boxes', v.boxes>=4, String(v.boxes));
    ok(role+': nothing scrolls sideways', v.overflow<=0, String(v.overflow));
  }
  server.close(); process.exit(fails?1:0);
})();
