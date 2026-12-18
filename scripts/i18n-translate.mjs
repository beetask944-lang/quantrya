// One-time/offline generator: translates src/i18n/strings.json into local dictionaries. Runtime never calls an API.
import fs from "fs";
const names={fr:"French",es:"Spanish",nl:"Dutch",ar:"Modern Standard Arabic",th:"Thai",vi:"Vietnamese",fil:"Filipino (Tagalog, natural Philippine usage)",zh:"Simplified Chinese"};
const all=JSON.parse(fs.readFileSync("src/i18n/strings.json","utf8"));
const lang=process.argv[2]; const file=`src/i18n/locales/${lang}.json`;
const dict=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,"utf8")):{};
const todo=all.filter(s=>!(s in dict));
async function run(chunk){for(let a=0;a<4;a++){try{
 const r=await fetch("https://ai.gateway.lovable.dev/v1/chat/completions",{method:"POST",headers:{Authorization:`Bearer ${process.env.LOVABLE_API_KEY}`,"Content-Type":"application/json"},body:JSON.stringify({model:"google/gemini-3.8-flash",response_format:{type:"json_object"},messages:[{role:"system",content:`You are a professional localizer for "Quantyra", an online trading and investment platform UI. Translate each English UI string into natural, accurate ${names[lang]}. Return a JSON object mapping each exact English key to its translation. Rules: keep brand names (Quantyra, TradingView, WhatsApp, USDT, KYC), tickers, currency codes, symbols like $ % / — unchanged; many strings are fragments joined with numbers, so keep leading/trailing punctuation equivalent; keep company names as-is. Concise UI text.`},{role:"user",content:JSON.stringify(chunk)}]})});
 const j=await r.json(); const o=JSON.parse(j.choices[0].message.content); for(const k of chunk) if(typeof o[k]==="string") dict[k]=o[k]; return;}catch(e){console.error(lang,e.message)}}}
for(let i=0;i<todo.length;i+=360){await Promise.all([0,120,240].map(o=>todo.slice(i+o,i+o+120)).filter(c=>c.length).map(run)); fs.writeFileSync(file,JSON.stringify(dict,null,1));}
console.log(lang,Object.keys(dict).length,"/",all.length);
