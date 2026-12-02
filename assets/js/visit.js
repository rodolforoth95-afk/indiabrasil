/* Rastreamento de visitas da landing e do cadastro (tabela site_visits; docs/site-visits.sql e docs/site-tracking.sql).
   Envia para /api/v (função da Vercel), que acrescenta IP, país, estado e cidade. Explicado em /privacy.
   Eventos: view (abriu a página), click (botões importantes), register_step, lead, signup, engaged (tempo e rolagem ao sair).
   Outras páginas podem chamar window.ibTrack(evento, rótulo, valor). Robôs e testes locais ficam de fora. */
(function(){
  window.ibTrack=function(){};
  try{
    var ua=navigator.userAgent||"";
    if(navigator.webdriver||/bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|whatsapp/i.test(ua))return;
    var host=location.hostname;
    if(/^(localhost|127\.0\.0\.1|\[::1\])$/.test(host)&&!/[?&]track=1/.test(location.search))return;

    var SB="https://fwlgkmtttaelntnibifd.supabase.co";
    var KEY="sb_publishable_rOCe8m9bS5WTyUhS59fsQA_FEoMGE4C"; // publishable: só consegue inserir (reserva, se /api/v falhar)
    function rid(){return Math.random().toString(36).slice(2)+Date.now().toString(36);}

    // Aparelho (fica no navegador, reconhece quem volta) e sessão (esta visita)
    var vid=null,sid=null;
    try{vid=localStorage.getItem("ib-vid");if(!vid){vid=rid();localStorage.setItem("ib-vid",vid);}}catch(e){}
    try{sid=sessionStorage.getItem("ib-sid");if(!sid){sid=rid();sessionStorage.setItem("ib-sid",sid);}}catch(e){}

    // De onde veio: guardado na sessão, para o cadastro herdar a origem da landing
    var o=null;
    try{o=JSON.parse(sessionStorage.getItem("ib-origin")||"null");}catch(e){}
    if(!o||!o.source){
      var q=new URLSearchParams(location.search),ref="";
      try{ref=document.referrer?new URL(document.referrer).hostname:"";}catch(e){}
      if(ref===host)ref="";
      o={utm_source:(q.get("utm_source")||"").slice(0,100)||null,utm_campaign:(q.get("utm_campaign")||"").slice(0,100)||null,referrer:ref.slice(0,200)||null,
         source:q.get("utm_source")?"campaign":/google|bing|duckduckgo|yahoo/.test(ref)?"search":/facebook|instagram|linkedin|whatsapp|twitter|x\.com|youtube|t\.co$/.test(ref)?"social":ref?"referral":"direct"};
      try{sessionStorage.setItem("ib-origin",JSON.stringify(o));}catch(e){}
    }
    var tz="";try{tz=Intl.DateTimeFormat().resolvedOptions().timeZone||"";}catch(e){}
    var base={session:sid,visitor:vid,page:(location.pathname.replace(/\.html$/,"")||"/").slice(0,120),host:host.slice(0,80),
      source:o.source,referrer:o.referrer,utm_source:o.utm_source,utm_campaign:o.utm_campaign,
      device:matchMedia("(max-width: 760px)").matches?"mobile":"desktop",tz:tz.slice(0,60)||null,lang:(navigator.language||"").slice(0,20)||null,
      screen:(screen.width+"x"+screen.height).slice(0,20)};
    function row(event,label,value){
      var r={};for(var k in base)r[k]=base[k];
      r.event=event;r.label=label==null?null:String(label).slice(0,120);r.value=typeof value==="number"?Math.round(value):null;return r;
    }

    // Reserva: grava direto no Supabase, sem IP/cidade (só se a função da Vercel falhar)
    function direct(rows){
      var h={"apikey":KEY,"Authorization":"Bearer "+KEY,"Content-Type":"application/json","Prefer":"return=minimal"};
      fetch(SB+"/rest/v1/site_visits",{method:"POST",keepalive:true,headers:h,body:JSON.stringify(rows)}).then(function(r){
        if(r.ok)return;
        // Banco sem as colunas novas (docs/site-tracking.sql ainda não rodou): grava só a visita, como antes
        var views=rows.filter(function(x){return x.event==="view";}).map(function(x){return {session:x.session,page:x.page,host:x.host,source:x.source,referrer:x.referrer,utm_source:x.utm_source,utm_campaign:x.utm_campaign,device:x.device,tz:x.tz,lang:x.lang};});
        if(views.length)fetch(SB+"/rest/v1/site_visits",{method:"POST",keepalive:true,headers:h,body:JSON.stringify(views)}).catch(function(){});
      }).catch(function(){});
    }
    function send(rows){
      fetch("/api/v",{method:"POST",keepalive:true,headers:{"Content-Type":"application/json"},body:JSON.stringify(rows)})
        .then(function(r){if(!r.ok)direct(rows);},function(){direct(rows);});
    }
    window.ibTrack=function(event,label,value){try{send([row(event,label,value)]);}catch(e){}};

    send([row("view")]);

    // Cliques nos botões que importam
    document.addEventListener("click",function(e){
      var a=e.target&&e.target.closest?e.target.closest("a,button,[data-track]"):null;if(!a)return;
      var t=a.getAttribute("data-track"),href=a.getAttribute("href")||"";
      if(!t){
        if(/wa\.me|whatsapp/i.test(href))t="whatsapp";
        else if(/^\/portal/.test(href))t="supplier_login";
        else if(/^\/register/.test(href)&&location.pathname.indexOf("/register")!==0)t="register";
        else if(/^mailto:/.test(href))t="email";
        else return;
        var txt=(a.textContent||"").replace(/\s+/g," ").trim().slice(0,60);if(txt)t+=": "+txt;
      }
      window.ibTrack("click",t);
    },true);

    // Ao sair: quanto tempo ficou com a página visível e até onde rolou
    var shown=document.visibilityState==="visible"?Date.now():0,active=0,maxScroll=0,sent=false;
    function scrolled(){var d=document.documentElement,h=d.scrollHeight-innerHeight;var p=h>0?Math.round((scrollY/h)*100):100;if(p>maxScroll)maxScroll=Math.min(100,p);}
    addEventListener("scroll",scrolled,{passive:true});scrolled();
    function leave(){
      if(shown){active+=Date.now()-shown;shown=0;}
      if(sent||active<1000)return;sent=true;
      var body=JSON.stringify([row("engaged","scroll "+maxScroll+"%",Math.min(86400,active/1000))]);
      var ok=false;try{ok=navigator.sendBeacon&&navigator.sendBeacon("/api/v",new Blob([body],{type:"application/json"}));}catch(e){}
      if(!ok)fetch("/api/v",{method:"POST",keepalive:true,headers:{"Content-Type":"application/json"},body:body}).catch(function(){});
    }
    document.addEventListener("visibilitychange",function(){
      if(document.visibilityState==="visible"){if(!shown)shown=Date.now();}
      else if(shown){active+=Date.now()-shown;shown=0;}
    });
    addEventListener("pagehide",leave);
  }catch(e){}
})();
