'use strict';
(() => {
  const de = document.documentElement.lang === 'de';
  const tr = (d,e) => de ? d : e;
  const get = id => document.getElementById(id);
  const login = get('signin'), confirm = get('confirm'), word = get('word'), agree = get('agree');
  const pw = get('password'), toggle = login.querySelector('.password button'), submit = confirm.querySelector('[type=submit]');
  const keyword = tr('LÖSCHEN','DELETE');
  let session, timer, busy = false, generation = 0, request;
  function message(text, error=false) {
    get('status').classList.toggle('error',error);
    get('status').textContent = text;
  }
  async function send(path, data, token){
    const c = new AbortController();
    request = c;
    let end = setTimeout(()=>c.abort(),18000);
    try {
      const result = await fetch(project.url+path, {
        method:'POST', cache:'no-store', credentials:'omit', referrerPolicy:'no-referrer', redirect:'error',
        signal:c.signal, headers: {apikey:project.key, 'Content-Type':'application/json', ...(token?{Authorization:'Bearer '+token}:{})},
        body: JSON.stringify(data)
      });
      if(!result.ok)throw Object.assign(new Error('http'),{status:result.status});
      return await result.json();
    } finally {clearTimeout(end);if(request===c)request=null;}
  }
  function logout(token){
    if(!token)return;
    fetch(project.url+'/auth/v1/logout?scope=local',{method:'POST', credentials:'omit',cache:'no-store',redirect:'error',keepalive:true,
      headers:{apikey:project.key,Authorization:'Bearer '+token}}).catch(()=>{});
  }
  function reset(notice='',error=false,endSession=true) {
    ++generation; clearTimeout(timer);
    if(request)request.abort();
    if(endSession && session)logout(session.token);
    session=null; busy=false;
    pw.type='password';toggle.setAttribute('aria-pressed','false');
    confirm.reset();login.reset();pw.value='';get('email').value=''; get('who').textContent=get('scope').textContent='';
    submit.disabled=true;confirm.hidden=true;login.hidden=false;
    confirm.querySelector('fieldset').disabled=login.querySelector('fieldset').disabled=false;
    get('step').textContent='01 / 02';
    message(notice,error);
  }
  function reason(e,atLogin) {
    if(e.status===429)return tr('Zu viele Versuche. Bitte später erneut versuchen.','Too many attempts. Please try again later.');
    if(e.status===404)return tr('Der Kontodienst ist noch nicht eingerichtet.','Account service is not configured yet.');
    if(atLogin && [400,401,403,422].includes(e.status))return tr('Anmeldung fehlgeschlagen. Prüfe E-Mail, Passwort und die Bestätigung deiner E-Mail-Adresse.','Could not sign in. Check your email, password and email verification.');
    if([401,403].includes(e.status))return tr('Sitzung abgelaufen. Bitte erneut anmelden.','Session expired. Please sign in again.');
    return tr('Der Kontodienst ist nicht erreichbar. Es wurde keine Löschung ausgelöst.','Account service unavailable. No deletion request was made.');
  }
  async function readProfile(token) {
    const data=await send('/rest/v1/rpc/autobahn_account_get',{},token);
    if(!data || typeof data!=='object' || !('save' in data) || !('at' in data)) throw new Error('incomplete');
    const p=data.save?.profile;
    const valid=typeof p?.pid==='string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(p.pid)
      && typeof p.token==='string' && p.token.length>=32 && p.token.length<=512;
    return {pid:valid?p.pid:null,secret:valid?p.token:null,at:data.at,hasSave:data.save!==null,
      id:/^[1-9][0-9]{7}$/.test(p?.driverId)?p.driverId:null};
  }
  function allowed(){return session && agree.checked && word.value.trim().toUpperCase()===keyword;}
  function validate(){submit.disabled=busy||!allowed();}
  agree.addEventListener('change',validate);word.addEventListener('input',validate);
  toggle.addEventListener('click',()=>{pw.type=pw.type==='password'?'text':'password';toggle.setAttribute('aria-pressed',String(pw.type==='text'));});
  login.addEventListener('submit',async e=>{
    e.preventDefault();if(busy||session||!login.reportValidity()||login.querySelector('fieldset').disabled)return;
    busy=true;const g=++generation;
    const email=get('email').value.trim();const pass=pw.value;pw.value='';pw.type='password';toggle.setAttribute('aria-pressed','false');
    login.querySelector('fieldset').disabled=true;message(tr('Anmeldung wird geprüft …','Checking sign-in …'));
    let token;
    try{
      const data=await send('/auth/v1/token?grant_type=password',{email,password:pass});
      token=data?.access_token;
      if(!token || typeof token!=='string' || !data.user?.id || !data.user.email || data.user.email.toLowerCase()!==email.toLowerCase())throw new Error('auth');
      if(g!==generation){logout(token);return;}
      const profile=await readProfile(token);
      if(g!==generation){logout(token);return;}
      session={token,profile};
      get('who').textContent=email+(profile.id?' · '+tr('Fahrer-ID ','Driver ID ')+profile.id:'');
      get('scope').textContent=profile.pid?
        tr('Anmeldung und Cloud-Spielstand werden gelöscht. Die Löschung des verknüpften Online-Profils wird mit dem gespeicherten Schlüssel angefordert.','Login and cloud save will be removed. Profile deletion will be requested using the stored key.'):
        tr('Achtung! Kein nutzbarer Profilschlüssel. Du löschst nur die Anmeldung und einen eventuell vorhandenen Cloud-Spielstand. Das Online-Profil bleibt bestehen. Wende dich dafür an den Support oder lösche im Spiel.','Warning! No usable profile key. Only the login and any cloud save will be deleted. Your online profile will remain. Contact support or use the game for that profile.');
      get('step').textContent='02 / 02';login.hidden=true;confirm.hidden=false;busy=false;message('');agree.focus();
      timer=setTimeout(()=>reset(tr('Zeitlimit erreicht. Bitte neu anmelden.','Session timed out. Please sign in again.'),true),300000);
    } catch(err) {
      if(g!==generation)return;
      logout(token);reset(reason(err,!token),true);
    }
  });
  get('cancel').addEventListener('click',()=>{if(!busy){reset(tr('Abgebrochen. Es wurde nichts gelöscht.','Cancelled. Nothing was deleted.'));get('email').focus();}});
  confirm.addEventListener('submit',async e=>{
    e.preventDefault();if(busy||!allowed()||!confirm.reportValidity())return;
    const {profile,token}=session, g=generation;
    busy=true;clearTimeout(timer);confirm.querySelector('fieldset').disabled=true;
    message(tr('Zuordnung wird erneut geprüft …','Verifying profile again …'));
    let sent=false;
    try{
      const current=await readProfile(token);
      if(g!==generation)return;
      if(Object.keys(profile).some(k=>profile[k]!==current[k])){
        reset(tr('Dein Spielstand hat sich geändert. Schließe das Spiel und melde dich erneut an. Es wurde nichts gelöscht.','Your save has changed. Close the game and sign in again. Nothing was deleted.'),true);return;
      }
      sent=true;message(tr('Löschanfrage läuft …','Requesting deletion …'));
      const ok=await send('/rest/v1/rpc/autobahn_account_delete',{p_player:profile.pid,p_secret:profile.secret},token);
      if(g!==generation)return;
      if(ok!==true)throw new Error('unconfirmed');
      const info=profile.pid?tr('Die Entfernung des Online-Profils wurde angefordert, aber nicht separat bestätigt.','Removal of the online profile was requested but not separately confirmed.'):tr('Das Online-Profil wurde nicht gelöscht.','The online profile was not removed.');
      reset(tr('Anmeldung und Cloud-Spielstand gelöscht. ','Account and cloud save deleted. ')+info+tr(' Entferne lokale Daten auf deinen Geräten vor dem nächsten Spielstart.',' Clear local device data before restarting the game.'),false,false);
      login.hidden=true;get('step').textContent='';get('status').focus();
    }catch(err){
      if(g!==generation)return;
      reset(sent?tr('Die Löschung wurde nicht bestätigt. Bitte prüfe den Kontostatus, bevor du es erneut versuchst, oder kontaktiere den Support.','Deletion was not confirmed. Check your account status before retrying or contact support.'):reason(err,false),true);
    }
  });
  if(!window.isSecureContext || location.protocol==='file:' || window.top!==window.self){
    message(tr('Für die Anmeldung öffne diese Seite direkt über HTTPS oder einen lokalen Webserver.','Open this page directly over HTTPS or on a local server to sign in.'),true);return;
  }
  login.querySelector('fieldset').disabled=false;
  window.addEventListener('pagehide',()=>reset());
})();
