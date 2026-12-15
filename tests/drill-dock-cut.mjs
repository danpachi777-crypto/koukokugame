import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright";

const browser = await chromium.launch({channel:"chrome",args:["--enable-unsafe-swiftshader"]});
try {
  const page = await browser.newPage({viewport:{width:360,height:800},isMobile:true,hasTouch:true});
  const errors=[];page.on("pageerror",e=>errors.push(String(e)));
  await page.routeWebSocket(/\/_next\/webpack-hmr/,()=>{});
  await page.goto((process.env.TEST_ORIGIN??"http://localhost:3197")+"/?stage=D01");
  await page.waitForFunction(()=>window.foundryPerf?.mine?.()?.time===0);
  const b=await page.locator(".scene canvas").boundingBox(),x=b.x+b.width*.5,y=b.y+b.height*.71;
  const cdp=await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y}]});
  await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x,y:y-13}]});
  // Stop with the borer touching copper and the back of the truck still on the scales.
  await page.waitForFunction(()=>window.foundryPerf.mine().z<3.29);
  await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
  console.log("Stopped on scale",await page.evaluate(()=>window.foundryPerf.mine()));
  await page.waitForFunction(()=>window.foundryPerf.mine().sales===10,{},{timeout:8000});
  await page.waitForTimeout(350);
  const measured=await page.evaluate(()=>{
    const {x,z,time,sales,bag}=window.foundryPerf.mine();
    return {stage:"D01",x,z,time,sales,bag,events:window.foundryPerf.events.filter(e=>["break","sell"].includes(e.kind))};
  });
  assert.equal(measured.bag,0);assert.equal(measured.events.length,2);
  assert.equal(measured.events[0].t,measured.events[1].t);assert.deepEqual(errors,[]);
  await mkdir("evidence/polish",{recursive:true});
  await writeFile("evidence/polish/D01-dock-cut.json",JSON.stringify({...measured,errors},null,2));
  console.log(measured);
} finally {await browser.close()}
