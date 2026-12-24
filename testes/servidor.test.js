'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { conferirPedido } = require('../lib/seguranca');
const { criarServidor } = require('../servidor');
const { criarDados } = require('../lib/dados');
const { criarTrabalhos } = require('../lib/trabalho');
const { definirExecutor } = require('../lib/claude');
const { claudeSimulado, baixarSimulado, scanExemplo } = require('./simulador');

test('confere Host, Origin e token', () => {
  const c = { porta: 4317, token: 'segredo' };
  const p = (metodo, caminho, cabecalhos) => conferirPedido({ metodo, caminho, cabecalhos }, c);
  const host = '127.0.0.1:4317';
  const origin = `http://${host}`;
  assert.strictEqual(p('GET', '/', { host }), null);
  assert.strictEqual(p('POST', '/api/x', { host, origin, 'x-token': 'segredo' }), null);
  assert.match(p('GET', '/', { host: 'mau.com:4317' }), /Host/);
  assert.match(p('GET', '/', {}), /Host/);
  assert.match(p('POST', '/api/x', { host, origin: 'http://mau.com', 'x-token': 'segredo' }), /Origem/);
  assert.match(p('POST', '/api/x', { host, 'x-token': 'segredo' }), /Origem/);
  assert.match(p('DELETE', '/api/x', { host, origin }), /Token/);
  assert.match(p('GET', '/api/x', { host, 'x-token': 'errado!' }), /Token/);
});

async function esperar(pedir) {
  for (let i = 0; i < 400; i++) {
    const { trabalho } = (await pedir('GET', '/api/estado')).corpo;
    if (trabalho.estado !== 'rodando') return trabalho;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('demorou demais');
}

test('fluxo completo com o claude simulado: avaliar, testar, escolher e apagar', async (t) => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'fluxo com espaço-'));
  const dados = criarDados(pasta);
  const trabalhos = criarTrabalhos(dados, { baixar: baixarSimulado, scan: async () => scanExemplo() });
  const pedidos = [];
  definirExecutor(claudeSimulado({ pedidos }));
  const servidor = criarServidor({ pastaDados: pasta, porta: 0, token: 'abc', trabalhos, programas: {} });
  const porta = await servidor.listenLocal();
  t.after(() => { definirExecutor(null); servidor.close(); });

  const pedir = (metodo, caminho, corpo, extra = {}) => new Promise((resolver, rejeitar) => {
    const r = http.request({
      host: '127.0.0.1', port: porta, method: metodo, path: caminho,
      headers: { 'x-token': 'abc', origin: `http://127.0.0.1:${porta}`, 'content-length': corpo ? Buffer.byteLength(JSON.stringify(corpo)) : 0, ...extra },
    }, (resposta) => {
      let texto = '';
      resposta.on('data', (d) => { texto += d; });
      resposta.on('end', () => resolver({ status: resposta.statusCode, cabecalhos: resposta.headers, texto, corpo: resposta.headers['content-type'].includes('json') ? JSON.parse(texto) : null }));
    });
    r.on('error', rejeitar);
    r.end(corpo ? JSON.stringify(corpo) : undefined);
  });

  const pagina = await pedir('GET', '/');
  assert.match(pagina.texto, /content="abc"/);
  assert.match(pagina.cabecalhos['content-security-policy'], /default-src 'none'/);
  assert.strictEqual((await pedir('GET', '/api/estado', null, { host: 'mau.com' })).status, 403);
  assert.strictEqual((await pedir('GET', '/../package.json')).status, 404);
  assert.strictEqual((await pedir('POST', '/api/avaliar', { link: 'x'.repeat(20000) })).status, 413);
  assert.strictEqual((await pedir('POST', '/api/avaliar', { link: 'https://evil.com/a/b' })).status, 400);

  assert.strictEqual((await pedir('POST', '/api/avaliar', { link: 'https://github.com/blader/napkin' })).status, 200);
  const analise = await esperar(pedir);
  assert.strictEqual(analise.estado, 'pronto', analise.mensagem);
  const id = analise.relatorioId;
  let r = (await pedir('GET', `/api/relatorios/${id}`)).corpo;
  assert.strictEqual(r.veredito.veredito, 'Não testado na prática');
  assert.strictEqual(r.instalacao.certo, true);

  assert.strictEqual((await pedir('POST', `/api/relatorios/${id}/teste`, {})).status, 400);
  assert.strictEqual((await pedir('POST', `/api/relatorios/${id}/teste`, { confirmado: true })).status, 200);
  const fim = await esperar(pedir);
  assert.strictEqual(fim.estado, 'pronto', fim.mensagem);
  r = (await pedir('GET', `/api/relatorios/${id}`)).corpo;
  assert.strictEqual(r.teste.completo, true);
  assert.deepStrictEqual(r.teste.rodadas.map((x) => x.rotulo), ['A1', 'B1', 'A2', 'B2']);
  // Os testes escondidos rodaram de verdade sobre o código escrito pelo simulador.
  assert.deepStrictEqual(r.teste.rodadas.map((x) => [x.testes.aprovados, x.testes.total]), [[4, 4], [4, 4], [4, 4], [4, 4]]);
  assert.deepStrictEqual(r.teste.rodadas.map((x) => x.acionado), [false, true, false, true]);
  assert.strictEqual(r.veredito.veredito, 'Manter');
  const rodadas = pedidos.filter((p) => p.args.includes('stream-json'));
  assert.strictEqual(rodadas.length, 4);
  assert.ok(rodadas.every((p) => p.envExtra.CLAUDE_CODE_DISABLE_AUTO_MEMORY === '1' && !p.args.includes('--plugin-dir')));
  const julgamento = pedidos.at(-1);
  assert.strictEqual(julgamento.args[julgamento.args.indexOf('--tools') + 1], '');
  assert.ok(!/rodadas|napkin|\bB1\b/.test(julgamento.entrada), 'o julgamento não sabe qual usou a skill');

  assert.strictEqual((await pedir('POST', `/api/relatorios/${id}/decisao`, { decisao: 'sim' })).corpo.decisao, 'sim');
  assert.strictEqual((await pedir('DELETE', `/api/relatorios/${id}/copia`, {})).status, 400);
  const apagado = (await pedir('DELETE', `/api/relatorios/${id}/copia`, { confirmado: true })).corpo;
  assert.deepStrictEqual([apagado.copia.existe, apagado.decisao], [false, 'sim']);
  assert.strictEqual((await pedir('GET', '/api/relatorios')).corpo.relatorios.length, 1);
});

