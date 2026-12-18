'use strict';
// Die Vorschau ersetzt nur die Verbindung zum Spiel durch ein lokales Demokonto.
function mountDriver(service, imagePath) {
  const de = document.documentElement.lang === 'de';
  const tr = (d,e) => de ? d : e;
  const get = id => document.getElementById(id);
  const title = get('account-title'), startTitle = title.textContent;
  const form = get('driver-login'), summary = get('driver-summary'), status = get('status');
  const account = get('email'), pw = get('password'), fields = form.querySelector('fieldset');
  const toggle = form.querySelector('.password button');
  const num = n => Number.isFinite(n) && n >= 0 ? Math.round(n).toLocaleString(tr('de-DE','en-GB')) : '–';
  const statIds = ['distance','runs','owned','coins','driver-email','driver-id','saved-at'];
  let task, session, timer, deadline;
  function notify(message, error=false) {
    status.classList.toggle('error',error);
    status.textContent = message;
  }
  function showCar(model) {
    get('car-label').textContent = model ? tr('Dein Fahrzeug','Your car') : tr('Aus der Garage','From the garage');
    const chosen = model || models[0];
    const car = get('driver-car');
    car.alt = get('car-name').textContent = chosen.name;
    car.src = imagePath(chosen.key);
  }
  function reset(message='',error=false) {
    clearTimeout(timer);
    if(task) task.abort();
    task = null;
    if(session) service.end(session);
    session = null;
    deadline = 0;
    for(const id of statIds) get(id).textContent = '';
    title.textContent = startTitle;
    summary.hidden = true;
    form.hidden = false;
    form.reset();
    if(pw)pw.type = 'password';
    if(pw)pw.value = '';
    toggle?.setAttribute('aria-pressed','false');
    fields.disabled = false;
    form.removeAttribute('aria-busy');
    showCar(null);
    notify(message,error);
  }
  function expire() {
    if(session)reset(tr('Sitzung abgelaufen. Melde dich erneut an.','Session expired. Please sign in again.'));
  }
  function render(profile,email) {
    const save = profile.save;
    const name = save?.profile?.name;
    title.textContent = typeof name==='string' && name.trim() ? name.trim().slice(0,48) : tr('Mein Profil','My profile');
    get('driver-email').textContent = email;
    const id = save?.profile?.driverId;
    get('driver-id').textContent = /^[1-9][0-9]{7}$/.test(id) ? tr('Fahrer-ID ','Driver ID ')+id : '';
    summary.querySelector('dl').hidden = !save;
    if(save) {
      get('distance').textContent = Number.isFinite(save.stats?.meters) ? num(save.stats.meters/1000)+' km' : '–';
      get('runs').textContent = num(save.stats?.runs);
      get('owned').textContent = Array.isArray(save.cars?.owned) ? num(save.cars.owned.length) : '–';
      get('coins').textContent = num(save.coins);
    }
    const at = Date.parse(profile.at);
    get('saved-at').textContent = !save ? tr('Noch kein Cloud-Spielstand. Sichere deinen Fortschritt zuerst im Spiel.','No cloud save yet. Save your progress in the game first.')
      : Number.isFinite(at) ? tr('Gespeichert am ','Saved on ')+new Date(at).toLocaleString(tr('de-DE','en-GB'),{dateStyle:'medium',timeStyle:'short'}) : '';
    showCar(models.find(model=>model.key===save?.cars?.selected));
    form.hidden = true;
    summary.hidden = false;
    title.focus();
    notify(service.demo?tr('Demoprofil mit Beispieldaten.','Demo profile with sample data.'):'');
  }
  function failure(error, signedIn){
    if(error.status===429)return tr('Zu viele Versuche. Bitte warte etwas.','Too many attempts. Please wait a moment.');
    if(!signedIn && [400,401,403,422].includes(error.status))return tr('Anmeldung fehlgeschlagen. Prüfe E-Mail, Passwort und die Bestätigung deiner E-Mail-Adresse.','Could not sign in. Check your email, password and email verification.');
    if(signedIn)return tr('Spielstand nicht abrufbar. Die Sitzung wurde geschlossen. Bitte versuche es später erneut.','Cloud save unavailable. Session closed. Please try again later.');
    return tr('Der Kontodienst ist nicht erreichbar. Bitte versuche es später erneut.','Account service unavailable. Please try again later.');
  }
  if(!service.demo && (!window.isSecureContext || location.protocol==='file:' || window.top!==window.self)){
    notify(tr('Öffne diese Seite direkt über HTTPS oder einen lokalen Webserver, um dich anzumelden.','To sign in, open this page directly over HTTPS or on a local server.'),true);
    return;
  }
  fields.disabled = false;
  toggle?.addEventListener('click',()=>{
    pw.type = pw.type==='password'?'text':'password';
    toggle.setAttribute('aria-pressed',String(pw.type==='text'));
  });
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    if(task || session || fields.disabled || !form.reportValidity())return;
    const pending = task = new AbortController();
    fields.disabled = true;
    form.setAttribute('aria-busy','true');
    const email = service.demo ? 'demo@example.org' : account.value.trim();
    const timeout = setTimeout(()=>pending.abort(),20000);
    notify(tr('Anmeldung wird geprüft …','Checking sign-in …'));
    try {
      const login = service.signIn(email,service.demo ? '' : pw.value, pending.signal);
      if(!service.demo)pw.value='';
      if(pw)pw.type = 'password';
      toggle?.setAttribute('aria-pressed','false');
      const auth = await login;
      if(task!==pending){service.end(auth.token);return;}
      session = auth.token;
      const profile = await service.getSave(session,pending.signal);
      if(task!==pending)return;
      if(!profile || !Object.hasOwn(profile,'save') || (profile.save!==null && (typeof profile.save!=='object' || Array.isArray(profile.save))))throw new Error('incomplete');
      const duration = Math.min(900000,auth.ttl);
      if(!(duration>0) || pending.signal.aborted)throw new Error('expired');
      deadline = Date.now()+duration;
      timer = setTimeout(expire,duration);
      render(profile,email);
    } catch (err) {
      if(task===pending)reset(failure(err,!!session),true);
    } finally {
      clearTimeout(timeout);
      if(task===pending){task=null;form.removeAttribute('aria-busy');}
    }
  });
  get('signout').addEventListener('click',()=>{
    reset(tr('Du bist abgemeldet.','You are signed out.'));
    if(service.demo)form.querySelector('button').focus();else account.focus();
  });
  document.addEventListener('visibilitychange',()=>{if(deadline && Date.now()>=deadline)expire();});
  window.addEventListener('pagehide',()=>reset());
  return reset;
}

