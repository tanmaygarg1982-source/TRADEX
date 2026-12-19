import {readFile,mkdir,writeFile,cp,rm,access} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url))),out=path.join(root,"dist");
if(path.dirname(path.resolve(out))!==path.resolve(root)||path.basename(out)!=="dist")throw Error("Invalid build directory.");
await rm(out,{recursive:true,force:true});
await mkdir(path.join(out,"server"),{recursive:true});
const assets={};
for(const [file,type] of Object.entries({"index.html":"text/html; charset=utf-8","style.css":"text/css; charset=utf-8","script.js":"text/javascript; charset=utf-8","workspace.html":"text/html; charset=utf-8","workspace.css":"text/css; charset=utf-8","app.js":"text/javascript; charset=utf-8","market.js":"text/javascript; charset=utf-8","live-market.js":"text/javascript; charset=utf-8"}))
  assets["/"+file]={type,body:await readFile(path.join(root,file),"utf8")};
for(const file of ["fonts/Manrope-Variable.ttf","fonts/IBMPlexMono-Regular.ttf"])
  assets["/"+file]={type:"font/ttf",base64:(await readFile(path.join(root,file))).toString("base64")};
const market=(await readFile(path.join(root,"market.js"),"utf8")).replace(/^export /gm,"");
const live=(await readFile(path.join(root,"live-market.js"),"utf8")).replace(/^export /gm,"");
const state=(await readFile(path.join(root,"state.js"),"utf8")).replace(/^import .*;\r?\n/m,"").replace(/^export /gm,"");
const worker=await readFile(path.join(root,"worker/index.js"),"utf8");
await writeFile(path.join(out,"server/index.js"),"const ASSETS="+JSON.stringify(assets)+";\n"+market+"\n"+live+"\n"+state+"\n"+worker);
await mkdir(path.join(out,".openai"),{recursive:true});
let manifest=path.join(root,".openai/hosting.json");
try{await access(manifest);}catch{manifest=path.join(root,".openai/hosting.example.json");}
await cp(manifest,path.join(out,".openai/hosting.json"));
await cp(path.join(root,"drizzle"),path.join(out,"drizzle"),{recursive:true});
console.log("Worker and migrations built in dist/");
