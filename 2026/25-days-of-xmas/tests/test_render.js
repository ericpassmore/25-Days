const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root=path.resolve(__dirname,'..');
class El { constructor(){this.innerHTML='';this.textContent='';this.hidden=false;this.dataset={};this.classList={toggle(){}};} insertAdjacentHTML(){} addEventListener(){} closest(){return new El();} }
async function render(day,now,signedIn){
 const nodes = new Map();
 const node = key=>{if(!nodes.has(key))nodes.set(key,new El());return nodes.get(key);};
 const doc={body:new El(),title:'',querySelector:node,querySelectorAll(){return [];},addEventListener(){}};
 doc.body.dataset=day?{day:String(day)}:{page:'home'};
 const fakeDate=class extends Date{static now(){return now;}};
 const context={document:doc,Date:fakeDate,console,Intl,setTimeout:()=>0,clearTimeout(){},location:{origin:'http://localhost'},URL,Image:class{},crypto:require('node:crypto').webcrypto,fetch:async url=>({ok:true,json:async()=>url.endsWith('/session')?{signedIn}:{values:{name:'Mila',race:'Lizard',class:'Wizard',originParagraph:'My origin',classParagraph:'My abilities',stat_Strength:'12'},photos:['final22']}})};
 context.window=context;context.addEventListener=()=>{};
 vm.createContext(context);
 vm.runInContext(fs.readFileSync(path.join(root,'content.js'),'utf8'),context);
 vm.runInContext(fs.readFileSync(path.join(root,'app.js'),'utf8'),context);
 await new Promise(resolve=>setImmediate(resolve));
 return {nodes,doc};
}
(async()=>{
 const locked=await render(2,Date.UTC(2026,11,2,7,59,59),false);
 assert.equal(locked.nodes.get('#day-title').textContent,'A little mystery awaits');
 assert.equal(locked.nodes.get('#art').innerHTML,'');
 const open=await render(2,Date.UTC(2026,11,2,8),true);
 assert.equal(open.nodes.get('#day-title').textContent,'Choose your race');
 assert.match(open.nodes.get('#day-intro').innerHTML,/<strong>inspiration, not rules<\/strong>/);
 assert.match(open.nodes.get('#art').innerHTML,/Lizard/);
 assert.match(open.nodes.get('#art').innerHTML,/assets\/lizard.jpg/);
 const final=await render(25,Date.UTC(2026,11,25,8),true);
 assert.match(final.nodes.get('#activity').innerHTML,/Mila/);
 assert.match(final.nodes.get('#activity').innerHTML,/My origin/);
 assert.match(final.nodes.get('#activity').innerHTML,/api\/photo\/final22/);
 const home=await render(0,Date.UTC(2026,11,1,8),false);
 assert.match(home.nodes.get('#calendar').innerHTML,/Meet the fantasy races/);
 assert.match(home.nodes.get('#calendar').innerHTML,/A little mystery/);
 console.log('Calendar, locked/open race page, saved selections, and final sheet rendering passed.');
})().catch(err=>{console.error(err);process.exitCode=1;});
