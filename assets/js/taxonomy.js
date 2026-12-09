// Estrutura de categorias do marketplace (categoria-mãe → subcategoria padronizada).
// A categoria original do catálogo continua guardada em products.category; aqui ela é traduzida para
// uma lista fixa, igual para todos os fornecedores. Regras em texto sem acento (ver norm).
// - parentOf(category): categoria-mãe pela categoria do catálogo (a ordem importa: a primeira que bater).
// - subOf(product): subcategoria. Em "Medicamentos" vem da FORMA do produto (tipo da imagem genérica,
//   products.generic_image – assets/js/generic-images.js); nas outras, de regras da categoria ou, sem regra,
//   do próprio nome da categoria do catálogo.
// Para mudar a estrutura: edite PARENTS/SUBS abaixo (e a lista no CLAUDE.md, que a IA usa ao processar catálogos).
(function () {
  function norm(s) { return (s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }
  function slug(s) { return norm(s).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); }
  function cleanCat(name) {
    var s = (name || "").trim().replace(/^[A-Za-z0-9]{1,2}[.)]\s+/, "");
    var m = s.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
    if (m) s = /[áàâãéêíóôõúüç]/i.test(m[2]) ? m[2].trim() : m[1].trim();
    s = s.replace(/\s+/g, " ").trim();
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : (name || "");
  }

  var PARENTS = [
    {k: "embalagens", label: "Embalagens", icon: "caixa", re: /embalag|packaging/},
    {k: "suplementos", label: "Suplementos e nutracêuticos", icon: "suplemento_po", re: /\bsaude\b|suplement|proteina|nutrac|extrato/},
    {k: "chas", label: "Chás e infusões", icon: "cha_folhas", re: /^chas?\b|\bchai\b|infus|tisan|\btea\b|oolong|matcha/},
    {k: "corantes", label: "Corantes e pigmentos", icon: "corante", re: /corante|pigment|fluoresce|eosina|oleorresin|\btintas?\b|\bdyes?\b/},
    {k: "alimentos", label: "Alimentos e especiarias", icon: "especiaria_inteira", re: /especiar|semente|tempero|aliment|\bcafe|\bgraos?\b|cereal|\bmel\b|acucar|farinha|snack|bebida|condiment|oleos? comestive|azeite/},
    {k: "plasticos", label: "Plásticos e borracha", icon: "tubo_pvc", re: /masterbatch|plastic|\btubos?\b|conex|chapa|\btelas?\b|\bpvc\b|borracha|polimer|granulo/},
    {k: "agro", label: "Agro", icon: "fertilizante_saco", re: /fertiliz|adubo|micronutri|defensiv|bactericid|fungicid|inseticid|herbicid|adjuvante|agricol/},
    {k: "quimicos", label: "Químicos industriais", icon: "cristais", re: /quimic|sulfat|cloret|fosfat|citrat|gluconat|acetat|alcal|carbonat|hidroxid|oxido|acidul|conserv|dextrose|reagente|solvente|materia-?prima|aditivo/},
    {k: "cosmeticos", label: "Cosméticos e higiene", icon: "frasco_cosmetico", re: /higiene|cosmet|\bpele\b|cabelo|banho|corpo|olhos|labio|\bmaos\b|\bpes\b|unha|maquiag|aromaterap|oleos? essenc|masculin|bebe|\bspa\b|hotelaria|depila|rosto|perfum|sabonete|fitness|bem-estar|linha profissional/},
    {k: "casa", label: "Casa e jardim", icon: "vaso", re: /\bvasos?\b|jardin|\bcasa\b|decora|utensil|movel|cozinha/},
    {k: "textil", label: "Têxtil e vestuário", icon: "tecido_rolo", re: /textil|tecid|roupa|vestu|\bfios?\b|algod|malha|linho|jeans|confec/},
    {k: "couro", label: "Couro e calçados", icon: "calcado", re: /couro|calcad|sapato|\bbotas?\b|bolsa/},
    {k: "maquinas", label: "Máquinas e equipamentos", icon: "maquina", re: /maquin|equipament|ferrament|industri/},
    {k: "eletronicos", label: "Eletrônicos", icon: "componente_eletronico", re: /eletron|circuit|eletric|componente/},
    {k: "medicamentos", label: "Medicamentos", icon: "comprimido", re: /medicament|farmac|comprimid|capsul|injet|xarope|suspens|colirio|oftalm|nasa(l|is)|otolog|ouvido|gotas|pomada|antibiot|cardio|diabet|antifung|antivir|corticoid|anestes|anti-?inflam|neurolog|psiquiat|nefrolog|ginecolog|obstetr|respirat|antiemet|glaucom|disfuncao|vitamina|ayurved|fitoter|dermat|spray|\bsoro\b|hormon|oncolog|analges|antisseptic|vacina/}
  ];
  var OTHER = {k: "outros", label: "Outros produtos", icon: "generico"};

  // Medicamentos: subcategoria pela forma (tipo da imagem genérica)
  var FORMS = [
    {k: "comprimidos", label: "Comprimidos", types: ["comprimido"]},
    {k: "capsulas", label: "Cápsulas", types: ["capsula"]},
    {k: "injetaveis", label: "Injetáveis", types: ["injetavel"]},
    {k: "xaropes", label: "Xaropes e suspensões", types: ["xarope"]},
    {k: "colirios", label: "Colírios e oftálmicos", types: ["colirio"]},
    {k: "gotas", label: "Gotas orais e otológicas", types: ["conta_gotas"]},
    {k: "nasais", label: "Sprays e gotas nasais", types: ["spray_nasal"]},
    {k: "pomadas", label: "Pomadas e cremes", types: ["pomada"]},
    {k: "fitoterapicos", label: "Fitoterápicos e ayurvédicos", types: ["fitoterapico"]},
    {k: "outros-medicamentos", label: "Outros medicamentos", types: null}   // o que não for nenhuma forma acima
  ];
  // Outras categorias-mãe: regras que juntam categorias parecidas numa subcategoria só
  var SUBS = {
    corantes: [
      {label: "Corantes alimentícios e oleorresinas", re: /aliment|oleorresin/},
      {label: "Pigmentos", re: /pigment/},
      {label: "Corantes têxteis", re: /reativ|acido|basico|diret|estampa|text/},
      {label: "Corantes especiais (traçadores, solventes, papel, tinta)", re: /./}
    ],
    plasticos: [{label: "Masterbatch", re: /masterbatch/}],
    agro: [
      {label: "Fertilizantes e micronutrientes", re: /fertiliz|adubo|micronutri/},
      {label: "Defensivos e adjuvantes", re: /./}
    ],
    quimicos: [
      {label: "Reagentes de laboratório", re: /reagente|laborat/},
      {label: "Ácidos, álcalis e conservantes", re: /alcal|acidul|conserv|hidroxid|acido/},
      {label: "Sais (sulfatos, cloretos, fosfatos, citratos)", re: /sulfat|cloret|fosfat|citrat|gluconat|acetat|dextrose|oxido|carbonat/}
    ]
  };

  var cache = {};
  function parentOf(category) {
    if (category in cache) return cache[category];
    var c = norm(category), r = OTHER;
    for (var i = 0; i < PARENTS.length; i++) if (PARENTS[i].re.test(c)) { r = PARENTS[i]; break; }
    return (cache[category] = r);
  }
  function parentByKey(k) {
    for (var i = 0; i < PARENTS.length; i++) if (PARENTS[i].k === k) return PARENTS[i];
    return OTHER;
  }
  function formOf(type) {
    for (var i = 0; i < FORMS.length; i++) if (FORMS[i].types && FORMS[i].types.indexOf(type) > -1) return FORMS[i];
    return FORMS[FORMS.length - 1];
  }
  // Subcategoria de uma categoria do catálogo (fora de Medicamentos)
  function subOfCategory(category) {
    var p = parentOf(category), rules = SUBS[p.k] || [], c = norm(category);
    for (var i = 0; i < rules.length; i++) if (rules[i].re.test(c)) return {k: slug(rules[i].label), label: rules[i].label};
    var lab = cleanCat(category) || "Outros";
    return {k: slug(lab), label: lab};
  }
  // Subcategoria do produto: {k, label, form?: [tipos] | "other"}
  function subOf(p) {
    var parent = parentOf(p.category);
    if (parent.k === "medicamentos") {
      var t = p.generic_image || (window.GENERIC ? window.GENERIC.typeFor(p).k : null);
      var f = formOf(t);
      return {k: f.k, label: f.label, form: f.types || "other"};
    }
    return subOfCategory(p.category);
  }
  function formByKey(k) { for (var i = 0; i < FORMS.length; i++) if (FORMS[i].k === k) return FORMS[i]; return null; }
  // Tipos de imagem que formam as formas conhecidas (para filtrar "Outros medicamentos")
  function knownFormTypes() { var a = []; FORMS.forEach(function (f) { if (f.types) a = a.concat(f.types); }); return a; }

  window.TAXONOMY = {parents: PARENTS, other: OTHER, forms: FORMS, subs: SUBS, parentOf: parentOf, parentByKey: parentByKey,
    subOf: subOf, subOfCategory: subOfCategory, formByKey: formByKey, knownFormTypes: knownFormTypes, cleanCat: cleanCat, norm: norm, slug: slug};
})();
