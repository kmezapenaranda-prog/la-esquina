import {test} from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../public/product-photos-ui.js',import.meta.url),'utf8');
test('photo processing falls back to Image and JPEG when bitmap/WebP are unavailable',async()=>{
 let revoked=0,drawn=0;const context={URL:{createObjectURL:()=> 'blob:test',revokeObjectURL:()=>revoked++},Image:class {naturalWidth=1200;naturalHeight=800;set src(v){queueMicrotask(()=>this.onload())}},document:{addEventListener(){},createElement(){return {getContext:()=>({fillRect(){},drawImage(){drawn++},getImageData(){return {data:new Uint8ClampedArray(1200*800*4).fill(255)}}}),toBlob(fn,mime){fn(mime==='image/webp'?{type:'image/png',size:250000}:{type:'image/jpeg',size:180000})}}}}};vm.createContext(context);vm.runInContext(source,context);const blob=await context.compressProductPhoto({name:'foto.JPG',type:'',size:800000});assert.equal(blob.type,'image/jpeg');assert.equal(revoked,1);assert.ok(drawn>=2);
 await assert.rejects(context.compressProductPhoto(null),/Primero/);await assert.rejects(context.compressProductPhoto({name:'foto.jpg',type:'image/jpeg',size:22000000}),/20 MB/);
});
test('automatic enhancement lifts dark exposure, preserves transparent pixels and white packaging',()=>{
 const context={document:{addEventListener(){}}};vm.createContext(context);vm.runInContext(source,context);
 const pixels=new Uint8ClampedArray([65,65,65,255,255,255,255,255,20,30,40,0]);context.enhanceProductPixels(pixels);
 assert.ok(pixels[0]>65&&pixels[0]<100);assert.deepEqual([...pixels.slice(4,8)],[255,255,255,255]);assert.deepEqual([...pixels.slice(8)],[20,30,40,0]);
});
test('photo output follows landscape and portrait proportions without cropping content',async()=>{
 for(const [width,height,outWidth,outHeight] of [[1200,800,800,533],[800,1200,533,800]]){
 let closed=0,crops=0,edits=0;const context={createImageBitmap:async()=>({width,height,close(){closed++}}),document:{addEventListener(){},createElement(){return {getContext:()=>({fillRect(){},drawImage(...args){if(args.length===9){crops++;assert.deepEqual(args.slice(1),[0,0,width,height,0,0,outWidth,outHeight])}},getImageData(){return {data:new Uint8ClampedArray(width*height*4)}},putImageData(){edits++}}),toBlob(resolve,mime){resolve({type:mime,size:100000})}}}}};vm.createContext(context);vm.runInContext(source,context);await context.compressProductPhoto({name:'foto.jpg',type:'image/jpeg',size:1000000},{enhance:true});assert.equal(crops,1);assert.equal(edits,1);assert.equal(closed,1);
 }
});
test('white margins are trimmed and a completely white image keeps its full dimensions',()=>{
 const context={document:{addEventListener(){}}};vm.createContext(context);vm.runInContext(source,context);const data=new Uint8ClampedArray(10*10*4).fill(255);for(let y=2;y<8;y++)for(let x=3;x<7;x++){const i=(y*10+x)*4;data[i]=data[i+1]=data[i+2]=80}
 const bounds=context.productPhotoBounds({getImageData:()=>({data})},10,10);assert.deepEqual(JSON.parse(JSON.stringify(bounds)),{x:3,y:2,width:4,height:6});data.fill(255);assert.equal(context.productPhotoBounds({getImageData:()=>({data})},10,10).width,10);
});
test('existing product photo can be enhanced and previewed before an explicit save',async()=>{
 const elements={photo:{},camera:{},enhance:{checked:true}},submit={disabled:true},error={},status={},preview={replaceChildren(image){this.image=image}},improve={},nodes={'#improve-current-photo':improve,'#remove-product-photo':null,'#take-product-photo':{},'#choose-product-photo':{},'#selected-product-photo':status};
 const form={elements,querySelector(s){return s==='[type=submit]'?submit:s==='.form-error'?error:preview},querySelectorAll(){return [submit,elements.enhance]}};nodes['#product-photo-form']=form;
 let fetched=0,posts=0,closed=0,html='',enhanced=0;const context={state:{products:[{id:4,name:'Producto de prueba',photo_version:'v1'}]},isAdmin:()=>true,esc:s=>s,icon:()=>'',showDialog(title,body){html=body},$:s=>nodes[s],dialog:{addEventListener(){},close(){closed++}},document:{addEventListener(){}},URL:{createObjectURL:()=> 'blob:preview',revokeObjectURL(){}},Image:class{},fetch:async url=>{assert.match(url,/product-photos\/4/);fetched++;return {ok:true,blob:async()=>({type:'image/jpeg',size:10000})}},api:async()=>{posts++},refresh:async()=>{},toast(){},FileReader:class {readAsDataURL(){this.result='data:image/webp;base64,YWJj';this.onload()}}};vm.createContext(context);vm.runInContext(source,context);context.compressProductPhoto=async(file,options)=>{enhanced++;assert.equal(options.enhance,true);return {type:'image/webp',size:50000}};
 await context.photoForm(4);assert.match(html,/Mejorar automáticamente/);assert.equal(submit.disabled,true);await improve.onclick();assert.equal(fetched,1);assert.equal(enhanced,1);assert.equal(submit.disabled,false);assert.equal(posts,0);assert.ok(preview.image);await form.onsubmit({preventDefault(){}});assert.equal(posts,1);assert.equal(closed,1);
});
