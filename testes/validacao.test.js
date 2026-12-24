'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { lerLink, lerNome, argumento, idValido } = require('../lib/validacao');
const { comandosGit } = require('../lib/download');

test('aceita links do GitHub, com ou sem pasta', () => {
  assert.deepStrictEqual(lerLink('https://github.com/blader/napkin'), { dono: 'blader', repo: 'napkin', ref: '', pasta: '', sha: '' });
  assert.strictEqual(lerLink('https://github.com/blader/napkin.git/').repo, 'napkin');
  const r = lerLink('https://github.com/adobe/skills/tree/main/plugins/criativo');
  assert.deepStrictEqual([r.ref, r.pasta], ['main', 'plugins/criativo']);
});

test('recusa links perigosos ou de outros sites', () => {
  for (const ruim of [
    'http://github.com/a/b', 'https://gitlab.com/a/b', 'https://github.com.mau.com/a/b', 'https://user@github.com/a/b',
    'https://github.com/a', 'https://github.com/-a/b', 'https://github.com/a/-b', 'https://github.com/a/..',
    'https://github.com/a/b/tree/--upload-pack', 'https://github.com/a/b/tree/main/../..', 'https://github.com/a/b?x=1',
    'https://github.com/a/b/tree/main/.git', 'https://github.com/a/b c', 'file:///c:/x', 'ext::sh -c x', '', null, 5,
  ]) assert.strictEqual(lerLink(ruim), null, String(ruim));
});

test('nomes de busca', () => {
  assert.strictEqual(lerNome('  eleven   labs '), 'eleven labs');
  assert.strictEqual(lerNome('-rf'), null);
  assert.strictEqual(lerNome('a&b'), null);
  assert.strictEqual(lerNome('x'.repeat(61)), null);
});

test('argumentos nunca começam com "-" e ids são validados', () => {
  assert.throws(() => argumento('--upload-pack=x'));
  assert.throws(() => argumento('a\nb'));
  assert.strictEqual(argumento('main'), 'main');
  assert.ok(idValido('20261224-0a1b2c3d4e'));
  for (const ruim of ['..', '../..', 'C:\\x', '-abcdefgh', 'curto']) assert.ok(!idValido(ruim), ruim);
});

test('comandos do git usam as proteções e "--" antes do endereço', () => {
  const origem = { dono: 'blader', repo: 'napkin', ref: '', sha: '' };
  const [clone] = comandosGit(origem, 'C:\\destino com espaço', 'C:\\vazia');
  for (const p of ['core.hooksPath=C:\\vazia', 'core.symlinks=false', 'protocol.file.allow=never', '--depth', '--no-tags', '--single-branch']) {
    assert.ok(clone.includes(p), p);
  }
  assert.ok(!clone.some((a) => a.includes('submodules') && !a.startsWith('--no-')));
  assert.strictEqual(clone[clone.indexOf('--') + 1], 'https://github.com/blader/napkin.git');
  const comSha = comandosGit({ ...origem, sha: 'b'.repeat(40) }, 'C:\\d', 'C:\\vazia');
  assert.ok(comSha[1].includes('fetch') && comSha[1].includes('b'.repeat(40)));
  assert.throws(() => comandosGit({ ...origem, ref: '-x' }, 'C:\\d', 'C:\\v'));
  assert.throws(() => comandosGit({ ...origem, sha: 'HEAD' }, 'C:\\d', 'C:\\v'));
});