// Verbindung zum Kontodienst
async function requestAccount(path,payload,signal,token){
  const headers = {apikey:project.key,'Content-Type':'application/json'};
  if(token)headers.Authorization='Bearer '+token;
  const response = await fetch(project.url+path,{
    method:'POST',headers,body:JSON.stringify(payload),signal,
    credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'
  });
  if(!response.ok)throw Object.assign(new Error('http'),{status:response.status});
  return response.json();
}
const accountService = {
  async signIn(email,password,signal){
    const auth = await requestAccount('/auth/v1/token?grant_type=password',{email,password},signal);
    if(typeof auth?.access_token!=='string' || !auth.access_token)throw new Error('auth');
    if(!auth.user?.id || typeof auth.user.email!=='string' || auth.user.email.toLowerCase()!==email.toLowerCase()){
      this.end(auth.access_token);
      throw new Error('identity');
    }
    return {token:auth.access_token,ttl:Number.isFinite(auth.expires_in)?auth.expires_in*1000:900000};
  },
  getSave(token,signal){
    return requestAccount('/rest/v1/rpc/autobahn_account_get',{},signal,token);
  },
  end(token){
    fetch(project.url+'/auth/v1/logout?scope=local',{
      method:'POST',headers:{apikey:project.key,Authorization:'Bearer '+token},keepalive:true,
      credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'
    }).catch(()=>{});
  }
};
mountDriver(accountService,key=>'media/garage/'+key+'.webp');
