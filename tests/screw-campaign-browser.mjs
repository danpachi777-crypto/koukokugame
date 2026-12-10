import assert from "node:assert/strict";
import { mkdir,readFile,writeFile } from "node:fs/promises";
import {chromium} from "playwright";
import {screwStages} from "../game/puzzle-data.ts";

const routes = JSON.parse(await readFile(new URL("./screw-solutions.json",import.meta.url),"utf8"));
const ids = process.argv.slice(2).length ? process.argv.slice(2) : ["S04","S09","S29","S30"];
const origin = process.env.TEST_ORIGIN ?? "http://localhost:3097";
const browser = await chromium.launch({channel:"chrome",args:["--enable-unsafe-swiftshader"]});
const output="evidence/campaign";
await mkdir(output,{recursive:true});
const resultFile=output+"/screw-browser.json";
const results=JSON.parse(await readFile(resultFile,"utf8").catch(()=>"[]"));
try {
  const page = await browser.newPage({viewport:{width:360,height:740},hasTouch:true,isMobile:true,deviceScaleFactor:1});
  page.setDefaultTimeout(90000);
  for(const id of ids){
    await page.goto(origin+"/?stage="+id,{waitUntil:"domcontentloaded"});
    const canvas=page.locator(".scene canvas");
    await canvas.waitFor();
    await page.locator(".veil").waitFor({state:"hidden"});
    const box=await canvas.boundingBox();
    const scale=Math.min(box.width/360,box.height/444);
    const tap=async i=>{
      const point=screwStages[id].holes[i];
      await page.touchscreen.tap(box.x+(box.width-360*scale)/2+point.x*scale,box.y+(box.height-444*scale)/2+point.y*scale);
    };
    const route=routes[id];
    if(id==="S30"){
      await page.locator(".scene").screenshot({path:output+"/S30-start.png"});
      // This visible screw can be removed, but its rail remains held by the
      // other end. Putting the screw back refastens the starting board.
      const [from,to]=route[0];
      await tap(from);await tap(to);await page.waitForTimeout(1100);
      await tap(to);await tap(from);await page.waitForTimeout(1100);
      assert.equal(await page.locator(".stat").innerText(),"2 手");
      await page.getByRole("button",{name:"一手戻す"}).click();
      await page.getByRole("button",{name:"一手戻す"}).click();
      assert.equal(await page.locator(".stat").innerText(),"0 手");
    }
    for(const [i,[from,to]] of route.entries()){
      if(id==="S29" && i===4){
        // The vacant hole at 3 lines up with the hanging rail. Taking that
        // tempting shortcut bolsters the rail again. Undo to recover par.
        await tap(from);await tap(3);await page.waitForTimeout(1100);
        assert.equal(await page.locator(".stat").innerText(),"5 手");
        await page.locator(".scene").screenshot({path:output+"/S29-refasten.png"});
        await page.getByRole("button",{name:"一手戻す"}).click();
        assert.equal(await page.locator(".stat").innerText(),"4 手");
      }
      await tap(from);await tap(to);
      await page.waitForFunction(n=>document.querySelector(".stat")?.textContent===n+" 手",i+1);
      if(i<route.length-1)await page.waitForTimeout(1100);
    }
    await page.getByText("クリア！",{exact:true}).waitFor();
    assert.equal(await page.locator(".dialog strong").innerText(),route.length+" 手");
    if(id==="S30")await page.screenshot({path:output+"/S30-clear.png"});
    const next=page.getByRole("button",{name:"次の面へ"});
    if(id!=="S30"){await next.click();await page.waitForURL("**/?stage=S"+String(Number(id.slice(1))+1).padStart(2,"0"))}
    else assert.equal(await next.count(),0);
    const previous=results.findIndex(r=>r.id===id);
    if(previous>=0)results.splice(previous,1);
    results.push({id,moves:route.length,viewport:"360x740",next:id!=="S30",refastenChecked:id==="S29"});
    console.log(id,route.length);
    await writeFile(resultFile,JSON.stringify(results.sort((a,b)=>a.id.localeCompare(b.id)),null,2)+"\n");
  }
}finally{await browser.close()}
