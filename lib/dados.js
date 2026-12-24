'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { idValido } = require('./validacao');
const { decidir: aplicarRegras } = require('./veredito');
const { nivelMaximo } = require('./verificacoes');
const { medir, apagarSemSeguir, dentroDe } = require('./arquivos');

const DECISOES = ['sim', 'nao', 'talvez'];
const TIPOS = ['copias', 'testes'];

// O mesmo plugin ou skill, mesmo que tenha sido avaliado várias vezes.
function chaveDoItem(r) {
  const { dono, repo, pasta = '' } = r.origem;
  return [dono, repo, [pasta, r.item.pasta].filter(Boolean).join('/'), r.item.nome].join('|').toLowerCase();
}

/*
 * Cada item aparece uma vez só, na aba da decisão mais recente. Uma avaliação mais nova,
 * ainda sem decisão, aparece também em "Aguardando". As antigas ficam em "anteriores".
 */
function visiveis(relatorios) {
  const grupos = new Map();
  for (const r of relatorios) grupos.set(chaveDoItem(r), [...(grupos.get(chaveDoItem(r)) || []), r]);
  const saida = [];
  for (const grupo of grupos.values()) {
    const maisNovo = (lista, quando) => lista.reduce((a, b) => (!a || quando(b) > quando(a) ? b : a), null);
    const decidido = maisNovo(grupo.filter((r) => r.decisao), (r) => String(r.decididoEm || r.criadoEm));
    const espera = maisNovo(grupo.filter((r) => !r.decisao && (!decidido || String(r.criadoEm) > String(decidido.criadoEm))), (r) => String(r.criadoEm));
    const mostrados = [espera, decidido].filter(Boolean);
    const anteriores = grupo.filter((r) => !mostrados.includes(r)).map((r) => r.id);
    mostrados.forEach((r, i) => saida.push({ ...r, anteriores: i === 0 ? anteriores : [] }));
  }
  return saida.sort((a, b) => String(b.criadoEm).localeCompare(String(a.criadoEm)));
}

function criarDados(raiz) {
  const pasta = (nome) => {
    const p = path.join(raiz, nome);
    fs.mkdirSync(p, { recursive: true });
    return p;
  };
  const novoId = () => `${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(5).toString('hex')}`;

  const caminho = (tipo, id) => {
    if (!TIPOS.includes(tipo) || !idValido(id)) throw new Error('Identificador inválido.');
    return path.join(pasta(tipo), id);
  };

  const arquivoRelatorio = (id) => {
    if (!idValido(id)) throw new Error('Identificador inválido.');
    return path.join(pasta('relatorios'), `${id}.json`);
  };

  // Relatórios salvos antes das verificações fixas nunca aparecem como seguros.
  const normalizar = (r) => {
    if (r && r.auditoria && !r.verificacoes) {
      r.incompleto = ['Este relatório foi feito por uma versão antiga do app, sem as verificações fixas. Reavalie.'];
      r.veredito = aplicarRegras(r.auditoria, null, { fixas: nivelMaximo(r.verificacoes), faltou: r.incompleto });
    }
    return r;
  };

  const ler = (id) => {
    try { return normalizar(JSON.parse(fs.readFileSync(arquivoRelatorio(id), 'utf8'))); } catch { return null; }
  };

  const salvar = (relatorio) => {
    const destino = arquivoRelatorio(relatorio.id);
    const temporario = `${destino}.tmp`;
    fs.writeFileSync(temporario, JSON.stringify(relatorio, null, 2));
    fs.renameSync(temporario, destino);
    return relatorio;
  };

  const tamanhoCopia = (id) => {
    let bytes = 0;
    let existe = false;
    for (const tipo of TIPOS) {
      const p = caminho(tipo, id);
      if (fs.existsSync(p)) {
        existe = true;
        bytes += medir(p).bytes;
      }
    }
    return { existe, bytes };
  };

  const listar = () => fs.readdirSync(pasta('relatorios'))
    .filter((n) => n.endsWith('.json'))
    .map((n) => ler(n.slice(0, -5)))
    .filter(Boolean)
    .sort((a, b) => String(b.criadoEm).localeCompare(String(a.criadoEm)));

  const decidir = (id, decisao) => {
    if (decisao !== null && !DECISOES.includes(decisao)) throw new Error('Escolha inválida.');
    const r = ler(id);
    if (!r) throw new Error('Relatório não encontrado.');
    r.decisao = decisao;
    r.decididoEm = new Date().toISOString();
    return salvar(r);
  };

  // Apaga as cópias de um id. O relatório e a escolha continuam guardados.
  const apagarCopias = (id) => {
    for (const tipo of TIPOS) {
      const alvo = caminho(tipo, id);
      let info;
      try { info = fs.lstatSync(alvo); } catch { continue; }
      if (info.isSymbolicLink() || !info.isDirectory()) throw new Error('A pasta é um atalho ou não é uma pasta. Nada foi apagado.');
      const base = fs.realpathSync(pasta(tipo));
      if (!dentroDe(base, fs.realpathSync(alvo))) throw new Error('A pasta está fora do lugar esperado. Nada foi apagado.');
      apagarSemSeguir(alvo);
    }
    const r = ler(id);
    if (r) {
      r.copiaApagada = new Date().toISOString();
      salvar(r);
    }
  };

  const listarVisiveis = () => visiveis(listar());
  // O id e as avaliações antigas do mesmo item, que não aparecem mais na tela.
  const comAnteriores = (id) => [id, ...((listarVisiveis().find((r) => r.id === id) || {}).anteriores || [])];
  const tamanhoComAnteriores = (id) => comAnteriores(id).map(tamanhoCopia)
    .reduce((s, c) => ({ existe: s.existe || c.existe, bytes: s.bytes + c.bytes }), { existe: false, bytes: 0 });

  return { listarVisiveis, comAnteriores, tamanhoComAnteriores, raiz, pasta, novoId, caminho, ler, salvar, listar, decidir, apagarCopias, tamanhoCopia };
}

module.exports = { visiveis, criarDados, DECISOES };
