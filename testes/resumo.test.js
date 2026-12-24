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

test('textos ficam curtos', () => {
  assert.ok(curta('palavra '.repeat(100)).length <= 171);
  assert.strictEqual(curta('Usa o arquivo build.md para agir. Outra.'), 'Usa o arquivo build.md para agir.');
});
