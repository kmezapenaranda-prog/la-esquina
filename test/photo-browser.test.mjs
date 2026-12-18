import {test} from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../public/product-photos-ui.js',import.meta.url),'utf8');
test('photo processing falls back to Image and JPEG when bitmap/WebP are unavailable',async()=>{
 let revoked=0,drawn=0;const context={URL:{createObjectURL:()=> 'blob:test',revokeObjectURL:()=>revoked++},Image:class {naturalWidth=1200;naturalHeight=800;set src(v){queueMicrotask(()=>this.onload())}},document:{addEventListener(){},createElement(){return {getContext:()=>({fillRect(){},drawImage(){drawn++}}),toBlob(fn,mime){fn(mime==='image/webp'?{type:'image/png',size:250000}:{type:'image/jpeg',size:180000})}}}}};vm.createContext(context);vm.runInContext(source,context);const blob=await context.compressProductPhoto({name:'foto.JPG',type:'',size:800000});assert.equal(blob.type,'image/jpeg');assert.equal(revoked,1);assert.ok(drawn>0);
 await assert.rejects(context.compressProductPhoto(null),/Primero/);await assert.rejects(context.compressProductPhoto({name:'foto.jpg',type:'image/jpeg',size:11000000}),/10 MB/);
});
