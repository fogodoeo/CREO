'use strict';

// Build only from the shipped, public HTML files. No request, cookie, API
// response, user-uploaded image or arbitrary filesystem path enters the index.
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const routes = [
    'vendor-access', 'vendor-broadcast', 'vendor-entries', 'vendor-checkout',
    'buyer-shipping', 'buyer-delivery', 'buyer-library', 'transfer-document',
    'vendor-bookings', 'vendor-status', 'vendor-privacy', 'promo-center', 'rtb-promo', 'welcome'
];
const hash = bytes => createHash('sha256').update(bytes).digest('hex').slice(0, 24);
const asset = /(<(?:script|link)\b[^>]*?\s(?:src|href)=["'])(\/(?:ong\/)?[\w.-]+\.(?:js|css))(\?v=[\w.-]+)?(?=["'])/gi;

// The old checkout pages used dozens of blocking script and stylesheet
// requests. Merge only contiguous runs of plain first-party dependencies.
// Shared /ong/ assets, inline code, integrity attributes, async scripts and
// links that are referenced by the signature editor keep their own URLs.
const dependency = /<script(?: defer)? src="\/[\w.-]+\.js(?:\?v=[\w.-]+)?"(?: defer)?><\/script>|<link rel="stylesheet" href="\/(?!ong-signature\.)[\w.-]+\.css(?:\?v=[\w.-]+)?"\s*\/?>/g;
const run = new RegExp('(?:(?:'+dependency.source+')\\s*){2,}','g');
function packDependencies(source,route,dir,bundles,urls) {
    if(!source.includes('data-ong-boot'))return source;
    let serial=0;
    return source.replace(run,block=>{
        const css=[],js=[];
        for(const tag of block.match(dependency)){
            const name=tag.match(/(?:href|src)="\/([\w.-]+\.(?:js|css))/)[1];
            const file=path.join(dir,name);
            if(!fs.existsSync(file))return block;
            const text=fs.readFileSync(file,'utf8');
            if(/document\.(?:currentScript|write|styleSheets)\b|@(?:import|charset)\b|sourceMappingURL/.test(text))return block;
            (name.endsWith('.js')?js:css).push({name,text,tag,defer:tag.includes(' defer')});
        }
        if(js.some(s=>s.defer!==js[0].defer))return block;
        const emit=(files,kind)=>{
            if(files.length<2)return files[0]?.tag||'';
            const body=Buffer.from(files.map(f=>'/* '+f.name+' */\n'+f.text).join(kind==='js'?'\n;\n':'\n'));
            const rev=hash(body),name='/ong-'+route+'-'+(++serial)+'.'+kind,url=name+'?rev='+rev;
            urls.add(url);
            bundles.set(path.join(dir,name.slice(1)),{body,etag:'W/"ong-'+rev+'"',size:body.length,mtime:new Date(),isFile:()=>true,isDirectory:()=>false});
            return kind==='css'?'<link rel="stylesheet" href="'+url+'">':
                '<script'+(files[0].defer?' defer':'')+' src="'+url+'"></script>';
        };
        // Keep CSS order and classic-script order; styles are available first.
        return emit(css,'css')+emit(js,'js')+'\n';
    });
}

function createOngStatic(dir) {
    const pages = new Map(), files = new Map(), urls = new Set(), bundles=new Map();
    for (const route of routes) {
        const file = path.join(dir, route + '.html');
        if (!fs.existsSync(file)) continue;
        const source = fs.readFileSync(file, 'utf8');
        if (!source.includes('data-ong-route=')) continue;
        const html = packDependencies(source,route,dir,bundles,urls).replace(asset, (match, prefix, name, version = '') => {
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
