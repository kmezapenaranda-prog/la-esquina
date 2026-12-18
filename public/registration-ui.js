function isRegistrationRoute() {
  return location.hash.slice(1).split('?')[0]==='registro';
}
function registrationInvitation() {
  return new URLSearchParams(location.hash.split('?').slice(1).join('?')).get('invitacion')||'';
}
function registrationPanel() {
  return `<section class="panel registration-panel" id="registration-panel" hidden><div class="panel-heading"><div><h2>Invita a tu tienda</h2><small>Comparte el QR o el enlace. Cada persona crea su propia cuenta de consumidor.</small></div></div><div class="panel-body" id="registration-content"></div></section>`;
}
async function showRegistrationQR(trigger) {
  const panel=$('#registration-panel');
  if(!panel)return;
  panel.hidden=false;
  trigger.disabled=true;
  $('#registration-content').innerHTML='<p class="muted" role="status">Preparando el QR de tu tienda…</p>';
  panel.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth',block:'start'});
  try {
    const data=await api('registration');
    if(!$('#registration-content'))return;
    $('#registration-content').innerHTML=`<div class="registration-share"><img class="registration-qr" src="${esc(data.qr)}" width="240" height="240" alt="QR para crear una cuenta de consumidor en La Esquina"><div><h3>Escanea, regístrate y listo</h3><p class="muted">Nombre, correo y una contraseña personal. La cuenta queda lista al instante y aparece en tu lista de consumidores.</p><label class="field">Enlace de registro<input id="registration-link" type="text" value="${esc(data.url)}" readonly></label><div class="actions">${button('Copiar enlace','copy-registration','receipt','secondary')}<a class="btn" href="${esc(data.qr)}" download="la-esquina-qr-registro.png">${icon('down')} Descargar QR</a></div><p class="report-note">Puedes imprimir el QR o enviarlo por WhatsApp. El mismo QR sirve para todas las personas y solo crea cuentas de consumidor.</p></div></div>`;
  } catch(error) {
    if($('#registration-content'))$('#registration-content').innerHTML=`<p class="form-error" role="alert">${esc(error.message)} Vuelve a pulsar QR de registro.</p>`;
  } finally {trigger.disabled=false;}
}
async function copyRegistrationLink(button) {
  const field=$('#registration-link');
  if(!field)return;
  try {await navigator.clipboard.writeText(field.value);toast('Enlace copiado. Ya puedes compartirlo.');}
  catch {field.focus();field.select();toast('El enlace quedó seleccionado. Cópialo para compartirlo.');}
}
function renderExistingRegistration(identity){
 const registered=identity.registered===true;
 app.innerHTML=`<main class="login signup" id="main"><section class="login-form-area"><div class="login-box"><h2>${registered?'Ya tienes una cuenta':'Cuenta existente por revisar'}</h2><p role="status">${registered?'No necesitas registrarte otra vez. Ingresa con tu correo y contraseña habituales.':'Encontramos una posible cuenta existente. No necesitas volver a llenar el formulario: pide al administrador que revise el vínculo de tu cédula en Talento Humano.'}</p><button class="btn" data-action="login-page">Iniciar sesión</button><p class="signup-login-note"><button class="text-btn" id="check-another-document">Revisar otra cédula</button></p></div></section></main>`;
 $('#check-another-document').onclick=renderRegistration;
}
function renderRegistration(){
 const invitation=registrationInvitation();let phase=0;
 app.innerHTML=`<main class="login signup" id="main"><section class="login-form-area"><div class="login-box"><h2>Crea tu cuenta</h2><p>Primero revisamos si ya tienes una cuenta para evitar duplicados.</p><form id="signup-form">${invitation?`<input type="hidden" name="invitation" value="${esc(invitation)}">`:`<label class="field">Invitación de la tienda<input name="invitation" required maxlength="64" autocomplete="off"><small>Abre el enlace o escanea el QR de la tienda.</small></label>`}<label class="field">Cédula<input name="document" inputmode="numeric" pattern="[0-9]{5,15}" minlength="5" maxlength="15" autocomplete="off" required placeholder="Sin puntos ni espacios"></label><div id="document-check-result" role="status"></div><fieldset id="registration-name" hidden disabled style="border:0;padding:0"><label class="field">Nombre completo<input name="name" required minlength="2" maxlength="100" autocomplete="name" placeholder="Tus nombres y apellidos"></label></fieldset><fieldset id="registration-details" hidden disabled style="border:0;padding:0;display:grid;gap:18px"><label class="field" id="registration-company" hidden>¿En qué empresa trabajas?<select name="company" required disabled><option value="">Selecciona tu empresa</option><option value="DKD">DKD</option><option value="COOTRASMAR">COOTRASMAR</option></select><small>No apareces en la lista de Talento Humano. Tu empresa se guardará para organizar los cobros mensuales.</small></label><label class="field">Correo electrónico<input name="email" type="email" required maxlength="100" autocomplete="email" placeholder="tu@correo.com"></label><label class="field">Contraseña<input name="password" type="password" required minlength="10" maxlength="200" autocomplete="new-password"><small>Usa al menos 10 caracteres.</small></label><label class="field">Confirmar contraseña<input name="confirmPassword" type="password" required minlength="10" maxlength="200" autocomplete="new-password"></label></fieldset><p class="form-error" role="alert"></p><button class="btn" type="submit">Verificar cédula</button></form><p class="signup-login-note">¿Ya tienes cuenta? <button class="text-btn" data-action="login-page">Inicia sesión</button></p></div></section></main>`;
 const f=$('#signup-form'),submit=f.querySelector('[type=submit]'),error=f.querySelector('.form-error'),nameFields=$('#registration-name'),details=$('#registration-details'),result=$('#document-check-result');
 const companyField=$('#registration-company');const hideDetails=()=>{details.hidden=true;details.disabled=true;companyField.hidden=true;f.elements.company.disabled=true;f.elements.company.value=''};
 f.elements.document.oninput=()=>{phase=0;nameFields.hidden=true;nameFields.disabled=true;hideDetails();submit.textContent='Verificar cédula';result.textContent='';error.textContent=''};
 f.elements.name.oninput=()=>{phase=1;hideDetails();submit.textContent='Buscar coincidencias';result.textContent='';error.textContent=''};
 f.onsubmit=async e=>{e.preventDefault();submit.disabled=true;error.textContent='';try{
  if(phase<2){const identity=await api('register-check','POST',{invitation:f.elements.invitation.value,document:f.elements.document.value,...(phase===1?{name:f.elements.name.value}:{})});
   if(identity.registered||identity.needs_review){renderExistingRegistration(identity);return}
   result.textContent='';if(phase===0){phase=1;nameFields.hidden=false;nameFields.disabled=false;submit.textContent='Buscar coincidencias';f.elements.name.focus()}else{phase=2;details.hidden=false;details.disabled=false;companyField.hidden=identity.roster_found===true;f.elements.company.disabled=identity.roster_found===true;submit.textContent='Crear mi cuenta';(identity.roster_found?f.elements.email:f.elements.company).focus()}return;
  }
  if(f.elements.password.value!==f.elements.confirmPassword.value)throw Error('Las contraseñas no coinciden.');
  await api('register','POST',Object.fromEntries(new FormData(f)));state=await api('state');cart=[];view='catalog';location.hash='catalog';render();window.scrollTo(0,0);toast('Tu cuenta está lista. ¡Bienvenido a La Esquina!');
 }catch(problem){error.textContent=problem.message}finally{submit.disabled=false}};
}
