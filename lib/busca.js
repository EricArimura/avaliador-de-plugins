'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { lerLink, parteSegura, caminhoSeguro, shaValido } = require('./validacao');

const CATALOGO_REPO = { dono: 'anthropics', repo: 'claude-plugins-official' };
const CATALOGO_LOCAL = path.join(os.homedir(), '.claude', 'plugins', 'marketplaces', 'claude-plugins-official', '.claude-plugin', 'marketplace.json');
const CATALOGO_REMOTO = 'https://raw.githubusercontent.com/anthropics/claude-plugins-official/main/.claude-plugin/marketplace.json';

// "url" do catálogo pode ser um endereço completo ou só "dono/repo".
function repoDaUrl(url) {
  if (typeof url !== 'string') return null;
  const completo = /^[\w-]+\/[\w.-]+$/.test(url) ? `https://github.com/${url}` : url;
  const r = lerLink(completo.replace(/\/$/, '').replace(/\.git$/, ''));
  return r && !r.pasta && !r.ref ? { dono: r.dono, repo: r.repo } : null;
}

// Converte o campo "source" do catálogo. Devolve null quando o app não sabe baixar.
function lerOrigem(source) {
  if (typeof source === 'string') {
    const pasta = source.replace(/^\.\//, '').replace(/\/$/, '');
    if (!source.startsWith('./') || !caminhoSeguro(pasta)) return null;
    return { ...CATALOGO_REPO, ref: '', sha: '', pasta };
  }
  if (!source || typeof source !== 'object') return null;
  if (source.source !== 'url' && source.source !== 'git-subdir') return null;
  const repo = repoDaUrl(source.url);
  if (!repo) return null;
  const pasta = source.source === 'git-subdir' ? String(source.path || '').replace(/^\.\//, '').replace(/\/$/, '') : '';
  const ref = typeof source.ref === 'string' && parteSegura(source.ref) ? source.ref : '';
  const sha = shaValido(source.sha) ? source.sha : '';
  if (!caminhoSeguro(pasta)) return null;
  return { ...repo, ref, sha, pasta };
}

function filtrarCatalogo(catalogo, nome, limite = 5) {
  const alvo = nome.toLowerCase();
  const pontos = (p) => {
    const n = String(p.name || '').toLowerCase();
    if (n === alvo) return 4;
    if (n.startsWith(alvo)) return 3;
    if (n.includes(alvo.replace(/ /g, '-'))) return 2;
    const palavra = new RegExp(`(^|[^\\p{L}\\p{N}])${alvo.replace(/[.]/g, '\\.')}([^\\p{L}\\p{N}]|$)`, 'u');
    return palavra.test(String(p.description || '').toLowerCase()) ? 1 : 0;
  };
  return (catalogo.plugins || [])
    .map((p) => ({ p, n: pontos(p) }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n || String(a.p.name).localeCompare(String(b.p.name)))
    .slice(0, limite)
    .map((x) => x.p);
}

async function pedirJson(url, buscar) {
  const resposta = await buscar(url, {
    headers: { 'User-Agent': 'avaliador-de-plugins', Accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(20000),
  });
  if (!resposta.ok) {
    const limite = resposta.status === 403 || resposta.status === 429;
    throw new Error(limite ? 'O GitHub limitou as buscas por agora. Espere alguns minutos.' : `O GitHub respondeu com o erro ${resposta.status}.`);
  }
  return resposta.json();
}

async function carregarCatalogo(buscar, arquivo = CATALOGO_LOCAL) {
  try {
    return JSON.parse(fs.readFileSync(arquivo, 'utf8'));
  } catch {
    return pedirJson(CATALOGO_REMOTO, buscar);
  }
}

function dadosDoRepo(r) {
  return r ? {
    estrelas: r.stargazers_count,
    arquivado: Boolean(r.archived),
    licenca: (r.license && (r.license.spdx_id !== 'NOASSERTION' ? r.license.spdx_id : r.license.name)) || 'não informada',
    atualizado: r.pushed_at || '',
  } : { estrelas: null, arquivado: null, licenca: 'não consultada', atualizado: '' };
}

async function buscarPorNome(nome, { buscar = fetch, arquivoCatalogo } = {}) {
  const avisos = [];
  const candidatos = [];
  const vistos = new Map();
  const consultarRepo = async (dono, repo) => {
    const chave = `${dono}/${repo}`.toLowerCase();
    if (!vistos.has(chave)) vistos.set(chave, await pedirJson(`https://api.github.com/repos/${dono}/${repo}`, buscar).catch(() => null));
    return vistos.get(chave);
  };

  try {
    const catalogo = await carregarCatalogo(buscar, arquivoCatalogo);
    for (const p of filtrarCatalogo(catalogo, nome)) {
      const origem = lerOrigem(p.source);
      if (!origem) {
        avisos.push(`"${String(p.name)}" está no catálogo oficial, mas o app não sabe baixar esse tipo de origem.`);
        continue;
      }
      candidatos.push({
        nome: String(p.name),
        descricao: String(p.description || ''),
        catalogo: true,
        ...origem,
        ...dadosDoRepo(await consultarRepo(origem.dono, origem.repo)),
      });
    }
  } catch (e) {
    avisos.push('Não foi possível ler o catálogo oficial: ' + e.message);
  }

  try {
    const q = encodeURIComponent(`${nome} claude in:name,description,topics`);
    const resposta = await pedirJson(`https://api.github.com/search/repositories?q=${q}&per_page=6`, buscar);
    for (const r of resposta.items || []) {
      const repo = repoDaUrl(r.html_url);
      if (!repo) continue;
      // O mesmo repositório já apareceu com o selo do catálogo oficial.
      const mesmo = (c) => c.dono.toLowerCase() === repo.dono.toLowerCase() && c.repo.toLowerCase() === repo.repo.toLowerCase();
      if (candidatos.some((c) => c.catalogo && mesmo(c))) continue;
      candidatos.push({
        nome: r.name, descricao: r.description || '', catalogo: false, ...repo, ref: '', sha: '', pasta: '', ...dadosDoRepo(r),
      });
    }
  } catch (e) {
    avisos.push('A busca no GitHub falhou: ' + e.message);
  }
  return { candidatos, avisos };
}

// Como o plugin está hoje no catálogo oficial. Devolve null quando não dá para saber.
async function entradaAtual(nome, { buscar = fetch } = {}) {
  try {
    const catalogo = await pedirJson(CATALOGO_REMOTO, buscar);
    const p = (catalogo.plugins || []).find((x) => x && x.name === nome);
    return p ? lerOrigem(p.source) : null;
  } catch { return null; }
}

module.exports = { entradaAtual, lerOrigem, repoDaUrl, filtrarCatalogo, buscarPorNome };
