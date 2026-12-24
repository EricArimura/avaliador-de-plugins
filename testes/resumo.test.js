'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { montarResumo, curta } = require('../lib/resumo');

const base = (extra = {}, auditoria = {}) => ({
  veredito: { veredito: 'Não testado na prática' }, incompleto: [], verificacoes: { achados: [] },
  auditoria: { o_que_e: 'Uma skill de teste para anotar coisas. Segunda frase.', achados: [], contas_e_chaves: [], veredito_seguranca: 'Seguro', ...auditoria },
  ...extra,
});
const textos = (r) => montarResumo(r).riscos.map((x) => x.texto);

test('a IA não consegue tirar um risco crítico ou grave do resumo', () => {
  const fixas = ['critico', 'grave'].map((nivel) => ({ nivel, explicacao: `Risco ${nivel} do app encontrado.` }));
  const criticos = [1, 2, 3, 4, 5].map((n) => ({ nivel: 'critico', o_que_faz: `Achado crítico número ${n} da auditoria.` }));
  const t = textos(base({ verificacoes: { achados: fixas }, incompleto: ['x'] }, { achados: criticos, resumo_riscos: ['Está tudo bem com este item, pode instalar.'] }));
  assert.strictEqual(t.length, 8, 'todos os obrigatórios aparecem, mesmo passando do máximo');
  assert.ok(t[0].includes('Risco critico') && t.some((x) => x.includes('grave')) && t.some((x) => x.includes('não cobriu tudo')));
  assert.ok(!t.some((x) => x.includes('tudo bem')));
});

test('relatório antigo, sem os campos novos, também tem resumo', () => {
  const atencao = [1, 2, 3, 4, 5, 6].map((n) => ({ nivel: 'atencao', o_que_faz: `Ponto de atenção número ${n}. Texto longo.` }));
  const r = montarResumo(base({}, { achados: atencao }));
  assert.strictEqual(r.frase, 'Uma skill de teste para anotar coisas.');
  assert.strictEqual(r.riscos.length, 4);
  assert.strictEqual(r.maisAtencao, 2);
  const [um] = textos(base({}, { achados: [{ nivel: 'atencao', o_que_faz: 'Lê todas as suas páginas.', por_que_importa: 'Pode expor dados do trabalho.' }] }));
  assert.strictEqual(um, 'Lê todas as suas páginas. Pode expor dados do trabalho.');
});

test('avisa quando a IA resumiu menos riscos do que achou', () => {
  const atencao = [1, 2, 3].map((n) => ({ nivel: 'atencao', o_que_faz: `Ponto ${n}` }));
  assert.strictEqual(montarResumo(base({}, { achados: atencao, resumo_riscos: ['Um risco só.'] })).maisAtencao, 2);
});

test('usa a primeira frase, sem cortar no meio', () => {
  const longa = `${'palavra '.repeat(100)}fim.`;
  assert.strictEqual(curta(longa), longa, 'uma frase longa aparece inteira');
  assert.strictEqual(curta('Usa o arquivo build.md para agir. Outra.'), 'Usa o arquivo build.md para agir.');
});

test('cada seção tem o próprio resumo e não esconde o que ficou de fora', () => {
  const r = base({ incompleto: ['a', 'b'], bloqueios: ['Exige conta.'] }, {
    achados: [{ nivel: 'critico', o_que_faz: 'x' }, { nivel: 'atencao', o_que_faz: 'y' }],
    roda_no_computador: ['Um script de início.', 'Outro.'], sai_pela_rede: [],
  });
  const { secoes } = montarResumo(r);
  for (const [nome, linhas] of Object.entries(secoes)) assert.ok(linhas.some((l) => l) || nome === 'oQueE', nome);
  assert.match(secoes.antes[0], /Um script de início\. \(e mais 1 item\)/);
  assert.match(secoes.seguranca[1], /1 risco crítico ou grave e 1 ponto de atenção/);
  assert.match(secoes.teste[1], /Exige conta/);
  assert.match(secoes.limites[0], /2 pontos ficaram sem análise/);
});
