// Offline build. Same output shape as `valenced-plugin build`: one IIFE expression, imports read lazily off `valenced`.
const ts=require('typescript'),fs=require('fs'),path=require('path')
const root=path.join(__dirname,'../plugins',process.argv[2])
const map=JSON.parse(fs.readFileSync(path.join(__dirname,'importmap.json')))
const globals={'react':'valenced.react.React','react-native':'valenced.react.ReactNative','react/jsx-runtime':'valenced.react.ReactJSXRuntime'}
let out='';const pending=[]
for(const f of fs.readdirSync(root+'/js')){
  const src=fs.readFileSync(`${root}/js/${f}`,'utf8')
  let {outputText:c,diagnostics}=ts.transpileModule(src,{fileName:f,reportDiagnostics:true,compilerOptions:{target:ts.ScriptTarget.ES5,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true,ignoreDeprecations:'6.0'}})
  for(const d of diagnostics) if(d.category===1&&d.code!==5107) console.log(f,ts.flattenDiagnosticMessageText(d.messageText,'\n'))
  c=c.replace(/^var (\w+) = (?:__importDefault\()?require\("([^".][^"]*)"\)\)?;\n/gm,(_,v,id)=>{
    const e=map[id]??globals[id]; if(!e) throw Error('unknown import '+id)
    const g=typeof e==='string'?e:e.global
    pending.push([v,g,typeof e!=='string']); return ''})
  for(const [v,g,def] of pending.splice(0)) c=c.replace(new RegExp(`\\b${v}\\.${def?'default\\b':''}`,'g'),def?g:g+'.')
  out+=`"./${f.replace(/\.tsx?$/,'')}":function(require,exports){${c}},\n`
}

const code=`(function(){var defs={${out}},cache={};function req(id){if(cache[id])return cache[id];var e=cache[id]={};defs[id](req,e);return e}return req("./index")})()`
const dir=path.join(__dirname,'../dist',process.argv[2]);fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(dir+'/index.js',code);fs.copyFileSync(root+'/manifest.json',dir+'/manifest.json')
