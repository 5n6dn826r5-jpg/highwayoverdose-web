'use strict';
(() => {
  const one=(s,root=document)=>root.querySelector(s),all=(s,root=document)=>[...root.querySelectorAll(s)];
  const lang=document.documentElement.lang;
  const tr=(d,e)=>lang==='de'?d:e;
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  const menus=all('.drop');
  function close(except){for(const x of menus)if(x!==except)x.open=false;}
  for(const menu of menus){
    menu.addEventListener('toggle',()=>{if(menu.open)close(menu)});
    menu.addEventListener('focusout',e=>{if(e.relatedTarget && !menu.contains(e.relatedTarget))menu.open=false;});
  }
  document.addEventListener('click',e=>{if(e.target.closest('a')||!e.target.closest('.drop'))close();});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){const opened=menus.find(x=>x.open);if(opened){close();one('summary',opened).focus();}}});
  if(!document.body.classList.contains('home'))return;
  function animate(element){
    if(motion.matches)return;
    element.getAnimations().forEach(x=>x.cancel());
    element.animate([{opacity:.3,transform:'translateX(12px)'},{opacity:1,transform:'translateX(0)'}],{duration:420,easing:'cubic-bezier(.2,.8,.2,1)'});
  }
  if('IntersectionObserver' in window){
    const show=new IntersectionObserver(entries=>{
      for(const {target,isIntersecting} of entries) if(isIntersecting){target.classList.add('shown');show.unobserve(target);}
    },{threshold:.04});
    all('.reveal').forEach(x=>show.observe(x));
    const links=all('.primary a');
    const active=new IntersectionObserver(list=>{
      for(const entry of list)if(entry.isIntersecting){
        links.forEach(a=>a.removeAttribute('aria-current'));
        const link=links.find(a=>a.hash==='#'+entry.target.id);
        if(link)link.setAttribute('aria-current','location');
      }
    },{rootMargin:'-18% 0px -50% 0px'});
    all('main>section').forEach(s=>active.observe(s));
  }
  // Keine Verbindungen zu den Stores vor dem Klick.
  for(const el of all('.store')){
    const name=el.dataset.platform, apple=name==='apple';
    let url=null,valid=false;try{url=new URL(storeLinks[name]);}catch{}
    if(url)valid=(apple?url.hostname==='apps.apple.com'&&/\/id[0-9]+\/?$/.test(url.pathname)
      :url.hostname==='play.google.com'&&url.pathname==='/store/apps/details'&&!!url.searchParams.get('id'))
      &&url.protocol==='https:'&&!url.username&&!url.password;
    const badge=new Image();
    badge.alt=apple?tr('Laden im App Store','Download on the App Store'):tr('Jetzt bei Google Play','Get it on Google Play');
    badge.src='media/badges/'+lang+(apple?'-app.svg':'-google.png');
    let box;
    if(valid){box=document.createElement('a');box.href=url.href;box.className='live '+name;box.append(badge);}
    else{
      // Noch kein Store-Eintrag: Abzeichen mit Hinweis, nicht anklickbar.
      box=document.createElement('span');box.className='live soon '+name;
      const note=document.createElement('small');note.textContent=tr('Demnächst','Coming soon');
      badge.alt+=tr(' – demnächst',' – coming soon');box.append(note,badge);
    }
    el.replaceWith(box);
  }
  function controls(root,move){
    one('.prev',root).addEventListener('click',()=>move(-1));one('.next',root).addEventListener('click',()=>move(1));
  }
  function swipe(root,move) {
    let first;
    root.addEventListener('touchstart',e=>{first=e.touches.length===1?e.touches[0]:null;},{passive:true});
    root.addEventListener('touchend',e=>{if(!first)return;
      const last=e.changedTouches[0], dx=first.clientX-last.clientX,dy=first.clientY-last.clientY;
      if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.6)move(Math.sign(dx));first=null;
    },{passive:true});
  }
  const fmt=n=>n.toLocaleString(lang==='de'?'de-DE':'en-GB');
  const pad=i=>String(i+1).padStart(2,'0');
  let hero=0, car=0, current=0, audio;
  const pic=one('#poster');
  function slide(direction) {
    hero=(hero+direction+3)%3;const v=models[hero];
    one('.hero-scene source').srcset='media/'+v.key+'-m.webp';pic.src='media/'+v.key+'.webp';pic.alt=v.name;
    one('.hero-spec strong').textContent=v.name;
    const speed=one('.hero-spec span');
    speed.replaceChildren(fmt(v.ps)+' PS',document.createElement('i'),v.vmax+' km/h');
    one('.slide-count strong').textContent=pad(hero);
    all('.slide-count i').forEach((el,i)=>el.classList.toggle('active',i===hero));
    animate(one('.hero-spec'));
  }
  pic.addEventListener('load',()=>{if(!motion.matches && pic.dataset.ready)animate(pic);pic.dataset.ready='true';});
  controls(one('.hero'),slide);swipe(one('.hero'),slide);
  const model=one('.model'),picker=one('.picker select'),listen=one('.listen');
  const listenText=one('span',listen);
  function stop(){
    if(audio){audio.pause();audio=null;}
    listenText.textContent=tr('Motor anhören','Hear the engine');listen.setAttribute('aria-pressed','false');
  }
  function choose(step){
    stop();car=(car+step+models.length)%models.length;
    const v=models[car];
    one('.giant').textContent=one('.model-copy h2 span').textContent=v.brandName;
    one('.model-copy h2 strong').textContent=v.model;
    one('.manufacturer').src='media/marks/'+v.brand+'.webp';
    model.src='media/garage/'+v.key+'.webp';model.alt=v.name;
    one('#ps').textContent=fmt(v.ps)+' PS';one('#acc').textContent=fmt(v.t100)+' s';one('#top').textContent=v.vmax+' km/h';
    one('.meter span').textContent=pad(car);picker.value=String(car);
  }
  model.addEventListener('load',()=>animate(model));
  controls(one('#garage'),choose);swipe(one('.vehicle'),choose);
  picker.addEventListener('change',()=>choose(Number(picker.value)-car));
  listen.addEventListener('click',()=>{
    if(audio){stop();return;}
    const sound=audio=new Audio('media/engine/'+models[car].key+'.wav');
    sound.volume=.68;listen.setAttribute('aria-pressed','true');listenText.textContent=tr('Stoppen','Stop');
    sound.addEventListener('ended',()=>{if(audio===sound)stop();},{once:true});
    sound.play().catch(()=>{if(audio!==sound)return;stop();listenText.textContent=tr('Erneut versuchen','Try again');});
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
  window.addEventListener('pagehide',stop);
  const strip=one('.film'),shots=all('.shot'),dlg=one('dialog');
  controls(one('.gallery'),d=>{
    const jump=shots[1].offsetLeft-shots[0].offsetLeft, max=strip.scrollWidth-strip.clientWidth;
    const left=strip.scrollLeft;
    strip.scrollTo({left:left>=max-2&&d>0?0:left<2&&d<0?max:left+jump*d,behavior:motion.matches?'instant':'smooth'});
  });
  function full(i){
    current=(i+shots.length)%shots.length;
    const img=one('img',shots[current]), large=one('img',dlg);
    large.src=img.src;large.alt=img.alt;one('p',dlg).textContent=img.alt;
    if(!dlg.open)dlg.showModal();
  }
  shots.forEach((s,i)=>s.addEventListener('click',()=>full(i)));
  controls(dlg,d=>full(current+d));swipe(dlg,d=>full(current+d));
  one('.close',dlg).addEventListener('click',()=>dlg.close());
  dlg.addEventListener('click',e=>{if(e.target===dlg)dlg.close();});
  dlg.addEventListener('keydown',e=>{if(e.key==='ArrowRight')full(current+1);if(e.key==='ArrowLeft')full(current-1);});
})();
