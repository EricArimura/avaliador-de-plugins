'use strict';
const fs = require('node:fs');
const path = require('node:path');
const config = require('./config');
const { rodar, localizar, ambienteLimpo } = require('./processos');
const { argumento, parteSegura, shaValido, caminhoSeguro } = require('./validacao');
const { percorrer, medir, apagarSemSeguir } = require('./arquivos');

function opcoesGit(pastaHooks) {
  return [
    '-c', `core.hooksPath=${pastaHooks}`,
    '-c', 'core.symlinks=false',
    '-c', 'core.longpaths=true',
    '-c', 'protocol.file.allow=never',
  ];
}

// Monta a lista de comandos do git. Com "sha", busca exatamente aquele commit.
function comandosGit({ dono, repo, ref, sha }, destino, pastaHooks) {
  if (!parteSegura(dono) || !parteSegura(repo) || (ref && !parteSegura(ref)) || (sha && !shaValido(sha))) {
    throw new Error('Endereço do repositório inválido.');
  }
  const base = opcoesGit(pastaHooks);
  const url = `https://github.com/${dono}/${repo}.git`;
  argumento(destino);
  if (sha) {
    return [
      [...base, 'init', '--quiet', '--', destino],
      [...base, '-C', destino, 'fetch', '--quiet', '--depth', '1', '--no-tags', '--no-recurse-submodules', '--', url, sha],
      [...base, '-C', destino, 'checkout', '--quiet', '--detach', 'FETCH_HEAD', '--'],
    ];
  }
  const ramo = ref ? ['--branch', argumento(ref)] : [];
  return [[...base, 'clone', '--quiet', '--depth', '1', '--no-tags', '--single-branch', ...ramo, '--', url, destino]];
}

async function git(args, { sinal, vigiar } = {}) {
  const programa = localizar('git');
  if (!programa) throw new Error('O programa git não foi encontrado. Instale o Git for Windows.');
  const env = ambienteLimpo({
    GIT_TERMINAL_PROMPT: '0', GIT_LFS_SKIP_SMUDGE: '1', GCM_INTERACTIVE: 'never',
    GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null',
  });
  const r = await rodar(programa, args, { env, sinal, vigiar, tempoMs: config.TEMPO_GIT });
  if (r.motivo === 'cancelado') throw new Error('Cancelado.');
  if (r.motivo === 'tempo') throw new Error('O download passou do tempo máximo.');
  if (r.motivo === 'tamanho') throw new Error('O repositório é grande demais para o app.');
  if (r.codigo !== 0) throw new Error('O git não conseguiu baixar. ' + r.stderr.trim().slice(0, 300));
  return r.stdout.trim();
}

async function baixar(origem, destino, pastaHooks, { sinal } = {}) {
  fs.mkdirSync(pastaHooks, { recursive: true });
  let ultima = 0;
  const vigiar = () => {
    if (Date.now() - ultima < 2000) return null;
    ultima = Date.now();
    const m = medir(destino);
    return m.bytes > config.LIMITE_DOWNLOAD || m.arquivos > config.LIMITE_ARQUIVOS ? 'tamanho' : null;
  };
  for (const args of comandosGit(origem, destino, pastaHooks)) await git(args, { sinal, vigiar });
  const commit = await git([...opcoesGit(pastaHooks), '-C', destino, 'rev-parse', 'HEAD'], { sinal });
  apagarSemSeguir(path.join(destino, '.git'));
  const m = medir(destino);
  if (m.bytes > config.LIMITE_DOWNLOAD || m.arquivos > config.LIMITE_ARQUIVOS) {
    throw new Error('O repositório é grande demais para o app.');
  }
  return { commit, bytes: m.bytes };
}

function lerJson(arquivo) {
  try {
    if (!fs.lstatSync(arquivo).isFile()) return null;
    return JSON.parse(fs.readFileSync(arquivo, 'utf8').replace(/^\uFEFF/, ''));
  } catch { return null; }
}

