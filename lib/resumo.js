'use strict';
/*
 * Resumo curto do topo do relatório. É montado pelo código: a IA pode sugerir frases,
 * mas não consegue tirar daqui um risco crítico, grave ou uma análise incompleta.
 */
const SIGNIFICADO = {
  Descartar: 'Não recomendamos instalar.',
  'Análise incompleta': 'Ainda não dá para dizer se é seguro. Reavalie antes de decidir.',
  'Não testado na prática': 'O app leu os arquivos, mas não viu o item funcionando. Decida com cuidado.',
  'Manter, provisório': 'Ajudou no teste. Pode usar, mas acompanhe os resultados.',
  Manter: 'Foi bem no teste e nos critérios de segurança do app.',
};
const MAXIMO = 4;

// Primeira frase, com tamanho limitado.
function curta(texto, max = 170) {
  const limpo = String(texto || '').replace(/\s+/g, ' ').trim();
  const frase = (/^.{15,}?[.!?](?=\s|$)/.exec(limpo) || [limpo])[0];
  if (frase.length <= max) return frase;
  return `${frase.slice(0, max).replace(/\s+\S*$/, '')}…`;
}

// O que faz e a consequência, em duas frases curtas.
const comConsequencia = (x) => [x.o_que_faz, x.por_que_importa].filter(Boolean).map((t) => curta(t, 120)).join(' ');

function montarResumo(r) {
  const a = r.auditoria;
  const fixas = (r.verificacoes && r.verificacoes.achados) || [];
  const obrigatorios = [];
  const outros = [];
  const por = (lista, nivel, texto) => lista.filter((x) => x.nivel === nivel).forEach((x) => obrigatorios.push({ nivel: 'ruim', texto: texto(x) }));

  por(fixas, 'critico', (x) => curta(x.explicacao));
  por(a.achados, 'critico', comConsequencia);
  if (a.veredito_seguranca === 'Não instalar') obrigatorios.push({ nivel: 'ruim', texto: 'A auditoria recomenda não instalar.' });
  por(fixas, 'grave', (x) => curta(x.explicacao));
  const faltou = (r.incompleto || []).length;
  if (faltou) obrigatorios.push({ nivel: 'alerta', texto: `A análise não cobriu tudo: ${faltou === 1 ? 'faltou 1 ponto' : `faltaram ${faltou} pontos`}.` });

  const atencao = a.achados.filter((x) => x.nivel === 'atencao');
  const sugeridos = (a.resumo_riscos || []).filter((t) => String(t).trim());
  (sugeridos.length ? sugeridos.map((t) => curta(t)) : atencao.map(comConsequencia)).forEach((t) => outros.push({ nivel: 'alerta', texto: t }));

  // Repetidos saem; os obrigatórios aparecem todos, mesmo que passem do máximo.
  const unicos = (lista) => lista.filter((x, i) => lista.findIndex((y) => y.texto === x.texto) === i);
  const fixos = unicos(obrigatorios);
  const demais = unicos(outros).filter((x) => !fixos.some((y) => y.texto === x.texto));
  const riscos = [...fixos, ...demais.slice(0, Math.max(0, MAXIMO - fixos.length))];
  const mostradosDeAtencao = riscos.length - fixos.length;
  return {
    significado: SIGNIFICADO[r.veredito.veredito] || '',
    frase: curta(a.resumo_frase || a.o_que_e, 200),
    riscos,
    maisAtencao: Math.max(0, atencao.length - mostradosDeAtencao),
    contas: (a.contas_e_chaves || []).map((t) => curta(t, 120)),
  };
}

module.exports = { montarResumo, curta };
