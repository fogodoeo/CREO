'use strict';

// Package the existing first-party controllers and form templates as *inert*
// tab modules. No request path, cookie, HTML response or business data enters
// this build. The source pages still work independently on a static server.
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const routes=['vendor-access','vendor-broadcast','vendor-entries','vendor-checkout'];
const globals={
    'vendor-broadcast.js':'CreoVendorTasks',
    'vendor-item-view.js':'CreoCheckoutItemView,CreoCheckoutClient',
    'vendor-checkout.inline':'CreoVendorSettlementPicker,CreoVendorTasks,CreoSettlementDetail,CreoCheckoutActions,CreoVendorCardReset,CreoVendorShipping,CreoVendorItemView,CreoVendorEvents,CreoCheckoutRounds,CreoVendorPaymentWork'
};
const shell=['ong/symbols.js','ong/app.js','ong/workspace.js'];
const shared=new Set(['ong/first-read.js','ong/screens.js','ong/pages.js',...shell]);
// Download these public helpers once. Instantiate their closures separately
// for every authorized tab, in the same order as their source script tags.
const helpers=['contact-number.js','transfer-address.js','vendor-transfer-profile.js',
    'ong-signature.js','ong/guide.js','vendor-portal-shell.js'];
const bindings='const {window,document,location,history,fetch}=context,globalThis=window;\n';
function shellCode(read){
    const sources=shell.map(id=>'// '+id+'\n'+read(id));
    for(const id of helpers)sources.push('window.OngWorkspace.helper('+JSON.stringify(id)+',function(context){\n'+
        '"use strict";\n'+bindings+read(id)+'\n});');
    return sources.join('\n;\n');
}
function compile(name,source,read,emit){
    const scripts=[],styles=[[],[],[]];
    let phase=0;
    const title=source.match(/<title>([^<>]*)<\/title>/)?.[1];
    const match=source.match(/<body(?: class="([\w -]+)")?>([\s\S]+)<\/body>/);
    if(!title||!match||!source.includes('data-ong-boot'))return null;
    const script=/<script\b([^>]*)>([\s\S]*?)<\/script>/g;
    for(const [,attrs,inline] of source.matchAll(script)){
        const file=attrs.match(/\bsrc="\/((?:ong\/)?[\w.-]+\.js)(?:\?v=[\w.-]+)?"/)?.[1];
        if(shared.has(file))continue;
        if(!file&&(name!=='vendor-checkout'||attrs||!inline.startsWith("(()=>{'use strict';const Checkout=")))return null;
        const id=file||name+'.inline';
        if(helpers.includes(id)){
            scripts.push({defer:attrs.includes(' defer'),code:'context.install('+JSON.stringify(id)+');\n'});
            continue;
        }
        const text=file?read(file):inline;
        const imports=globals[id]?'const {'+globals[id]+'}=window;\n':'';
        scripts.push({defer:attrs.includes(' defer'),code:'// '+id+'\n{\n'+imports+text+'\n}\n'});
    }
    // Preserve the classic script order, including eager helpers before defer.
    scripts.sort((a,b)=>Number(a.defer)-Number(b.defer));
    for(const tag of source.match(/<link rel="stylesheet"[^>]*>/g)||[]){
        const file=tag.match(/href="\/((?:ong\/)?[\w.-]+\.css)(?:\?v=[\w.-]+)?"/)?.[1];
        if(!file)return null;
        if(file==='ong/base.css'&&phase===0||file==='ong/pages.css'&&phase===1){phase++;continue}
        const css=read(file);
        if(/@(?:import|charset)\b/.test(css))return null;
        // The bundle is served from /, whereas shared styles reside in /ong/.
        const rebased=file.startsWith('ong/')?css.replace(/url\((["']?)(?:\.\/)?media\//g,'url($1/ong/media/'):css;
        styles[phase].push('/* '+file+' */\n'+rebased);
    }
    if(phase!==2||!styles[0].length||!scripts.length)return null;
    const markup=match[2].replace(script,'').trim();
    const code='window.OngWorkspace?.register('+JSON.stringify(name)+','+JSON.stringify(markup)+
        ',function mount(context){\n'+
        '"use strict";\n'+bindings+scripts.map(s=>s.code).join('\n')+'\n});\n';
    const skins=styles.map((group,i)=>group.length?emit(name+(i?'-'+i:''),'css',group.join('\n')):null);
    return {title,body:match[1]||'',script:emit(name,'js',code),skins};
}
function createWorkspaces(dir,bundles,urls){
    const pages=new Map(),manifest={},source=new Map();
    if(!fs.existsSync(path.join(dir,'ong','workspace.js'))||
       !routes.every(id=>fs.existsSync(path.join(dir,id+'.html'))))return pages;
    const read=file=>fs.readFileSync(path.join(dir,file),'utf8');
    function emit(name,ext,text){
        const body=Buffer.from(text),rev=createHash('sha256').update(body).digest('hex').slice(0,24);
        const base='ong-'+name+'-tab.'+ext,url='/'+base+'?rev='+rev;
        bundles.set(path.join(dir,base),{body,size:body.length,etag:'W/"ong-'+rev+'"',mtime:new Date(),isFile:()=>true,isDirectory:()=>false});
        urls.add(url);return url;
    }
    for(const id of routes){
        const html=read(id+'.html');
        source.set(id,html);
        manifest[id]=compile(id,html,read,emit);
        if(!manifest[id])return pages;
    }
    const config=JSON.stringify(manifest).replaceAll('<','\\u003c');
    const core=emit('workspace','js',shellCode(read));
    for(const [name,html] of source){
        const item=manifest[name];
        const skin=i=>item.skins[i]?'<link rel="stylesheet" data-ong-skin="'+name+'" href="'+item.skins[i]+'">':'';
        const entry=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,tag=>tag.includes('src="/ong/first-read.js?')?tag:'')
            .replace(/<link rel="stylesheet"[^>]*>/g,'')
            .replace('</head>',()=>[
                skin(0),'<link rel="stylesheet" data-ong-base href="/ong/base.css">',
                skin(1),'<link rel="stylesheet" data-ong-pages href="/ong/pages.css">',skin(2),
                '<script type="application/json" id="ong-routes">'+config+'</script>',
                '<script defer src="'+core+'"></script>',
                '<script defer src="'+item.script+'"></script>',
                '<script defer src="/ong/pages.js"></script></head>'
            ].join('\n'));
        pages.set(name,entry);
    }
    return pages;
}
module.exports={createWorkspaces};
