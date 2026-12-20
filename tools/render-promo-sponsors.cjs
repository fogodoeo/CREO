'use strict';
// Supplied sponsor artwork and the published @crefamily1 avatar. Use official logo files as-is.
const sharp = require('sharp');
const path = require('node:path');
const assets = path.resolve(__dirname, '../public/promo-assets');
const brands = [
    ['sponsor-silktree.jpg', '실크트리', 274, 303, 182],
    ['sponsor-dodosi-original.png', '도도시', 750, 351, 166],
    ['sponsor-crefamily1.jpg', '크레패밀리', 1226, 226, 226]
];
async function main() {
    const layers = [];
    const label = async (text, x, y, size, color) => {
        const {data, info} = await sharp({text: {
            text: `<span foreground="${color}" weight="750">${text}</span>`,
            font: 'Pretendard Variable ' + size, fontfile: path.join(assets, 'PretendardVariable.ttf'),
            rgba: true, dpi: 72
        }}).png().toBuffer({resolveWithObject: true});
        layers.push({input: data, left: Math.round(x - info.width / 2), top: Math.round(y - info.height / 2)});
    };
    await label('전국크레자랑 공식 후원 및 파트너', 750, 69, 42, '#202720');
    for (const [filename, name, x, w, h] of brands) {
        const logo = sharp(path.join(assets, filename));
        if (!filename.includes('crefamily')) logo.trim({threshold: 12});
        const {data, info} = await logo.resize(w, h, {fit:'inside',kernel:'lanczos3'})
            .png().toBuffer({resolveWithObject: true});
        layers.push({input:data, left:Math.round(x-info.width/2), top:Math.round(253-info.height/2)});
        await label(name, x, 410, 43, '#19251f');
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1500" height="478">
        <rect width="1500" height="478" fill="white"/>
        <path d="M57 69H388M1112 69H1443" stroke="#ba995e" stroke-width="3"/>
        <path d="M512 173V425M988 173V425" stroke="#e4e3df" stroke-width="3"/>
    </svg>`;
    const out = path.join(assets,'ticket-wolssu-sponsors-v4.png');
    await sharp(Buffer.from(svg)).composite(layers).png({compressionLevel:9}).toFile(out);
    await sharp(out).resize(800).webp({quality:91}).toFile(out.replace('.png','.thumb.webp'));
}
main().catch(error=>{console.error(error);process.exitCode=1;});
