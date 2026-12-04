// Run with node docs/ui-inventory/build.cjs from the repository root.
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const web = path.resolve('apps/web');
const viteDir = path.dirname(require.resolve('vite/package.json', {paths:[web]}));
const esbuild = require(require.resolve('esbuild', {paths:[viteDir]}));
const css = execFileSync('node_modules/.bin/tailwindcss', ['--no-autoprefixer','-i','src/styles/globals.css','--minify'], {cwd:web,encoding:'utf8',maxBuffer:8*1024*1024});
const bundle = esbuild.buildSync({
  entryPoints:[path.join(__dirname,'gallery.jsx')], bundle:true,minify:true,jsx:'automatic',
  write:false,nodePaths:[path.join(web,'node_modules')],define:{'process.env.NODE_ENV':'"production"'}
});
const shellCss = fs.readFileSync(path.join(__dirname,'gallery.css'),'utf8');
const script = bundle.outputFiles[0].text.replace(/<\/script/gi,'<\\/script');
fs.writeFileSync(path.join(__dirname,'../erp-ui-inventory.html'),
  '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ERP UI 인벤토리</title><style>'+css+'\n'+shellCss+'</style></head><body><div id="root"></div><script>'+script+'</script></body></html>');
