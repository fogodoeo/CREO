'use strict';
// Export the two approved spreads and their original square pages for mobile sharing.
const fs=require('node:fs/promises'),path=require('node:path'),sharp=require('sharp');
const {campaign}=require('../public/ong/clab-20270107');
const {zip}=require('../public/promo-image-bundle');
const publicFile=src=>path.join(__dirname,'..','public',src);

async function exportKit(source){
  const jpeg=async(dir,file,width)=>{
    const image=sharp(path.join(source,dir,file));
    const meta=await image.metadata();
    if(meta.width!==width||meta.height!==1600)throw Error('크기를 확인해 주세요. '+file);
    return image.jpeg({quality:90,mozjpeg:true,chromaSubsampling:'4:4:4'}).toBuffer();
  };
  const entries=campaign.drafts.map((draft,i)=>({
    name:'0'+(i+1)+'_'+draft.label+'.txt',
    bytes:Buffer.from('\ufeff'+[draft.title,...draft.body,campaign.inviteLabel+'\n'+campaign.invite].join('\n\n').replaceAll('\n','\r\n'))
  }));
  const images=[];
  for(const [i,art] of campaign.posters.entries()){
    const stem=['A_픽셀뽑기','B_별빛슬라이딩'][i];
    const wide=await jpeg('연결본',stem+'_이어보기.png',3200);
    images.push([publicFile(art.poster),wide]);
    entries.push({name:stem+'_가로합본.jpg',bytes:wide});
    for(const part of ['1_방송안내','2_참여업체']){
      const name=stem+'_'+part;
      entries.push({name:name+'.jpg',bytes:await jpeg('게시용',name+'.png',1600)});
    }
  }
  const archive=Buffer.from(await zip(entries).arrayBuffer());
  await fs.mkdir(path.dirname(publicFile(campaign.bundle)),{recursive:true});
  for(const [file,bytes] of images)await fs.writeFile(file,bytes);
  await fs.writeFile(publicFile(campaign.bundle),archive);
  console.log(campaign.bundle,entries.length,archive.length);
}
if(!process.argv[2])throw Error('Usage: node tools/build-clab-promo-20270107.cjs <poster folder>');
exportKit(process.argv[2]).catch(error=>{console.error(error);process.exitCode=1});
