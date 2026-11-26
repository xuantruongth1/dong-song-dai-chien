import * as THREE from 'three';

// These are objects in the landscape: posts touch the bank, timber frames
// cast shadows and the painted face stays attached when the camera moves.
export function createRiverSigns({ scene, renderer, riverX, riverWidth=()=>bankHalf, bankHalf = 10.5 }) {
  const group = new THREE.Group();
  group.name = 'Bảng quà và nội quy cắm ven bờ';
  scene.add(group);
  const boards = [];
  const images = new Map();
  const owned = new Set();
  let state = { giftBoard: [], settings: {} };
  let signature = '';
  let disposed = false;
  let page = 0;
  const atlas = document.createElement('canvas'); atlas.width = 1280; atlas.height = 900;
  const guide = document.createElement('canvas'); guide.width = 1152; guide.height = 900;
  const giftTexture = new THREE.CanvasTexture(atlas);
  const guideTexture = new THREE.CanvasTexture(guide);
  const anisotropy = Math.min(8, renderer?.capabilities?.getMaxAnisotropy?.() || 1);
  for (const texture of [giftTexture, guideTexture]) {
    texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = anisotropy; owned.add(texture);
  }
  const grain = document.createElement('canvas'); grain.width = 512; grain.height = 256;
  const woodCtx = grain.getContext('2d');
  const gradient = woodCtx.createLinearGradient(0, 0, 512, 256);
  gradient.addColorStop(0,'#39352b');gradient.addColorStop(.35,'#756349');gradient.addColorStop(.7,'#574b37');gradient.addColorStop(1,'#322d24');
  woodCtx.fillStyle = gradient; woodCtx.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 120; i++) {
    woodCtx.strokeStyle = i % 3 ? '#3a1e122d' : '#efc08636'; woodCtx.lineWidth = i % 7 === 0 ? 3 : 1;
    const y = i * 2.17;
    woodCtx.beginPath(); woodCtx.moveTo(0, y);
    for (let x = 0; x <= 512; x += 16) woodCtx.lineTo(x, y + Math.sin(x * .027 + i) * (i % 9 === 0 ? 9 : 2));
    woodCtx.stroke();
  }
  const woodTexture = new THREE.CanvasTexture(grain); woodTexture.colorSpace = THREE.SRGBColorSpace; woodTexture.anisotropy = anisotropy; owned.add(woodTexture);
  const wood = new THREE.MeshStandardMaterial({ map: woodTexture, roughness: .72, color: '#d7cdb1', envMapIntensity: .2 });
  const brass = new THREE.MeshStandardMaterial({ color: '#bea36a', metalness: .7, roughness: .32, envMapIntensity: .45 });
  const dark = new THREE.MeshStandardMaterial({ color: '#35251b', roughness: .8 });
  const materials = [wood, brass, dark];
  const faceMaterial = texture => {
    const material = new THREE.MeshBasicMaterial({ map: texture, color: '#ffffff', toneMapped:false });
    materials.push(material); return material;
  };
  const giftFace = faceMaterial(giftTexture), guideFace = faceMaterial(guideTexture);
  const geometries = [];
  const box = (parent, w, h, d, material, x, y, z) => {
    const geometry = new THREE.BoxGeometry(w, h, d); geometries.push(geometry);
    const mesh = new THREE.Mesh(geometry, material); mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh;
  };
  // A physical foreground sign has its own render pass, like a game's
  // foreground props. Camera cuts and bank foliage cannot obscure its face.
  const foreground=new THREE.Scene();
  const signCamera=new THREE.OrthographicCamera(-5,5,80/9,-80/9,.1,30);
  signCamera.position.set(0,0,12);
  foreground.add(new THREE.HemisphereLight('#fff8df','#765633',2.4));
  const signLight=new THREE.DirectionalLight('#fff5d5',2);signLight.position.set(-4,8,9);foreground.add(signLight);
  const foregroundRoot=new THREE.Group();foreground.add(foregroundRoot);
  const frontGuide=document.createElement('canvas');frontGuide.width=1080;frontGuide.height=480;
  const frontGifts=document.createElement('canvas');frontGifts.width=640;frontGifts.height=480;
  const frontTextures=[frontGuide,frontGifts].map(canvas=>{
    const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=anisotropy;owned.add(texture);return texture;
  });
  function foregroundBoard(x,width,texture,tilt){
    const root=new THREE.Group();root.position.set(x,-6.4,0);root.rotation.z=tilt;foregroundRoot.add(root);
    const height=2.40;
    const face=new THREE.MeshBasicMaterial({map:texture,toneMapped:false});materials.push(face);
    box(root,width+.16,height+.17,.19,wood,0,0,0);
    // Slim brass edging and corner caps read as crafted shore furniture.
    for(const side of [-1,1]){
      box(root,width-.12,.025,.035,brass,0,side*(height/2-.045),.143);
      box(root,.025,height-.12,.035,brass,side*(width/2-.045),0,.143);
    }
    box(root,width,height,.025,face,0,0,.105);
    for(const side of [-1,1]){
      box(root,.105,3.65,.18,wood,side*width*.34,-.57,-.13);
      box(root,width+.25,.09,.24,wood,0,side*(height/2+.07),.025);
      box(root,.075,height+.26,.23,wood,side*(width/2+.055),0,.025);
      for(const y of [-height/2+.10,height/2-.10]){
        const bolt=new THREE.Mesh(new THREE.SphereGeometry(.026,8,6),brass);geometries.push(bolt.geometry);bolt.position.set(side*(width/2-.07),y,.15);root.add(bolt);
      }
    }
    return root;
  }
  const guideBoard=foregroundBoard(-1.80,5.55,frontTextures[0],.008);
  const giftBoard=foregroundBoard(2.98,3.25,frontTextures[1],-.012);
  const foregroundGround=new THREE.Mesh(new THREE.SphereGeometry(1,24,10),new THREE.MeshStandardMaterial({color:'#68745a',roughness:1}));
  geometries.push(foregroundGround.geometry);materials.push(foregroundGround.material);
  foregroundGround.position.set(0,-8.85,-.4);foregroundGround.scale.set(5.5,.37,.7);foreground.add(foregroundGround);
  function ruleLine(ctx,x1,x2,y){ctx.strokeStyle='#c4a96c70';ctx.lineWidth=1.6;ctx.beginPath();ctx.moveTo(x1,y);ctx.lineTo(x2,y);ctx.stroke();}
  function fishSeal(ctx,x,y,size){
    ctx.save();ctx.translate(x,y);ctx.scale(size/64,size/64);ctx.strokeStyle='#cbb17b';ctx.lineWidth=1.5;
    ctx.beginPath();ctx.arc(0,0,30,0,Math.PI*2);ctx.stroke();ctx.fillStyle='#e7d19a';
    ctx.beginPath();ctx.moveTo(-16,0);ctx.bezierCurveTo(-7,-17,14,-14,19,0);ctx.bezierCurveTo(12,15,-7,17,-16,0);ctx.lineTo(-25,9);ctx.lineTo(-23,0);ctx.lineTo(-25,-9);ctx.closePath();ctx.fill();
    ctx.fillStyle='#1a3329';ctx.beginPath();ctx.arc(12,-3,2,0,Math.PI*2);ctx.fill();ctx.restore();
  }
  function faceHeading(ctx,canvas,kicker,title){
    textureBackground(ctx,canvas);
    const compact=canvas.width<800;
    text(ctx,kicker,compact?108:145,43,22,'#b8b394','left',canvas.width-170,550);
    text(ctx,title,compact?108:145,91,compact?42:49,'#f4e7c3','left',canvas.width-155,750);
    fishSeal(ctx,compact?58:79,71,compact?58:72);
    ruleLine(ctx,42,canvas.width-42,130);
  }
  let foregroundSignature='';
  function paintForeground(){
    const gifts=(state.giftBoard||[]).slice(0,3),settings=state.settings||{};
    guideBoard.visible=settings.showGuide!==false;giftBoard.visible=settings.showGiftBoard!==false;
    foregroundRoot.visible=guideBoard.visible||giftBoard.visible;
    const key=JSON.stringify([gifts,settings.showGuide,settings.showGiftBoard]);if(key===foregroundSignature)return;foregroundSignature=key;
    const ctx=frontGuide.getContext('2d');faceHeading(ctx,frontGuide,'CẦN GỖ MIỄN PHÍ • AI CŨNG ĐƯỢC CÂU','HẸN NHAU BÊN SÔNG');
    const rows=[['CÂU','Vào câu miễn phí'],['KÉO / HỤT','Giúp kéo / phá cá'],['TÌM TÔI','Cam đến khi rảnh'],['THẢ TIM','Gọi cá • nâng cần']];
    for(const [i,[command,copy]] of rows.entries()){
      const y=178+i*70;
      ctx.fillStyle=i===0?'#dbc18b':'#24493d';ctx.strokeStyle=i===0?'#f0dbac':'#a6bba044';ctx.lineWidth=1.4;
      ctx.beginPath();ctx.roundRect(43,y-27,292,54,7);ctx.fill();ctx.stroke();
      text(ctx,command,189,y,43,i===0?'#254136':'#e7dfc5','center',274,750);
      text(ctx,copy,365,y,43,'#e3e8d6','left',665,550);
    }
    ruleLine(ctx,43,1037,424);text(ctx,'NHANH / SĂN TO  •  Chọn nhịp câu của bạn',540,450,27,'#bdc9ac','center',992,550);
    const g=frontGifts.getContext('2d');faceHeading(g,frontGifts,'QUÀ NHỎ • MỒI TỐT','MỒI CÂU MAY MẮN');
    for(const [i,gift] of gifts.entries()){
      const y=192+i*94,icon=imageFor(gift);
      g.fillStyle='#49604766';g.beginPath();g.arc(73,y,36,0,Math.PI*2);g.fill();
      g.strokeStyle='#ccb47766';g.lineWidth=1.5;g.stroke();if(icon)g.drawImage(icon,41,y-32,64,64);
      text(g,gift.name,126,y-10,38,'#f1e8c9','left',340,650);
      text(g,'Nhận mồi • nâng cần',126,y+28,26,'#bccbad','left',390,500);
      g.fillStyle='#ceb37b';g.beginPath();g.roundRect(488,y-26,109,47,7);g.fill();
      text(g,gift.coins==null?'Giá bị che':`${gift.coins} xu`,542,y-3,gift.coins==null?21:31,'#213b2d','center',101,750);
    }
    for(const texture of frontTextures)texture.needsUpdate=true;
  }
  function makeBoard(type, z, side) {
    const width = type === 'gift' ? 4.8 : 4.6;
    const height = type === 'gift' ? 3.38 : 3.6;
    const root = new THREE.Group();
    const x = riverX(z) + side * (riverWidth(z) + 4.2);
    root.position.set(x, -.43, z);
    root.rotation.y = -.12;
    root.rotation.x = -.2;
    group.add(root);
    const bottom = .92;
    for (const sign of [-1, 1]) {
      box(root, .21, bottom + height - .1, .23, wood, sign * width * .34, (bottom + height) * .5 - .1, -.13);
      // Braced feet and a dark iron shoe make each post visibly planted.
      box(root, .33, .24, .36, dark, sign * width * .34, .07, -.13);
      const brace = box(root, .10, 1.2, .14, wood, sign * width * .34, .5, -.5); brace.rotation.x = -.47;
    }
    const center = bottom + height * .5;
    box(root, width, height, .16, wood, 0, center, 0);
    box(root, width - .24, height - .24, .045, type === 'gift' ? giftFace : guideFace, 0, center, .105);
    for (const sign of [-1, 1]) {
      box(root, width + .24, .16, .27, wood, 0, bottom + (sign > 0 ? height + .02 : -.02), .04);
      box(root, .17, height + .08, .25, wood, sign * (width * .5 + .02), center, .04);
      for (const vertical of [bottom + .14, bottom + height - .14]) {
        const geometry = new THREE.SphereGeometry(.048, 8, 6); geometries.push(geometry);
        const bolt = new THREE.Mesh(geometry, brass); bolt.position.set(sign * (width * .5 - .13), vertical, .16); root.add(bolt);
      }
    }
    const cap = box(root, width + .35, .14, .53, wood, 0, bottom + height + .15, -.03); cap.rotation.x = -.06;
    // A clipped top-corner metal bracket, not an illuminated HUD border.
    for (const sign of [-1, 1]) box(root, .46, .055, .055, brass, sign * (width / 2 - .19), bottom + height - .04, .2);
    boards.push({ type, root, x, y: root.position.y + center, z, side, width, height });
  }
  // The entry signs stand outside the seating corridor. The foreground
  // shore sign carries the readable rules throughout every camera shot.
  for (const z of [84]) {
    makeBoard('gift', z, -1);
    makeBoard('guide', z - 8, -1);
  }
  function textureBackground(ctx,canvas){
    const g=ctx.createLinearGradient(0,0,canvas.width,canvas.height);
    g.addColorStop(0,'#213e32');g.addColorStop(.42,'#17392e');g.addColorStop(1,'#112b24');
    ctx.fillStyle=g;ctx.fillRect(0,0,canvas.width,canvas.height);
    // Sparse stained-timber grain. It remains quiet behind the instructions.
    for(let i=0;i<80;i++){
      const y=i*canvas.height/80;
      ctx.strokeStyle=i%4?'#d5c19408':'#050f0b20';ctx.lineWidth=i%5?1:2;
      ctx.beginPath();ctx.moveTo(0,y);
      for(let x=0;x<=canvas.width;x+=30)ctx.lineTo(x,y+Math.sin(x*.012+i*1.6)*(i%8===0?4:1.3));
      ctx.stroke();
    }
    ctx.strokeStyle='#bba36b66';ctx.lineWidth=1.5;ctx.strokeRect(17,17,canvas.width-34,canvas.height-34);
    ctx.strokeStyle='#d1bd8a17';ctx.lineWidth=1;ctx.strokeRect(25,25,canvas.width-50,canvas.height-50);
  }
  function text(ctx, value, x, y, size, color = '#173f30', align = 'left', max = 1000, weight = 600) {
    ctx.font = `${weight} ${size}px "Segoe UI", Arial, sans-serif`; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'middle';
    let string = String(value || '').replace(/[\u0000-\u001f]/g, ' ');
    while (ctx.measureText(string).width > max && string.length > 2) string = string.slice(0, -2) + '…';
    ctx.fillText(string, x, y);
  }
  function imageFor(gift) {
    const src = gift.icon;
    if (!src || !/^\/gifts\/[a-z0-9-]+\.webp$/.test(src)) return null;
    const entry = images.get(src);
    if (entry) return entry.complete && entry.naturalWidth > 0 ? entry : null;
    const image = new Image(); images.set(src, image);
    image.onload = () => { if (!disposed) { signature = ''; foregroundSignature='';paint();paintForeground(); } };
    image.onerror = () => {};
    image.src = src;
    return null;
  }
  function paintGuide() {
    const ctx = guide.getContext('2d'); textureBackground(ctx, guide);
    ruleLine(ctx,55,guide.width-55,174);
    text(ctx, 'CÁCH CHƠI', guide.width / 2, 105, 72, '#f3e2b8', 'center', 1040);
    const lines = [
      ['CÂU', 'Nhận cần Gỗ miễn phí'],
      ['KÉO', 'Giúp cần thủ kéo cá lên'],
      ['HỤT', 'Tạo sóng phá lượt kéo'],
      ['TÌM TÔI', 'Máy quay đến chỗ bạn'],
      ['NHANH / SĂN TO', 'Chọn nhịp câu của bạn'],
    ];
    for (const [i, [key, meaning]] of lines.entries()) {
      const y = 240 + i * 104;
      if (i % 2 === 0) { ctx.fillStyle = '#bba16a12'; ctx.fillRect(46, y - 51, guide.width - 92, 102); }
      text(ctx, key, 75, y, key.length>8?33:53, '#e6ca8a', 'left', 330);
      text(ctx, meaning, 390, y, 43, '#e2e8d2', 'left', 690);
    }
    ctx.fillStyle = '#315b3c'; ctx.fillRect(45, 750, guide.width - 90, 105);
    text(ctx, 'TÁP TIM • GỌI CÁ VÀ NÂNG CẦN', guide.width / 2, 801, 39, '#fff0be', 'center', 1010);
    guideTexture.needsUpdate = true;
  }
  function paint() {
    if (!state || disposed) return;
    const gifts = Array.isArray(state.giftBoard) ? state.giftBoard : [];
    const pages = Math.max(1, Math.ceil(gifts.length / 3));
    const list = gifts.slice(page % pages * 3, page % pages * 3 + 3);
    const key = JSON.stringify(list);
    if (signature === key) return;
    signature = key;
    const ctx = atlas.getContext('2d'); textureBackground(ctx, atlas);
    ruleLine(ctx,55,atlas.width-55,178);
    text(ctx, 'TẶNG QUÀ • NHẬN MỒI', atlas.width / 2, 106, 64, '#f3e2b8', 'center', 1170);
    text(ctx, 'MỒI CÀNG XỊN • CƠ HỘI CÁ TO CÀNG CAO', atlas.width / 2, 221, 36, '#c2c8a7', 'center', 1160);
    if (!list.length) text(ctx, 'Gõ CÂU để vào bến miễn phí', atlas.width / 2, 460, 51, '#224f3b', 'center', 1120);
    for (const [i, gift] of list.entries()) {
      const y = 340 + i * 169;
      ctx.fillStyle = i % 2 ? '#90b69906' : '#90b69910'; ctx.fillRect(55, y - 77, 1170, 149);
      ctx.strokeStyle = '#9b78324f'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(195, y + 76); ctx.lineTo(1180, y + 76); ctx.stroke();
      const image = imageFor(gift);
      if (image) ctx.drawImage(image, 72, y - 60, 120, 120);
      text(ctx, gift.name, 224, y - 29, 49, '#f0e6c7', 'left', 700);
      const price = gift.coins == null ? 'Giá bị che' : `${Number(gift.coins).toLocaleString('vi-VN')} XU`;
      text(ctx, price, 1179, y - 29, 43, '#e7c98c', 'right', 280);
      text(ctx, gift.effect || 'Nhận mồi và tích điểm nâng cần', 224, y + 31, 34, '#c4d0b5', 'left', 960);
    }
    text(ctx, 'GÕ CÂU • THAM GIA MIỄN PHÍ', atlas.width / 2, 781, 37, '#ead9af', 'center', 1120);
    ctx.fillStyle = '#795533'; ctx.fillRect(45, 811, atlas.width - 90, 47);
    text(ctx, '1 XU = 1 ĐIỂM NÂNG CẦN  •  MỖI LƯỢT DÙNG 1 MỒI', atlas.width / 2, 835, 29, '#fff1ca', 'center', 1150);
    giftTexture.needsUpdate = true;
  }
  paintGuide();
  paint();
  return {
    group,
    update(next) {
      state = next;
      for (const board of boards) board.root.visible = board.type === 'gift' ? state.settings?.showGiftBoard !== false : state.settings?.showGuide !== false;
      paint();
      paintForeground();
    },
    tick(camera, focus, elapsed) {
      if (!state || disposed) return;
      const nextPage = Math.floor((Number(state.now) || Date.now()) / 10000);
      if (nextPage !== page) { page = nextPage; signature = ''; paint(); }
    },
    getAnchors() { return boards.map(({ type, x, y, z, side, root }) => ({ type, x, y, z, side, yaw: root.rotation.y, group: root })); },
    renderForeground(renderer){
      if(!foregroundRoot.visible)return;
      const autoClear=renderer.autoClear;renderer.autoClear=false;renderer.clearDepth();renderer.render(foreground,signCamera);renderer.autoClear=autoClear;
    },
    dispose() {
      disposed = true; group.removeFromParent();
      for (const texture of owned) texture.dispose();
      for (const material of materials) material.dispose();
      for (const geometry of geometries) geometry.dispose();
      images.clear();
    },
  };
}