test('cancelar interrompe o trabalho e não deixa cópia', async () => {
  const dados = criarDados(fs.mkdtempSync(path.join(os.tmpdir(), 'cancelar-')));
  const trabalhos = criarTrabalhos(dados, {
    baixar: async (o, destino, h, { sinal }) => {
      fs.mkdirSync(destino, { recursive: true });
      await new Promise((r) => sinal.addEventListener('abort', r));
      throw new Error('Cancelado.');
    },
  });
  trabalhos.iniciarAnalise({ dono: 'a', repo: 'b', pasta: '' });
  assert.throws(() => trabalhos.iniciarAnalise({ dono: 'a', repo: 'b', pasta: '' }), /andamento/);
  trabalhos.cancelar();
  await new Promise((r) => setTimeout(r, 100));
  assert.strictEqual(trabalhos.estado().estado, 'cancelado');
  assert.deepStrictEqual(fs.readdirSync(dados.pasta('copias')), []);
});

test('repositório com vários itens espera a escolha da pessoa', async (t) => {
  const dados = criarDados(fs.mkdtempSync(path.join(os.tmpdir(), 'itens-')));
  const trabalhos = criarTrabalhos(dados, {
    baixar: async (o, destino) => {
      for (const nome of ['um', 'dois']) {
        fs.mkdirSync(path.join(destino, 'skills', nome), { recursive: true });
        fs.writeFileSync(path.join(destino, 'skills', nome, 'SKILL.md'), `---\nname: ${nome}\n---\n`);
      }
      return { commit: 'b'.repeat(40) };
    },
    scan: async () => scanExemplo(),
  });
  definirExecutor(claudeSimulado());
  t.after(() => definirExecutor(null));
  trabalhos.iniciarAnalise({ dono: 'a', repo: 'b', pasta: '' });
  while (trabalhos.estado().estado === 'rodando') await new Promise((r) => setTimeout(r, 20));
  assert.deepStrictEqual(trabalhos.estado().itens.map((i) => i.nome), ['dois', 'um']);
  assert.throws(() => trabalhos.escolher(9), /inválido/);
  trabalhos.escolher(1);
  while (trabalhos.estado().estado === 'rodando') await new Promise((r) => setTimeout(r, 20));
  const relatorio = dados.ler(trabalhos.estado().relatorioId);
  assert.deepStrictEqual([relatorio.item.nome, relatorio.item.pasta], ['um', 'skills/um']);
});
