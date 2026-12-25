'use strict';
// "Continuar a leitura": retoma uma análise incompleta sem repetir o que já foi lido.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
process.env.AVALIADOR_DADOS = process.env.AVALIADOR_DADOS || fs.mkdtempSync(path.join(os.tmpdir(), 'continuar-padrao-'));
const { criarDados } = require('../lib/dados');
const { criarTrabalhos } = require('../lib/trabalho');
const { criarCompleto } = require('../lib/completo');
const { definirExecutor } = require('../lib/claude');
const { executar } = require('../comando');
const { claudeSimulado, baixarSimulado, scanExemplo } = require('./simulador');

async function baixar(origem, destino) {
  const r = await baixarSimulado(origem, destino);
  fs.writeFileSync(path.join(destino, 'extra.md'), 'texto\n');
  return r;
}
const fim = async (s) => {
  for (let i = 0; i < 400 && s.estado().estado === 'rodando'; i++) await new Promise((r) => setTimeout(r, 10));
  return s.estado();
};

// Uma análise em que o Claude não leu nada.
async function incompleta(t, { scan = async () => scanExemplo() } = {}) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'continuar-'));
  const dados = criarDados(pasta);
  const servico = criarTrabalhos(dados, { baixar, scan });
  t.after(() => definirExecutor(null));
  definirExecutor(claudeSimulado({ ler: false }));
  servico.iniciarAnalise({ dono: 'a', repo: 'b', pasta: '' });
  const id = (await fim(servico)).relatorioId;
  return { pasta, dados, servico, id, completo: (r) => criarCompleto(dados, { versao: async () => '2.1.351', catalogoAtual: async () => null }).completo(r) };
}

test('continua de onde parou, soma o custo, guarda a escolha e completa o relatório', async (t) => {
  const { dados, servico, id, completo } = await incompleta(t);
  const antes = dados.ler(id);
  assert.strictEqual(antes.veredito.veredito, 'Análise incompleta');
  assert.deepStrictEqual((await completo(antes)).continuacao, { faltam: 2, limiteUSD: 1.5 });
  dados.decidir(id, 'talvez');
  assert.throws(() => servico.continuarLeitura(id, {}), /confirmação/);
  const pedidos = [];
  definirExecutor(claudeSimulado({ pedidos }));
  servico.continuarLeitura(id, { confirmado: true });
  assert.strictEqual((await fim(servico)).estado, 'pronto');
  const depois = dados.ler(id);
  assert.strictEqual(pedidos.length, 1);
  assert.match(pedidos[0].entrada, /continuar a auditoria[\s\S]*\nSKILL\.md\nextra\.md$/);
  assert.strictEqual(pedidos[0].args[pedidos[0].args.indexOf('--max-budget-usd') + 1], '1.5');
  assert.deepStrictEqual([depois.incompleto, depois.decisao, depois.veredito.veredito], [[], 'talvez', 'Não testado na prática']);
  assert.ok(depois.auditoria.custo_auditoria > antes.auditoria.custo_auditoria);
  assert.strictEqual((await completo(depois)).continuacao, null);
  assert.throws(() => servico.continuarLeitura(id, { confirmado: true }), /Não há leitura/);
});

test('outros motivos de análise incompleta não somem ao continuar', async (t) => {
  const { dados, servico, id } = await incompleta(t, { scan: async () => ({ erro: 'parou' }) });
  definirExecutor(claudeSimulado());
  servico.continuarLeitura(id, { confirmado: true });
  await fim(servico);
  assert.deepStrictEqual(dados.ler(id).incompleto, ['O SkillSpector não funcionou.']);
  assert.strictEqual(dados.ler(id).veredito.veredito, 'Análise incompleta');
});

test('recusa continuar se a cópia mudou ou foi apagada, sem chamar o Claude', async (t) => {
  const { dados, servico, id, completo } = await incompleta(t);
  definirExecutor(async () => assert.fail('não era para chamar o Claude'));
  fs.appendFileSync(path.join(dados.caminho('copias', id), 'extra.md'), 'mudou');
  assert.throws(() => servico.continuarLeitura(id, { confirmado: true }), /mudou/);
  dados.apagarCopias(id);
  assert.throws(() => servico.continuarLeitura(id, { confirmado: true }), /não existe mais/);
  assert.strictEqual((await completo(dados.ler(id))).continuacao, null);
});

test('se o Claude falhar, avisa e mantém o relatório incompleto', async (t) => {
  const { dados, servico, id } = await incompleta(t);
  const antes = dados.ler(id);
  definirExecutor(async () => ({ codigo: 1, stdout: '', stderr: 'sem conexão', motivo: null }));
  servico.continuarLeitura(id, { confirmado: true });
  const e = await fim(servico);
  assert.deepStrictEqual([e.estado, /sem conexão/.test(e.mensagem)], ['erro', true]);
  assert.deepStrictEqual(dados.ler(id).incompleto, antes.incompleto);
});

test('comando do plugin: avisa que dá para continuar e continua', async (t) => {
  const { pasta, dados, id } = await incompleta(t);
  const linhas = [];
  const opcoes = { pasta, intervalo: 10, versao: async () => '2.1.351', saida: (l) => linhas.push(l), erro: (l) => linhas.push(l), trabalhos: criarTrabalhos(dados) };
  assert.strictEqual(await executar(['resumo', id], opcoes), 0);
  assert.ok(linhas.includes(`Dá para continuar a leitura: faltam 2 arquivo(s), com teto de mais US$ 1,50. Comando: continuar ${id}`));
  definirExecutor(claudeSimulado());
  linhas.length = 0;
  assert.strictEqual(await executar(['continuar', id], opcoes), 0, linhas.join('\n'));
  assert.ok(!linhas.join('\n').includes('Dá para continuar'));
  assert.strictEqual(await executar(['continuar', '../x'], opcoes), 1);
});
