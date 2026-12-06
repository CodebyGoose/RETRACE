const fs = require('node:fs')
const parser = require('@babel/parser')
const traverse = require('@babel/traverse').default
const globals = new Set(['window','document','console','navigator','localStorage','crypto','URL','Date','Map','Set','JSON','Number','String','Boolean','Math','Intl','Promise','Error','FileReader','setTimeout','clearTimeout','clearInterval','undefined','Array','Object','RegExp','Infinity','encodeURIComponent','Event','Blob','fetch'])
let files = 0, failures = 0
function inspect(dir) {
  for (const entry of fs.readdirSync(dir,{withFileTypes:true})) {
    const file = `${dir}/${entry.name}`
    if (entry.isDirectory()) { inspect(file); continue }
    if (!/\.(js|jsx)$/.test(file)) continue
    files++
    try {
      const ast = parser.parse(fs.readFileSync(file,'utf8'),{sourceType:'module',plugins:['jsx']})
      traverse(ast,{ReferencedIdentifier(p){
        if (!p.scope.getBinding(p.node.name) && !globals.has(p.node.name)) {
          failures++
          process.stderr.write(`${file}:${p.node.loc.start.line}: unresolved ${p.node.name}\n`)
        }
      }})
    } catch(error) { failures++; process.stderr.write(`${file}: ${error.message}\n`) }
  }
}
inspect('src')
if(failures) process.exitCode=1
else process.stdout.write(`Parsed ${files} frontend files; no unresolved lexical references.\n`)
