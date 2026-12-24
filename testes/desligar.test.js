'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { criarServidor } = require('../servidor');
const config = require('../lib/config');

test('desligar exige token, confirma se há trabalho e o tempo ocioso respeita o trabalho', async (t) => {
  let estado = 'rodando';
  let desligou = 0;
  const servidor = criarServidor({
    pastaDados: fs.mkdtempSync(path.join(os.tmpdir(), 'desligar-')), porta: 0, token: 'segredo', programas: {},
    trabalhos: { estado: () => ({ estado }), cancelar: () => null }, aoDesligar: () => { desligou++; },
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
  await new Promise((r) => setTimeout(r, 300));
  assert.strictEqual(desligou, 1);
});
