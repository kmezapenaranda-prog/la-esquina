import {test} from 'node:test';
import assert from 'node:assert/strict';
import {nameMatch,findNameMatches,registrationIdentityStatus} from '../name-matching.mjs';
test('partial names, accents, surname order and small typos suggest review',()=>{
 for(const name of ['Lorena Isabel Colmenares Pérez','COLMENARES PÉREZ LORENA','Lorena Colmenarez']) assert.ok(nameMatch('Lorena Colmenares',name));
 assert.equal(nameMatch('Lorena','Lorena Colmenares'),null);
 assert.equal(nameMatch('Lorena Colmenares','Andrea Colmenares'),null);
 const matches=findNameMatches('Lorena Colmenares',[{id:1,name:'Lorena Isabel Colmenares'},{id:2,name:'Lorena Colmenares Pérez'},{id:3,name:'Lorena Colmenares',document:'999999'}],'123456');
 assert.deepEqual(matches.map(m=>m.id).sort(),[1,2]);assert.ok(matches.every(m=>!m.exact));
});
test('public identity review uses roster and supplied names without exposing accounts',async()=>{
 const db={prepare(sql){return {get:async()=>sql.includes('SELECT name')?{name:'Lorena Colmenares'}:undefined,all:async()=>[{id:1,name:'Lorena Isabel Colmenares',email:'private@example.test'}]}}};
 assert.deepEqual(await registrationIdentityStatus(db,'123456','Otra Persona'),{registered:false,needs_review:true});
 assert.ok(!JSON.stringify(await registrationIdentityStatus(db,'123456')).includes('private'));
});
test('an already linked document never asks for a name or loads name candidates',async()=>{
 const db={prepare(){return {get:async()=>({id:7}),all:async()=>{throw Error('must not search names')}}}};
 assert.deepEqual(await registrationIdentityStatus(db,'123456'),{registered:true,needs_review:false});
});
