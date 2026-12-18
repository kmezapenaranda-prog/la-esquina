import {test} from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../public/registration-ui.js',import.meta.url),'utf8');
test('existing accounts and name-review matches leave the signup form with no personal-data fields',()=>{
 const app={innerHTML:''},retry={};const context={app,$:selector=>{assert.equal(selector,'#check-another-document');return retry}};vm.createContext(context);vm.runInContext(source,context);
 for(const identity of [{registered:true,needs_review:false},{registered:false,needs_review:true}]){context.renderExistingRegistration(identity);assert.ok(!app.innerHTML.includes('<input'));assert.ok(!app.innerHTML.includes('<form'));assert.match(app.innerHTML,/Iniciar sesión/);assert.equal(typeof retry.onclick,'function')}
});
