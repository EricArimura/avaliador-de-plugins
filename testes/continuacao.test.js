'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { auditar } = require('../lib/auditoria');
const { definirExecutor } = require('../lib/claude');
const { porImportancia } = require('../lib/verificacoes');
const { auditoriaExemplo, scanExemplo } = require('./simulador');

const ARQUIVOS = ['SKILL.md', 'a.md', 'b.md'];
const novidade = (extra = {}) => ({
  achados: [], resumo_riscos: [], roda_no_computador: [], sai_pela_rede: [], le_e_escreve: [], contas_e_chaves: [],
  arquivos_nao_lidos: [], veredito_seguranca: 'Seguro', justificativa_veredito: 'Tudo lido.', ...extra,
});

// Cada passo: { le: arquivos lidos, resposta, custo, falha }.
async function rodar(passos, arquivos = ARQUIVOS) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'cont-'));
  for (const a of arquivos) fs.writeFileSync(path.join(pasta, a), 'texto\n');
  const pedidos = [];
  definirExecutor(async (pedido) => {
    const passo = passos[Math.min(pedidos.length, passos.length - 1)];
    pedidos.push(pedido);
    const linhas = passo.le.map((a, i) => JSON.stringify({ message: { content: [{ type: 'tool_use', id: `r${i}`, name: 'Read', input: { file_path: path.join(pasta, a) } }] } }));
    linhas.push(JSON.stringify({ type: 'result', subtype: passo.falha || 'success', is_error: Boolean(passo.falha), total_cost_usd: passo.custo ?? 0.2, structured_output: passo.resposta }));
    return { codigo: 0, stdout: linhas.join('\n'), stderr: '', motivo: null };
  });
  try {
    const r = await auditar({ pastaCopia: pasta, pastaNeutra: path.join(pasta, 'neutro'), item: { tipo: 'skill', nome: 'x' }, scan: scanExemplo(), relevantes: arquivos });
    return { ...r, pedidos };
  } finally { definirExecutor(null); }
}
const orcamento = (p) => Number(p.args[p.args.indexOf('--max-budget-usd') + 1]);

test('continua só com o que faltou, soma o custo e desconta do limite', async () => {
  const r = await rodar([{ le: ['SKILL.md'], resposta: auditoriaExemplo({ arquivos_nao_lidos: ['a.md'] }) }, { le: ['a.md', 'b.md'], resposta: novidade() }]);
  assert.deepStrictEqual(r.faltas, []);
  assert.deepStrictEqual(r.auditoria.arquivos_nao_lidos, []);
  assert.strictEqual(r.pedidos.length, 2);
  assert.match(r.pedidos[1].entrada, /\na\.md\nb\.md$/);
  assert.deepStrictEqual(r.pedidos.map(orcamento), [1.5, 1.3]);
  assert.strictEqual(r.auditoria.custo_auditoria, 0.4);
});

test('a continuação acrescenta riscos e nunca apaga nem suaviza', async () => {
  const critico = { nivel: 'critico', arquivo: 'SKILL.md', linha: 1, o_que_faz: 'x', por_que_importa: 'y', como_reduzir: '' };
  const outro = { ...critico, nivel: 'atencao', arquivo: 'a.md' };
  const r = await rodar([
    { le: ['SKILL.md'], resposta: auditoriaExemplo({ achados: [critico], veredito_seguranca: 'Não instalar', justificativa_veredito: 'Perigoso.' }) },
    { le: ['a.md', 'b.md'], resposta: novidade({ achados: [outro, critico] }) },
  ]);
  assert.deepStrictEqual(r.auditoria.achados, [critico, outro]);
  assert.deepStrictEqual([r.auditoria.veredito_seguranca, r.auditoria.justificativa_veredito], ['Não instalar', 'Perigoso.']);
  const pior = await rodar([{ le: ['SKILL.md'], resposta: auditoriaExemplo() }, { le: ['a.md', 'b.md'], resposta: novidade({ veredito_seguranca: 'Não instalar' }) }]);
  assert.strictEqual(pior.auditoria.veredito_seguranca, 'Não instalar');
});

test('não insiste para sempre, e cada arquivo conta uma vez só', async () => {
  const r = await rodar([{ le: ['SKILL.md'], resposta: auditoriaExemplo({ arquivos_nao_lidos: ['a.md', 'b.md'] }) }, { le: [], resposta: novidade({ arquivos_nao_lidos: ['a.md', 'b.md'] }) }]);
  assert.strictEqual(r.pedidos.length, 3);
  assert.deepStrictEqual(r.faltas, ['a.md (não foi lido)', 'b.md (não foi lido)']);
});

test('para quando o limite de custo acaba', async () => {
  const r = await rodar([{ le: ['SKILL.md'], custo: 1.45, resposta: auditoriaExemplo() }]);
  assert.strictEqual(r.pedidos.length, 1);
  assert.strictEqual(r.faltas.length, 2);
});

test('continuação que falha não conta como leitura, mas o custo entra', async () => {
  const r = await rodar([{ le: ['SKILL.md'], resposta: auditoriaExemplo() }, { le: ['a.md', 'b.md'], falha: 'error_max_budget_usd' }]);
  assert.strictEqual(r.pedidos.length, 2);
  assert.strictEqual(r.faltas.length, 2);
  assert.strictEqual(r.auditoria.custo_auditoria, 0.4);
});

test('muitos arquivos são divididos em leituras menores', async () => {
  const muitos = Array.from({ length: 60 }, (_, i) => `t${i}.md`);
  const r = await rodar([{ le: [], resposta: auditoriaExemplo() }, { le: muitos.slice(0, 25), resposta: novidade() }, { le: muitos.slice(25, 50), resposta: novidade() }, { le: muitos.slice(50), resposta: novidade() }], muitos);
  assert.strictEqual(r.pedidos.length, 4);
  assert.deepStrictEqual(r.faltas, []);
});

test('lê primeiro o que roda ou dá ordens; testes e exemplos por último, sem perder nenhum', () => {
  const lista = ['benchmarks/a.py', 'docs/b.md', 'examples/SKILL.md', 'hooks/c.js', 'notas.md', 'scripts/d.js', 'skills/x/SKILL.md', 'tests/hooks/e.js', '.claude-plugin/plugin.json'];
  assert.deepStrictEqual(porImportancia(lista), ['hooks/c.js', 'skills/x/SKILL.md', '.claude-plugin/plugin.json', 'scripts/d.js', 'notas.md', 'benchmarks/a.py', 'docs/b.md', 'examples/SKILL.md', 'tests/hooks/e.js']);
});

test('avisos com curinga ou nome solto apontam para arquivos e somem quando eles são lidos', async () => {
  const r = await rodar([
    { le: ['SKILL.md', 'a.md', 'b.md'], resposta: auditoriaExemplo({ arquivos_nao_lidos: ['*.md e outros manifestos'] }) },
    { le: ['SKILL.md', 'a.md', 'b.md'], resposta: novidade() },
  ]);
  assert.strictEqual(r.pedidos.length, 2);
  assert.deepStrictEqual(r.faltas, []);
});
