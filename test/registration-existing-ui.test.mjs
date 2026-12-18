import {test} from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../public/registration-ui.js',import.meta.url),'utf8');
test('existing accounts and name-review matches leave the signup form with no personal-data fields',()=>{
 const app={innerHTML:''},retry={};const context={app,$:selector=>{assert.equal(selector,'#check-another-document');return retry}};vm.createContext(context);vm.runInContext(source,context);
 for(const identity of [{registered:true,needs_review:false},{registered:false,needs_review:true}]){context.renderExistingRegistration(identity);assert.ok(!app.innerHTML.includes('<input'));assert.ok(!app.innerHTML.includes('<form'));assert.match(app.innerHTML,/Iniciar sesión/);assert.equal(typeof retry.onclick,'function')}
});
test('company question appears only for people missing from HR and resets after changing document',async()=>{
 for(const roster_found of [true,false]){
 const app={innerHTML:''},submit={},error={},nameFields={},details={},result={},companyField={};const elements=Object.fromEntries(['invitation','document','name','email','company','password','confirmPassword'].map(name=>[name,{value:name==='document'?'123456':'',focus(){}}]));
 const form={elements,querySelector:s=>s==='[type=submit]'?submit:error};const nodes={'#signup-form':form,'#registration-name':nameFields,'#registration-details':details,'#document-check-result':result,'#registration-company':companyField};const calls=[];
 const context={app,$:s=>nodes[s],location:{hash:'#registro?invitacion=abc'},URLSearchParams,esc:s=>s,api:async(route,method,body)=>{calls.push(body);return {registered:false,needs_review:false,roster_found}}};vm.createContext(context);vm.runInContext(source,context);context.renderRegistration();
 assert.match(app.innerHTML,/¿En qué empresa trabajas\?/);assert.match(app.innerHTML,/value="DKD"/);assert.match(app.innerHTML,/value="COOTRASMAR"/);
 await form.onsubmit({preventDefault(){}});elements.name.value='Persona de prueba';await form.onsubmit({preventDefault(){}});
 assert.equal(companyField.hidden,roster_found);assert.equal(elements.company.disabled,roster_found);assert.equal(details.hidden,false);assert.equal(calls[1].name,'Persona de prueba');
 elements.company.value='DKD';elements.document.oninput();assert.equal(companyField.hidden,true);assert.equal(elements.company.disabled,true);assert.equal(elements.company.value,'');assert.equal(details.hidden,true);
 }
});
