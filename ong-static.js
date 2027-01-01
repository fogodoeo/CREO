'use strict';

// Build only from the shipped, public HTML files. No request, cookie, API
// response, user-uploaded image or arbitrary filesystem path enters the index.
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const routes = [
    'vendor-access', 'vendor-broadcast', 'vendor-entries', 'vendor-checkout',
    'buyer-shipping', 'buyer-delivery', 'buyer-library', 'transfer-document',
    'vendor-bookings', 'vendor-status', 'vendor-privacy', 'promo-center', 'rtb-promo', 'clab-promo-20270107', 'welcome'
];
const hash = bytes => createHash('sha256').update(bytes).digest('hex').slice(0, 24);
const asset = /(<(?:script|link)\b[^>]*?\s(?:src|href)=["'])(\/(?:ong\/)?[\w.-]+\.(?:js|css))(\?v=[\w.-]+)?(?=["'])/gi;

// The old checkout pages used dozens of blocking script and stylesheet
// requests. Merge only contiguous runs of plain first-party dependencies.
// Keep the shared shell, inline code, integrity attributes, async scripts
// and links referenced by the signature editor outside the bundles.
const dependency = /<script(?: defer)? src="\/(?:[\w.-]+|ong\/(?:instagram|profile|access))\.js(?:\?v=[\w.-]+)?"(?: defer)?><\/script>|<link rel="stylesheet" href="\/(?!ong-signature\.)[\w.-]+\.css(?:\?v=[\w.-]+)?"\s*\/?>/g;
const buyerClient=/<script src="\/ong\/(?:symbols|app|guide|talk|trade|buyer)\.js(?:\?v=[\w.-]+)?"><\/script>/;
const buyerDependency=new RegExp(dependency.source+'|'+buyerClient.source,'g');
const runs=tags=>new RegExp('(?:(?:'+tags.source+')\\s*){2,}','g');
const run=runs(dependency),buyerRun=runs(buyerDependency);
function packDependencies(source,route,dir,bundles,urls) {
    if(!source.includes('data-ong-boot'))return source;
    const buyer=route==='buyer-shipping';
    let serial=0;
    return source.replace(buyer?buyerRun:run,block=>{
        const css=[],js=[];
        for(const tag of block.match(buyer?buyerDependency:dependency)){
            const name=tag.match(/(?:href|src)="\/((?:ong\/)?[\w.-]+\.(?:js|css))/)[1];
            const file=path.join(dir,name);
            if(!fs.existsSync(file))return block;
            const text=fs.readFileSync(file,'utf8');
            if(/document\.(?:currentScript|write|styleSheets)\b|@(?:import|charset)\b|sourceMappingURL/.test(text))return block;
            (name.endsWith('.js')?js:css).push({name,text,tag,defer:tag.includes(' defer')});
        }
        const mixed=js.some(s=>s.defer!==js[0].defer);
        // Keep the deferred library link out of the eager checkout client.
        // Do not reorder arbitrary page dependencies.
        if(mixed&&!buyer&&!['vendor-access','vendor-entries'].includes(route))return block;
        const emit=(files,kind)=>{
            if(files.length<2)return files[0]?.tag||'';
            const body=Buffer.from(files.map(f=>'/* '+f.name+' */\n'+f.text).join(kind==='js'?'\n;\n':'\n'));
            const rev=hash(body),name='/ong-'+route+'-'+(++serial)+'.'+kind,url=name+'?rev='+rev;
            urls.add(url);
            bundles.set(path.join(dir,name.slice(1)),{body,etag:'W/"ong-'+rev+'"',size:body.length,mtime:new Date(),isFile:()=>true,isDirectory:()=>false});
            return kind==='css'?'<link rel="stylesheet" href="'+url+'">':
                '<script'+(files[0].defer?' defer':'')+' src="'+url+'"></script>';
        };
        // Native classic scripts run before deferred scripts. Keep the original
        // order within both groups, including all DOM-ready registrations.
        if(mixed)return emit(css,'css')+emit(js.filter(s=>!s.defer),'js')+emit(js.filter(s=>s.defer),'js')+'\n';
        return emit(css,'css')+emit(js,'js')+'\n';
    });
}

function createOngStatic(dir) {
    const pages = new Map(), files = new Map(), urls = new Set(), bundles=new Map();
    const workspaces=require('./ong-workspace-assets').createWorkspaces(dir,bundles,urls);
    const bootFile=path.join(dir,'ong','first-read.js');
    const boot=fs.existsSync(bootFile)?fs.readFileSync(bootFile,'utf8'):'';
    for (const route of routes) {
        const file = path.join(dir, route + '.html');
        if (!fs.existsSync(file)) continue;
        const source = workspaces.get(route)||fs.readFileSync(file, 'utf8');
        if (!source.includes('data-ong-route=')) continue;
        // Run the small shipped read ahead of blocking styles and scripts.
        // Only static repository bytes are inlined. No request or query data.
        let entry=source;
        const firstRead=/<script async src="\/ong\/first-read\.js\?v=[\w.-]+"><\/script>/;
        if(boot&&!/<\/script/i.test(boot)&&firstRead.test(source)){
            // Leave the encoding declaration inside the first 1024 bytes.
            entry=source.replace('<meta charset="utf-8">','').replace('<head>','<head><meta charset="utf-8">')
                .replace(firstRead,()=>'<script data-ong-first-read>'+boot+'</script>');
        }
        const html = packDependencies(entry,route,dir,bundles,urls).replace(asset, (match, prefix, name, version = '') => {
            if (!files.has(name)) {
                const file = path.join(dir, name.slice(1));
                if (!fs.existsSync(file)) return match;
                files.set(name, hash(fs.readFileSync(file)));
            }
            const tag = 'rev=' + files.get(name);
            urls.add(name + version + (version ? '&' : '?') + tag);
            return prefix + name + version + (version ? '&amp;' : '?') + tag;
        });
        const body = Buffer.from(html);
        pages.set(file, {body, etag:'W/"ong-' + hash(body) + '"'});
    }
    return {
        page: file => pages.get(file)||bundles.get(file),
        bundle: file => bundles.get(file),
        assetCache: url => urls.has(url.pathname + url.search) ? 'private, max-age=604800, immutable' : null
    };
}

module.exports = {createOngStatic, routes};
