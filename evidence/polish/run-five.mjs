import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {writeFile,readFile} from 'node:fs/promises';
import {pinStages,towerStages,screwStages} from '../../game/puzzle-data.ts';
import {mineLayouts} from '../../game/drill-rules.ts';
import {solvePins,solveTower} from '../../tests/pin-tower-campaign.mjs';
import {gateProfiles} from '../../tests/gate-campaign.mjs';
const screws={S01:[[1,3],[2,1],[0,2]],S02:[[1,5],[3,4],[0,3],[2,0]],S03:[[1,6],[2,4],[4,1],[0,2],[3,0]],...JSON.parse(await readFile('tests/screw-solutions.json','utf8'))};
const plans={D01:[0,1,2,'power',4,'sell'],D02:[0,1,2,'power',6,'sell'],D03:[3,4,5,'power',9,8,'sell'],D04:[0,1,8,'speed',0,1,'sell'],D05:[5,'power',[6,1],6,'sell']};
async function run(k){
 const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
 const rows=[],errors=[];
 try{
 const p=await browser.newPage({viewport:{width:360,height:800},isMobile:true,hasTouch:true});p.setDefaultTimeout(20000);p.on('pageerror',err=>errors.push(String(err)));
 await p.goto(process.env.TEST_ORIGIN || 'http://127.0.0.1:3199');await p.locator('a[href="?game='+k+'"]').tap();await p.locator('a[href="?stage='+k+'01"]').tap();
 const cdp=await p.context().newCDPSession(p);
 for(let n=1;n<=5;n++){
 const id=k+'0'+n;await p.waitForFunction(id=>document.querySelector('[data-stage="'+id+'"] canvas')&&!document.querySelector('.veil'),id);
 const b=await p.locator('.scene canvas').boundingBox(),sc=Math.min(b.width/360,b.height/444);
 const tap=pos=>p.touchscreen.tap(b.x+(b.width-sc*360)/2+pos.x*sc,b.y+(b.height-sc*444)/2+pos.y*sc);
 const touch=(type,dx=0,dy=0)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:b.x+b.width*.48+dx,y:b.y+b.height*.71+dy}]});
 let notes=[];
 if(k==='D'){
  const read=()=>p.evaluate(()=>window.foundryPerf.mine());await touch('touchStart');
  for(const cmd of plans[id]){
   const sale=typeof cmd==='string',m0=await read(),target=sale?[0,4.15]:mineLayouts[id].deposits[Array.isArray(cmd)?cmd[0]:cmd];
   for(let j=0;j<150;j++){
    const m=await read();if(m.time>=44.7||(sale?m.sales>m0.sales:m.rocks[Array.isArray(cmd)?cmd[1]:cmd]))break;
    const dx=target[0]-m.x,dz=target[1]-m.z,len=Math.max(.001,Math.hypot(dx,dz));
    await touch('touchMove',55*dx/len,55*dz/len);await p.waitForTimeout(75);
   }
   if(sale){const m=await read();notes.push([m.time,m.sales]);if(cmd!=='sell'&&m.time<44){
    await touch('touchEnd');const btn=p.getByRole('button',{name:cmd==='power'?/刃を強化/:/速度強化/});if(await btn.isEnabled())await btn.tap();await touch('touchStart');
   }}
  }
  await touch('touchEnd');
 }else if(k==='G'){
  notes=({G01:[-1,1],G02:[1],G03:[1,1]})[id]??gateProfiles.find(r=>r.id===id).bestSides;
  await touch('touchStart');for(const [j,side] of notes.entries()){
   await touch('touchMove',b.width*(side===1?.31:-.2));await p.waitForFunction(n=>window.foundryPerf.events.filter(e=>e.kind==='gain').length>=n,j+1);
  }await touch('touchEnd');
 }else if(k==='P'){notes=solvePins(pinStages[id]);for(const key of notes){await tap(pinStages[id].pins.find(a=>a.key===key).p);await p.waitForTimeout(220)}}
 else if(k==='T'){notes=solveTower(towerStages[id]).wins[0];for(const j of notes){const clicks=()=>p.evaluate(()=>window.foundryPerf.events.filter(e=>e.kind==='click').length);const prev=await clicks();for(let attempt=0;attempt<20&&await clicks()===prev;attempt++){await tap(towerStages[id][j]);await p.waitForTimeout(150)}assert.ok(await clicks()>prev,id+' room '+j);await p.waitForTimeout(1300)}}
 else{notes=screws[id];for(const [from,to] of notes){await tap(screwStages[id].holes[from]);await tap(screwStages[id].holes[to]);await p.waitForTimeout(1150)}}
 await p.locator('.dialog h2').waitFor({timeout:65000});const result=await p.locator('.dialog').innerText();
 assert.match(result,/クリア！/);await p.screenshot({path:'evidence/polish/first-five/'+id+'.png'});
 const score=await p.evaluate(id=>localStorage.getItem('foundry:'+id),id);assert.notEqual(score,null);
 rows.push({id,score:Number(score),notes,result});console.log(id,score);
 await writeFile('evidence/polish/first-five/'+k+'.json',JSON.stringify({rows,errors},null,2));
 if(n<5)await p.getByRole('button',{name:'次の面へ'}).tap();
 }assert.deepEqual(errors,[]);
 }finally{await browser.close()}
}
const results=await Promise.allSettled([...process.argv[2]].map(run));for(const r of results)if(r.status==='rejected'){console.error(r.reason);process.exitCode=1}
