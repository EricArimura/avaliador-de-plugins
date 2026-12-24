'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { criarServidor } = require('../servidor');
const config = require('../lib/config');
const { criarDados } = require('../lib/dados');

test('mudar a decisão nas abas não consulta o Claude nem a internet', async (t) => {
  const pastaDados = fs.mkdtempSync(path.join(os.tmpdir(), 'rapido-'));
  const nunca = () => { throw new Error('consulta desnecessária'); };
  const servidor = criarServidor({ pastaDados, porta: 0, token: 'segredo', programas: {}, versao: nunca, catalogoAtual: nunca });
  const url = `http://127.0.0.1:${await servidor.listenLocal()}`;
  t.after(() => servidor.close());
  criarDados(pastaDados).salvar({ id: 'relatorio-1', criadoEm: '2026-12-10', decisao: 'sim', origem: { dono: 'a', repo: 'b' }, item: { nome: 'x', pasta: '' } });
  const r = await fetch(`${url}/api/relatorios/relatorio-1/decisao`, {
    method: 'POST', headers: { Origin: url, 'X-Token': 'segredo' }, body: JSON.stringify({ decisao: 'nao', resumido: true }),
  });
  assert.deepStrictEqual(await r.json(), { decisao: 'nao' });
  assert.strictEqual(criarDados(pastaDados).ler('relatorio-1').decisao, 'nao');
});

test('desligar exige token, confirma se há trabalho e o tempo ocioso respeita o trabalho', async (t) => {
  let estado = 'rodando';
  let desligou = 0;
  const servidor = criarServidor({
    pastaDados: fs.mkdtempSync(path.join(os.tmpdir(), 'desligar-')), porta: 0, token: 'segredo', programas: {},
    trabalhos: { estado: () => ({ estado }), cancelar: () => null }, aoDesligar: () => { desligou++; }, tempoEspera: 150,
  });
  const url = `http://127.0.0.1:${await servidor.listenLocal()}`;
  t.after(() => servidor.close());
  const pedir = (token, corpo) => fetch(`${url}/api/desligar`, { method: 'POST', headers: { Origin: url, 'X-Token': token }, body: JSON.stringify(corpo) });
  const depois = Date.now() + config.TEMPO_OCIOSO + 60000;

  assert.strictEqual((await pedir('errado', {})).status, 403);
  assert.strictEqual((await pedir('segredo', {})).status, 409);
  assert.strictEqual(servidor.ocioso(depois), false);
  estado = 'pronto';
  assert.strictEqual(servidor.ocioso(), false);
  assert.strictEqual(servidor.ocioso(depois), true);
  assert.strictEqual((await pedir('segredo', {})).status, 200);
  const ligar = await fetch(`${url}/api/ligar`, { method: 'POST', headers: { Origin: url, 'X-Token': 'segredo' }, body: '{}' });
  assert.strictEqual(ligar.status, 200);
  await new Promise((r) => setTimeout(r, 300));
  assert.strictEqual(desligou, 0, '"Ligar de novo" cancela o desligamento');

  await pedir('segredo', {});
  await fetch(`${url}/app.js`).then((r) => r.text());
  await new Promise((r) => setTimeout(r, 300));
  assert.strictEqual(desligou, 0, 'abrir a página de novo também cancela');

  await pedir('segredo', {});
  await new Promise((r) => setTimeout(r, 300));
  assert.strictEqual(desligou, 1);
});
