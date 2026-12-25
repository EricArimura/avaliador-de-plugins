'use strict';
// Junta ao relatório salvo o que depende do momento: resumo, bloqueios, estimativa e instalação.
const path = require('node:path');
const { entradaAtual } = require('./busca');
const { versaoClaude } = require('./claude');
const { resumirPasta } = require('./arquivos');
const { motivosDeBloqueio, estimativa } = require('./testeAB');
const { montarPassos } = require('./instalacao');
const { montarResumo } = require('./resumo');
const { podeContinuar } = require('./trabalho');
const config = require('./config');

function criarCompleto(dados, { versao = versaoClaude, catalogoAtual = entradaAtual } = {}) {
  let versaoGuardada;
  const doCatalogo = new Map(); // consulta guardada por 5 minutos
  const consultarCatalogo = async (nome) => {
    const antes = doCatalogo.get(nome);
    if (antes && Date.now() - antes.quando < 300000) return antes.valor;
    const valor = await catalogoAtual(nome);
    if (valor) doCatalogo.set(nome, { valor, quando: Date.now() });
    return valor;
  };
  const esquecerCatalogo = (nome) => { doCatalogo.delete(nome); };
  const prepararVersao = async () => { if (versaoGuardada === undefined) versaoGuardada = await versao(); };

  const hashDaCopia = (r) => {
    try { return resumirPasta(path.join(dados.caminho('copias', r.id), r.origem.pasta || '', r.item.pasta || '')); } catch { return null; }
  };

  const completo = async (r) => {
    const bloqueio = motivosDeBloqueio(r);
    const copia = dados.tamanhoCopia(r.id);
    const plugin = r.item.tipo === 'plugin';
    if (plugin) await prepararVersao();
    const atual = plugin && r.origem.catalogo ? await consultarCatalogo(r.origem.nomeCatalogo) : null;
    const { leitura, ...visivel } = r; // a lista de leituras é só do motor
    return {
      ...visivel,
      copia: dados.tamanhoComAnteriores(r.id), // inclui as avaliações antigas do mesmo item
      resumo: montarResumo({ ...r, bloqueios: bloqueio.bloqueios }),
      bloqueio,
      continuacao: podeContinuar(r) && copia.existe ? { faltam: leitura.pendentes, limiteUSD: config.ORCAMENTO_AUDITORIA } : null,
      estimativa: estimativa(r.auditoria.categoria_teste),
      instalacao: montarPassos(r, {
        pastaCopias: dados.pasta('copias'),
        copiaExiste: copia.existe,
        versaoClaude: versaoGuardada,
        hashAtual: r.item.tipo === 'skill' && copia.existe ? hashDaCopia(r) : null,
        shaNoCatalogo: atual && atual.sha,
      }),
    };
  };

  return { completo, consultarCatalogo, esquecerCatalogo, prepararVersao };
}

module.exports = { criarCompleto };
