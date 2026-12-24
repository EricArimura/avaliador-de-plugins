'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { criarServidor } = require('../servidor');
const { versaoDoCodigo } = require('../lib/versao');
const config = require('../lib/config');

test('a versão muda quando o código muda', () => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'versao-'));
  for (const p of ['lib', 'publico']) fs.mkdirSync(path.join(raiz, p));
  for (const a of ['servidor.js', 'lib/a.js', 'publico/app.js']) fs.writeFileSync(path.join(raiz, a), 'um');
  const antes = versaoDoCodigo(raiz);
  assert.strictEqual(versaoDoCodigo(raiz), antes);
  fs.writeFileSync(path.join(raiz, 'publico/app.js'), 'dois');
  assert.notStrictEqual(versaoDoCodigo(raiz), antes);
});

test('a página informa a versão, e a troca desliga na hora, mas nunca no meio de uma avaliação', async (t) => {
  let estado = 'rodando';
  let desligou = 0;
  const servidor = criarServidor({
    pastaDados: fs.mkdtempSync(path.join(os.tmpdir(), 'troca-')), porta: 0, token: 'segredo', programas: {},
    trabalhos: { estado: () => ({ estado }), cancelar: () => null }, aoDesligar: () => { desligou++; },
  });
  const url = `http://127.0.0.1:${await servidor.listenLocal()}`;
  t.after(() => servidor.close());
  const pagina = await (await fetch(url)).text();
  assert.ok(pagina.includes(`name="versao" content="${versaoDoCodigo(config.RAIZ)}"`));
  const trocar = () => fetch(`${url}/api/desligar`, { method: 'POST', headers: { Origin: url, 'X-Token': 'segredo' }, body: '{"agora":true}' });
  assert.strictEqual((await trocar()).status, 409);
  estado = 'pronto';
  assert.deepStrictEqual(await (await trocar()).json(), { esperaMs: 0 });
  await new Promise((r) => setTimeout(r, 50));
  assert.strictEqual(desligou, 1);
});
