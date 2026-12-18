import ts from "typescript"; import fs from "fs"; import path from "path";
const out=new Set();
const walkDir=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>{const p=path.join(d,e.name);return e.isDirectory()?(["ui","integrations","i18n","test"].includes(e.name)?[]:walkDir(p)):/\.(tsx|ts)$/.test(e.name)&&!/\.(server|test|gen)\./.test(e.name)&&!e.name.endsWith(".functions.ts")?[p]:[]});
const norm=s=>s.replace(/\s+/g," ").trim();
const ok=s=>s.length>1&&s.length<400&&/[A-Za-z]{2}/.test(s)&&!/^[a-z0-9_.\-\/:#]+$/.test(s)&&!/^[A-Z0-9_]+$/.test(s)&&!/[{}<>=;]|=>|\bvar\(|^https?:|^\/|\.(png|svg|jpg|webp)$/.test(s)&&!/^(bg|text|flex|grid|rounded|border|px|py|p|m|mt|mb|w|h|inline|absolute|relative|sm|md|lg|hover|font|items|justify|gap|space|min|max|shadow|ring|overflow|truncate|hidden|block)[-:\s]/.test(s)&&!/^[a-z]+(-[a-z0-9]+)+( [a-z]+(-[a-z0-9\/\[\].]+)*)*$/.test(s);
for(const f of walkDir("src")){const src=ts.createSourceFile(f,fs.readFileSync(f,"utf8"),99,true,f.endsWith("x")?4:3);
 const v=n=>{ if(ts.isJsxText(n)){const t=norm(n.text);if(ok(t))out.add(t)}
  else if(ts.isStringLiteral(n)||ts.isNoSubstitutionTemplateLiteral(n)){const p=n.parent;
   if(p&&(ts.isImportDeclaration(p)||ts.isExportDeclaration(p)||ts.isExternalModuleReference(p)))return;
   if(p&&ts.isJsxAttribute(p)&&!["placeholder","title","aria-label","alt","label","description"].includes(p.name.getText()))return;
   if(p&&ts.isCallExpression(p)&&/^(rg|console|classList|cn|querySelector|getItem|setItem|removeItem|from|eq|rpc|select)/.test(p.expression.getText().split(".").pop()))return;
   const t=norm(n.text); if(ok(t)&&(/ /.test(t)||/^[A-Z][a-z]+$/.test(t)))out.add(t);}
  else if(ts.isTemplateExpression(n)){ [n.head,...n.templateSpans.map(s=>s.literal)].forEach(x=>{const t=norm(x.text);if(ok(t)&&/ /.test(t))out.add(t)})}
  ts.forEachChild(n,v)}; v(src);}
const arr=[...out].sort(); fs.writeFileSync("src/i18n/strings.json",JSON.stringify(arr,null,1)); console.log(arr.length);
