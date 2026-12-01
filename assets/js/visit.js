/* Conta visitas da landing e do cadastro (tabela site_visits, ver docs/site-visits.sql).
   Anônimo: sem nome, e-mail ou IP. Uma linha por página aberta. Robôs e testes locais ficam de fora. */
(function(){
  try{
    var ua=navigator.userAgent||"";
    if(navigator.webdriver||/bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|whatsapp/i.test(ua))return;
    var host=location.hostname;
    if(/^(localhost|127\.0\.0\.1|\[::1\])$/.test(host)&&!/[?&]track=1/.test(location.search))return;

    var URL_="https://fwlgkmtttaelntnibifd.supabase.co";
    var KEY="sb_publishable_rOCe8m9bS5WTyUhS59fsQA_FEoMGE4C"; // publishable: só consegue inserir a visita

    var sid=null;
    try{sid=sessionStorage.getItem("ib-sid");if(!sid){sid=Math.random().toString(36).slice(2)+Date.now().toString(36);sessionStorage.setItem("ib-sid",sid);}}catch(e){}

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

    var row={session:sid,page:(location.pathname.replace(/\.html$/,"")||"/").slice(0,120),host:host.slice(0,80),
      source:o.source,referrer:o.referrer,utm_source:o.utm_source,utm_campaign:o.utm_campaign,
      device:matchMedia("(max-width: 760px)").matches?"mobile":"desktop",tz:tz.slice(0,60)||null,lang:(navigator.language||"").slice(0,20)||null};

    fetch(URL_+"/rest/v1/site_visits",{method:"POST",keepalive:true,
      headers:{"apikey":KEY,"Authorization":"Bearer "+KEY,"Content-Type":"application/json","Prefer":"return=minimal"},
      body:JSON.stringify(row)}).catch(function(){});
  }catch(e){}
})();