function descricaoDaSkill(arquivo) {
  try {
    const texto = fs.readFileSync(arquivo, 'utf8').slice(0, 4000);
    const campo = (n) => {
      const m = new RegExp(`^${n}:[ \\t]*(.*)$`, 'm').exec(texto);
      if (!m) return '';
      let valor = m[1].trim();
      // Texto em várias linhas ("|" ou ">"): junta as linhas recuadas seguintes.
      if (/^[|>][+-]?$/.test(valor)) {
        const bloco = /^(?:\r?\n[ \t]+.*)+/.exec(texto.slice(m.index + m[0].length).replace(/^\r/, ''));
        valor = bloco ? bloco[0].trim().replace(/\s+/g, ' ') : '';
      }
      return valor.replace(/^["']|["']$/g, '').slice(0, 600);
    };
    return { nome: campo('name'), descricao: campo('description') };
  } catch { return { nome: '', descricao: '' }; }
}

// Encontra os plugins e skills que existem dentro da pasta baixada.
function listarItens(raiz, nomePadrao = 'skill') {
  const manifestos = new Set();
  const skills = new Set();
  percorrer(raiz, (rel) => {
    const partes = rel.split('/');
    const arquivo = partes.pop();
    if (arquivo === 'plugin.json' && partes.at(-1) === '.claude-plugin') manifestos.add(partes.slice(0, -1).join('/'));
    if (arquivo === 'SKILL.md' && !partes.some((p) => p.startsWith('.') && p !== '.claude')) skills.add(partes.join('/'));
  });

  const plugins = new Map();
  const marketplace = lerJson(path.join(raiz, '.claude-plugin', 'marketplace.json'));
  for (const p of (marketplace && Array.isArray(marketplace.plugins) ? marketplace.plugins : [])) {
    if (!p || typeof p.source !== 'string' || !p.source.startsWith('.')) continue;
    const pasta = p.source.replace(/^\.\/?/, '').replace(/\/$/, '');
    if (!caminhoSeguro(pasta) || !fs.existsSync(path.join(raiz, pasta))) continue;
    plugins.set(`${p.name}|${pasta}`, { tipo: 'plugin', nome: String(p.name), pasta, descricao: String(p.description || '') });
  }
  const pastasListadas = new Set([...plugins.values()].map((p) => p.pasta));
  for (const pasta of manifestos) {
    if (pastasListadas.has(pasta) || !caminhoSeguro(pasta)) continue;
    const m = lerJson(path.join(raiz, pasta, '.claude-plugin', 'plugin.json')) || {};
    // Um manifesto repetido (mesmo nome já listado no marketplace) não vira outro item.
    if ([...plugins.values()].some((p) => p.nome === m.name)) continue;
    plugins.set(`${m.name}|${pasta}`, { tipo: 'plugin', nome: String(m.name || pasta.split('/').pop() || nomePadrao), pasta, descricao: String(m.description || '') });
  }

  const itens = [...plugins.values()];
  const dentroDePlugin = (s) => itens.some((p) => p.pasta === '' || s === p.pasta || s.startsWith(p.pasta + '/'));
  for (const pasta of [...skills].sort()) {
    if (dentroDePlugin(pasta) || !caminhoSeguro(pasta.replace(/^\.claude\//, ''))) continue;
    const info = descricaoDaSkill(path.join(raiz, pasta, 'SKILL.md'));
    itens.push({ tipo: 'skill', nome: info.nome || pasta.split('/').pop() || nomePadrao, pasta, descricao: info.descricao });
  }
  return itens.slice(0, 200).map((item, indice) => ({ indice, ...item }));
}

// Nome do marketplace do próprio repositório, só se ele listar o plugin apontando para a pasta analisada.
function lerMarketplace(raiz, nomePlugin, pasta = '') {
  const m = lerJson(path.join(raiz, '.claude-plugin', 'marketplace.json'));
  if (!m || typeof m.name !== 'string' || !Array.isArray(m.plugins)) return null;
  const mesma = (s) => typeof s === 'string' && s.startsWith('.') && s.replace(/^\.\/?/, '').replace(/\/$/, '') === pasta;
  return m.plugins.some((p) => p && p.name === nomePlugin && mesma(p.source)) ? m.name : null;
}

module.exports = { comandosGit, baixar, listarItens, lerMarketplace };
