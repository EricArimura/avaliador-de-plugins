'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { lerOrigem, filtrarCatalogo, buscarPorNome } = require('../lib/busca');

test('source em texto aponta para o repositório oficial', () => {
  assert.deepStrictEqual(lerOrigem('./plugins/x'), { dono: 'anthropics', repo: 'claude-plugins-official', ref: '', sha: '', pasta: 'plugins/x' });
  assert.strictEqual(lerOrigem('./../x'), null);
  assert.strictEqual(lerOrigem('plugins/x'), null);
});

test('source do tipo url', () => {
  const r = lerOrigem({ source: 'url', url: 'https://github.com/dono/repo.git', sha: 'c'.repeat(40) });
  assert.deepStrictEqual(r, { dono: 'dono', repo: 'repo', ref: '', sha: 'c'.repeat(40), pasta: '' });
  assert.strictEqual(lerOrigem({ source: 'url', url: 'https://gitlab.com/a/b.git' }), null);
});

test('source do tipo git-subdir, também com "dono/repo"', () => {
  const r = lerOrigem({ source: 'git-subdir', url: 'adobe/skills', path: 'plugins/a', ref: 'v1.0.0', sha: 'd'.repeat(40) });
  assert.deepStrictEqual(r, { dono: 'adobe', repo: 'skills', ref: 'v1.0.0', sha: 'd'.repeat(40), pasta: 'plugins/a' });
});

test('origem do tipo "command" nunca é usada', () => {
  assert.strictEqual(lerOrigem({ source: 'command', command: 'apagar tudo' }), null);
});

test('busca no catálogo ordena o nome exato primeiro', () => {
  const catalogo = { plugins: [{ name: 'notion-extra' }, { name: 'notion' }, { name: 'outro', description: 'Integra com Notion.' }, { name: 'nada' }] };
  assert.deepStrictEqual(filtrarCatalogo(catalogo, 'Notion').map((p) => p.name), ['notion', 'notion-extra', 'outro']);
});

test('busca junta catálogo e GitHub, com selo', async () => {
  const arquivo = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cat-')), 'marketplace.json');
  fs.writeFileSync(arquivo, JSON.stringify({ plugins: [{ name: 'notion', source: { source: 'url', url: 'https://github.com/makenotion/plugin.git' } }] }));
  const buscar = async (url) => ({
    ok: true,
    json: async () => (url.includes('/search/')
      ? { items: [{ name: 'plugin', html_url: 'https://github.com/MakeNotion/plugin' }, { name: 'x', html_url: 'https://github.com/alguem/x', stargazers_count: 3, archived: true }] }
      : { stargazers_count: 500, license: { spdx_id: 'MIT' } }),
  });
  const { candidatos } = await buscarPorNome('notion', { buscar, arquivoCatalogo: arquivo });
  assert.deepStrictEqual(candidatos.map((c) => [c.dono, c.catalogo, c.estrelas, c.arquivado]), [['makenotion', true, 500, false], ['alguem', false, 3, true]]);
});
