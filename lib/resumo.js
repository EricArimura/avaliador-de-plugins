'use strict';
/*
 * Resumo curto do topo do relatório. É montado pelo código: a IA pode sugerir frases,
 * mas não consegue tirar daqui um risco crítico, grave ou uma análise incompleta.
 */
const SIGNIFICADO = {
  Descartar: 'Não recomendamos instalar.',
  'Análise incompleta': 'Ainda não dá para dizer se é seguro. Complete a análise antes de decidir.',
  'Não testado na prática': 'O app leu os arquivos, mas não viu o item funcionando. Decida com cuidado.',
  'Manter, provisório': 'Ajudou no teste. Pode usar, mas acompanhe os resultados.',
  Manter: 'Foi bem no teste e nos critérios de segurança do app.',
};
const MAXIMO = 4;

// Primeira frase inteira. Nunca corta uma palavra ou frase no meio.
function curta(texto) {
  const limpo = String(texto || '').replace(/\s+/g, ' ').trim();
  return (/^.{15,}?[.!?](?=\s|$)/.exec(limpo) || [limpo])[0];
}
const contar = (n, um, varios) => (n === 1 ? `1 ${um}` : `${n} ${varios}`);
const dolar = (n) => (Number.isFinite(n) ? `US$ ${n.toFixed(2).replace('.', ',')}` : 'não medido');

// Resumo de cada seção do relatório: linhas curtas que aparecem antes do "Mostrar mais".
function resumirSecoes(r) {
  const a = r.auditoria;
  const t = r.teste;
  const fixas = (r.verificacoes && r.verificacoes.achados) || [];
  const nivel = (lista, n) => lista.filter((x) => x.nivel === n).length;
  const faltou = (r.incompleto || []).length;
  const primeira = (rotulo, itens, vazio) => {
    const lista = itens || [];
    if (!lista.length) return `${rotulo}: ${vazio}`;
    const resto = lista.length - 1;
    return `${rotulo}: ${curta(lista[0])}${resto ? ` (e mais ${contar(resto, 'item', 'itens')})` : ''}`;
  };
  const riscos = nivel(a.achados, 'critico') + nivel(fixas, 'critico') + nivel(fixas, 'grave');
  // Achados em outros itens do mesmo repositório aparecem no relatório, mas não contam para este.
  const atencao = nivel(a.achados, 'atencao') + nivel(fixas.filter((x) => x.dentroDoItem !== false), 'atencao');
  const bloqueios = r.bloqueios || [];
  return {
    oQueE: [curta(a.finalidade), a.para_quem ? `Para quem: ${curta(a.para_quem)}` : ''],
    antes: [
      primeira('No computador', a.roda_no_computador, 'nada roda sozinho.'),
      primeira('Na internet', a.sai_pela_rede, 'nada foi identificado.'),
    ],
    seguranca: [
      `Auditoria da IA: ${a.veredito_seguranca}.`,
      `${riscos ? contar(riscos, 'risco crítico ou grave', 'riscos críticos ou graves') : 'Nenhum risco crítico ou grave'} e ${atencao ? contar(atencao, 'ponto de atenção', 'pontos de atenção') : 'nenhum ponto de atenção'}.`,
    ],
    teste: t
      ? [t.completo ? `Teste prático de ${t.titulo}: 2 rodadas sem o item e 2 com ele.` : 'O teste prático não terminou.']
      : ['O app leu os arquivos, mas não fez o teste prático.', ...(bloqueios.length ? [`Motivo: ${curta(bloqueios[0])}`] : [])],
    numeros: t && t.completo
      ? [`Custo de uma rodada: ${dolar(t.custoMedianoA)} sem o item e ${dolar(t.custoMedianoB)} com ele.`]
      : [`A auditoria usou ${dolar(a.custo_auditoria)}. Sem teste prático, não há comparação.`],
    notas: [`${r.veredito.veredito}${r.veredito.nota ? `, nota ${r.veredito.nota} de 5` : ', sem nota'}.`, curta(r.veredito.regra)],
    limites: [
      faltou ? `Atenção: ${contar(faltou, 'ponto ficou', 'pontos ficaram')} sem análise.` : 'Os arquivos importantes foram lidos, mas a análise pode errar.',
      'O resultado vale só para a versão analisada.',
    ],
  };
}

// O que faz e a consequência, em duas frases curtas.
const comConsequencia = (x) => [x.o_que_faz, x.por_que_importa].filter(Boolean).map((t) => curta(t)).join(' ');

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
  (sugeridos.length ? sugeridos.map((t) => String(t).trim()) : atencao.map(comConsequencia)).forEach((t) => outros.push({ nivel: 'alerta', texto: t }));

  // Repetidos saem; os obrigatórios aparecem todos, mesmo que passem do máximo.
  const unicos = (lista) => lista.filter((x, i) => lista.findIndex((y) => y.texto === x.texto) === i);
  const fixos = unicos(obrigatorios);
  const demais = unicos(outros).filter((x) => !fixos.some((y) => y.texto === x.texto));
  const riscos = [...fixos, ...demais.slice(0, Math.max(0, MAXIMO - fixos.length))];
  const mostradosDeAtencao = riscos.length - fixos.length;
  return {
    significado: SIGNIFICADO[r.veredito.veredito] || '',
    frase: curta(a.resumo_frase || a.o_que_e),
    riscos,
    maisAtencao: Math.max(0, atencao.length - mostradosDeAtencao),
    secoes: resumirSecoes(r),
    contas: (a.contas_e_chaves || []).map((t) => curta(t)),
  };
}

module.exports = { montarResumo, curta, SIGNIFICADO };
