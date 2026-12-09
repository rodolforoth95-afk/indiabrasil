// Imagens genéricas por tipo de produto (para produtos sem foto própria).
// Cada tipo tem uma ilustração assets/generic/<k>.svg; os mais usados também têm foto de banco de imagens
// gratuito (CC0 ou licença Pexels), assets/generic/<k>.jpg, usada no lugar da ilustração (fontes: docs/generic-images.md).
// A lista pode crescer: acrescente {k, label, group, photo?, re} e o arquivo <k>.svg (e/ou <k>.jpg).
// A ordem importa: o primeiro tipo cuja regra bate com o produto é o escolhido (formas farmacêuticas primeiro).
// As regras usam texto sem acento e minúsculo (ver norm abaixo).
(function () {
  var T = [
    // Farmacêuticos – pela forma (vem antes de tudo para "sulfato de zinco – comprimidos" virar comprimido)
    {k: "injetavel", label: "Injetável (frasco-ampola)", group: "Farmacêuticos", photo: true, re: /injet|ampola|po para injecao|\bvials?\b|injection|parenteral/},
    {k: "colirio", label: "Colírio", group: "Farmacêuticos", photo: true, re: /colirio|oftalm|eye ?drops?/},
    {k: "spray_nasal", label: "Spray / gotas nasais", group: "Farmacêuticos", photo: true, re: /\bnasa(l|is)\b|\bnariz\b|spray/},
    {k: "conta_gotas", label: "Frasco conta-gotas", group: "Farmacêuticos", photo: true, re: /gotas|\bdrops?\b|otolog|ouvido|tintura/},
    {k: "xarope", label: "Xarope / suspensão", group: "Farmacêuticos", photo: true, re: /xarope|suspens|syrup|elixir|solucao oral|tonico/},
    {k: "pomada", label: "Pomada / creme tópico", group: "Farmacêuticos", photo: true, re: /pomada|ointment|uso topico|bisnaga|\bgel\b|locao|lotion/},
    {k: "capsula", label: "Cápsulas", group: "Farmacêuticos", photo: true, re: /capsul|softgel/},
    {k: "comprimido", label: "Comprimidos", group: "Farmacêuticos", photo: true, re: /comprimid|tablet|dragea|\btabs?\b/},
    {k: "sache", label: "Sachê", group: "Farmacêuticos", re: /sache|sachet/},
    {k: "fitoterapico", label: "Fitoterápico / ayurvédico", group: "Farmacêuticos", photo: true, re: /ayurved|fitoter|herbal|ervas medicinais/},
    {k: "suplemento_po", label: "Suplemento em pó", group: "Farmacêuticos", photo: true, re: /suplement|proteina|whey|nutrac|\bsaude\b|vitamin|probiot|\bextrato\b/},
    // Embalagens (antes dos chás: "Embalagens para chá" é caixa)
    {k: "embalagem_plastica", label: "Embalagem plástica", group: "Outros", re: /embalag\w* plastic|garrafa pet|sacola plastic|pote plastic/},
    {k: "caixa", label: "Caixa / embalagem", group: "Outros", re: /^(?!.*\brede\b).*(embalag|caixa|papelao|packaging)/},
    // Agro
    {k: "frasco_agricola", label: "Defensivo / fertilizante líquido", group: "Agro", re: /defensiv|inseticid|fungicid|bactericid|herbicid|nematicid|adjuvante|espalhante|foliar|fertilizante.*liquido|liquido.*fertiliz|biofertiliz/},
    {k: "fertilizante_saco", label: "Fertilizante (saco)", group: "Agro", re: /fertiliz|adubo|micronutri|condicionador de solo|esterco/},
    // Alimentos e chás
    {k: "cha_saquinho", label: "Chá em saquinho", group: "Alimentos e chás", re: /saquinho|tea ?bags?/},
    {k: "cha_folhas", label: "Folhas de chá", group: "Alimentos e chás", photo: true, re: /\bchas?\b|\bchai\b|infus|matcha|oolong|\btea\b|erva-?mate|tisana|rooibos/},
    {k: "especiaria_moida", label: "Especiarias moídas", group: "Alimentos e chás", photo: true, re: /moid|ground|curcuma|acafr|paprica|masala|(cominho|pimenta|canela|cravo|coentro|gengibre|cardamomo)[^,+]* em po/},
    {k: "especiaria_inteira", label: "Especiarias inteiras", group: "Alimentos e chás", photo: true, re: /especiar|tempero|cravo|canela|cominho|pimenta|cardamomo|coentro|semente de|em grao|anis|erva-doce/},
    {k: "sementes", label: "Sementes", group: "Agro", re: /semente|\bseeds?\b/},
    {k: "graos", label: "Grãos e cereais", group: "Alimentos e chás", re: /\bgraos?\b|arroz|feijao|lentilha|cereal|milho|trigo|aveia|leguminosa/},
    {k: "oleo_comestivel", label: "Óleo comestível", group: "Alimentos e chás", re: /oleo comestivel|azeite|oleo de cozinha|oleo vegetal/},
    {k: "mel", label: "Mel", group: "Alimentos e chás", re: /\bmel\b|honey/},
    // Químicos
    {k: "granulos_plasticos", label: "Grânulos plásticos / masterbatch", group: "Plásticos e construção", re: /masterbatch|granulos? plastic|pellets?\b|resina (pp|pe|pvc|abs)|compound/},
    {k: "corante", label: "Corantes e pigmentos", group: "Químicos", photo: true, re: /corante|pigment|\bdyes?\b|fluoresce|eosina|oleorresina|tinta/},
    {k: "reagente", label: "Reagente de laboratório", group: "Químicos", re: /reagente|laborat/},
    {k: "cristais", label: "Sais / cristais", group: "Químicos", photo: true, re: /sulfato|cloreto|fosfato|citrato|gluconato|acetato|carbonato|nitrato|cristal|dextrose|\bsais?\b/},
    {k: "liquido_quimico", label: "Químico líquido", group: "Químicos", re: /solvente|quimico liquido|acido (acetico|nitrico|sulfurico|cloridrico|fosforico)|glicerina|\balcool\b/},
    {k: "po_quimico", label: "Pó químico", group: "Químicos", photo: true, re: /quimic|oxido|hidroxido|alcali|acidulante|conservante|\bpo\b|powder|aditivo|materia-?prima/},
    // Cosméticos
    {k: "oleo_essencial", label: "Óleo essencial", group: "Cosméticos", re: /oleo essencial|aromaterap|essential oil/},
    {k: "sabonete", label: "Sabonete", group: "Cosméticos", re: /sabonete|sabao|\bsoap/},
    {k: "maquiagem", label: "Maquiagem", group: "Cosméticos", re: /maquiag|batom|labio|esmalte|unha|\bblush|rimel/},
    {k: "creme_pote", label: "Creme (pote)", group: "Cosméticos", re: /creme|hidratante|mascara facial|manteiga|\bpele\b|rosto|esfoliante/},
    {k: "frasco_cosmetico", label: "Frasco cosmético", group: "Cosméticos", photo: true, re: /shampoo|xampu|condicionador|cabelo|banho|corpo|perfum|cosmet|higiene|desodorant|spa\b|depila|\bmaos\b|\bpes\b|bebe|masculin/},
    {k: "tela_plastica", label: "Telas plásticas", group: "Plásticos e construção", photo: true, re: /\btelas?\b|\brede\b|\bnets?\b|sombrite|alambrado|mosquiteiro|protetor de mudas/},
    // Têxtil e couro (antes das telas: "malha" de tecido)
    {k: "fio_cone", label: "Fios", group: "Têxtil e couro", re: /\bfios?\b(?! eletric)|yarn/},
    {k: "roupa", label: "Roupas", group: "Têxtil e couro", re: /roupa|vestu|camis|calca|vestido|confec|uniforme/},
    {k: "tecido_rolo", label: "Tecido em rolo", group: "Têxtil e couro", re: /tecido|textil|malha|jeans|linho|algodao|seda|\bla\b/},
    {k: "couro", label: "Couro", group: "Têxtil e couro", re: /couro(?! cabeludo)|leather/},
    {k: "calcado", label: "Calçados", group: "Têxtil e couro", re: /calcad|sapato|\bbotas?\b|sandalia|tenis/},
    // Plásticos e construção
    {k: "conexao_pvc", label: "Conexões / válvulas", group: "Plásticos e construção", photo: true, re: /^(?!.*tubos? e conex).*(conex|joelho|\bluvas?\b|curvas?\b|flange|valvula|registro|cola para tubo|adesivo .*pvc)/},
    {k: "tubo_pvc", label: "Tubos", group: "Plásticos e construção", photo: true, re: /\btubos?\b|\bcanos?\b|pipes?\b|tubula|tubete/},
    {k: "chapa_plastica", label: "Chapas plásticas", group: "Plásticos e construção", re: /chapas?\b|placas? (de )?(pvc|pp|pead|acrilic|plastic)|sheets?\b|cortina de tiras/},
    {k: "vaso", label: "Vasos e jardinagem", group: "Plásticos e construção", re: /\bvasos?\b|floreira|planter|jardinagem/},
    {k: "mangueira", label: "Mangueiras", group: "Plásticos e construção", re: /mangueira|\bhoses?\b/},
    // Indústria
    {k: "componente_eletronico", label: "Componentes eletrônicos", group: "Indústria", re: /eletron|circuit|componente|\bchips?\b|semicondut/},
    {k: "cabo_eletrico", label: "Cabos e fios elétricos", group: "Indústria", re: /\bcabos?\b|fios? eletric|wires?\b/},
    {k: "maquina", label: "Máquinas e equipamentos", group: "Indústria", re: /maquin|equipament|machine|motor\b|bomba/},
    {k: "peca_metal", label: "Peças metálicas", group: "Indústria", re: /metal|\baco\b|parafus|\bpecas?\b|fundid|forjad/},
    {k: "generico", label: "Genérico", group: "Outros", re: /$^/}
  ];
  var BY = {};
  T.forEach(function (t) { BY[t.k] = t; });
  function norm(s) { return (s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }
  // Escolhe o tipo: 1) generic_image definido no produto (IA ou admin); 2) regras no nome/categoria;
  // 3) se a categoria é farmacêutica sem forma conhecida, comprimido; 4) genérico.
  function typeFor(p) {
    if (p && p.generic_image && BY[p.generic_image]) return BY[p.generic_image];
    // Ordem: nome em português, nome original (sem o rótulo de seção entre parênteses no fim,
    // ex. "(Eye/Ear/Nasal Drops)"), categoria e termos de busca. O primeiro que bater decide.
    var orig = (p.name || "").replace(/\s*\([^)]*\)\s*$/, "");
    var parts = [p.name_pt, orig, p.category, p.search_terms], all = norm(parts.join(" "));
    for (var n = 0; n < parts.length; n++) {
      var txt = norm(parts[n]);
      if (txt) for (var i = 0; i < T.length; i++) if (T[i].re.test(txt)) return T[i];
    }
    if (/medicament|farmac|antibiot|cardio|diabet|antifung|antivir|corticoid|anestes|anti-?inflam|psiquiat|neurolog|nefrolog|ginecolog|respirat|gastro/.test(all)) return BY.comprimido;
    return BY.generico;
  }
  function src(t, base) { return (base || "/assets/generic/") + t.k + (t.photo ? ".jpg" : ".svg"); }
  window.GENERIC = {types: T, byKey: BY, typeFor: typeFor, src: src, norm: norm};
})();
