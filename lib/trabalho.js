'use strict';
// Controla o trabalho em andamento. Só um por vez.
const fs = require('node:fs');
const path = require('node:path');
const download = require('./download');
const { escanear } = require('./scan');
const { auditar, continuarAuditoria } = require('./auditoria');
const { testar, motivosDeBloqueio, ORDEM } = require('./testeAB');
const { decidir } = require('./veredito');
const { dentroDe, apagarSemSeguir, resumirPasta } = require('./arquivos');
const verificacoesFixas = require('./verificacoes');

// Só relatórios que guardaram o que já foi lido podem continuar de onde pararam.
const podeContinuar = (r) => Boolean(r.leitura && r.leitura.pendentes > 0 && (r.incompleto || []).length);

function criarTrabalhos(dados, { baixar = download.baixar, scan = escanear, verificar = verificacoesFixas.verificar } = {}) {
  let atual = null;
  const pastaNeutra = () => path.join(dados.raiz, 'neutro');
  const ocupado = () => Boolean(atual && ['rodando', 'escolher'].includes(atual.estado));

  const publico = () => {
    if (!atual) return null;
    const { controlador, origem, ...visivel } = atual;
    return { ...visivel, segundos: Math.round(((atual.fim || Date.now()) - atual.inicio) / 1000) };
  };

  const novo = (tipo, nomes) => {
    if (ocupado()) throw new Error('Já há um trabalho em andamento. Espere terminar ou cancele.');
    atual = {
      tipo, estado: 'rodando', inicio: Date.now(), controlador: new AbortController(),
      etapas: nomes.map((nome) => ({ nome, estado: 'espera' })), mensagem: '', relatorioId: null, itens: null, origem: null,
    };
    return atual;
  };
  const etapa = (t, indice) => t.etapas.forEach((e, i) => { e.estado = i < indice ? 'feito' : i === indice ? 'fazendo' : 'espera'; });
  const terminar = (t, estado, mensagem = '') => {
    t.estado = estado;
    t.mensagem = mensagem;
    t.fim = Date.now();
    if (estado === 'pronto') t.etapas.forEach((e) => { e.estado = 'feito'; });
  };
  const falhar = (t, erro) => terminar(t, t.controlador.signal.aborted ? 'cancelado' : 'erro', t.controlador.signal.aborted ? 'Cancelado.' : erro.message);
  const descartarCopia = (id) => { try { dados.apagarCopias(id); } catch { /* fica para apagar depois */ } };

  // Confere que a pasta do item continua dentro da cópia baixada.
  const pastaDoItem = (id, origem, item) => {
    const copia = fs.realpathSync(dados.caminho('copias', id));
    const alvo = fs.realpathSync(path.join(copia, origem.pasta || '', item.pasta || ''));
    if (alvo !== copia && !dentroDe(copia, alvo)) throw new Error('A pasta escolhida está fora da cópia.');
    return alvo;
  };

  async function analisarItem(t, item) {
    const { id, origem } = t;
    const pasta = pastaDoItem(id, origem, item);
    let nomeManifesto = '';
    try { nomeManifesto = JSON.parse(fs.readFileSync(path.join(pasta, '.claude-plugin', 'plugin.json'), 'utf8')).name || ''; } catch { /* sem manifesto */ }
    const completo = {
      tipo: item.tipo, nome: item.nome, pasta: item.pasta, descricao: item.descricao, nomeManifesto: String(nomeManifesto),
      marketplace: item.tipo === 'plugin'
        ? download.lerMarketplace(dados.caminho('copias', id), item.nome, [origem.pasta, item.pasta].filter(Boolean).join('/'))
        : null,
    };
    etapa(t, 1);
    const copia = fs.realpathSync(dados.caminho('copias', id));
    const verificacoes = verificar(copia, pasta);
    const hash = resumirPasta(pasta);
    const resultadoScan = await scan(pasta, { sinal: t.controlador.signal });
    etapa(t, 2);
    const { auditoria, faltas, leitura } = await auditar({
      pastaCopia: pasta, pastaNeutra: pastaNeutra(), item: completo, scan: resultadoScan, relevantes: verificacoes.relevantes, sinal: t.controlador.signal,
    });
    if (t.controlador.signal.aborted) throw new Error('Cancelado.');
    etapa(t, 3);
    const incompleto = [
      ...verificacoes.naoExaminados,
      ...(resultadoScan.erro ? ['O SkillSpector não funcionou.'] : []),
      ...faltas,
    ];
    dados.salvar({
      id, criadoEm: new Date().toISOString(), origem, item: completo, hash, verificacoes, incompleto, leitura, scan: resultadoScan, auditoria,
      teste: null, veredito: decidir(auditoria, null, { fixas: verificacoesFixas.nivelMaximo(verificacoes), faltou: incompleto }),
      decisao: null, copiaApagada: null,
    });
    t.relatorioId = id;
  }

  const executarItem = (t, item) => {
    t.estado = 'rodando';
    analisarItem(t, item)
      .then(() => terminar(t, 'pronto'))
      .catch((e) => { falhar(t, e); descartarCopia(t.id); });
  };

  function iniciarAnalise(origem) {
    const t = novo('analise', ['Baixar o repositório', 'Verificar com o SkillSpector', 'Auditoria do Claude', 'Montar o relatório']);
    t.id = dados.novoId();
    t.origem = { ...origem };
    etapa(t, 0);
    (async () => {
      const copia = dados.caminho('copias', t.id);
      const info = await baixar(origem, copia, path.join(dados.raiz, 'sem-ganchos'), { sinal: t.controlador.signal });
      t.origem.commit = info.commit;
      const base = path.join(copia, origem.pasta || '');
      if (!fs.existsSync(base)) throw new Error('A pasta informada não existe no repositório.');
      const itens = download.listarItens(base, origem.pasta ? origem.pasta.split('/').pop() : origem.repo);
      if (t.controlador.signal.aborted) throw new Error('Cancelado.');
      if (itens.length > 1) {
        t.itens = itens;
        t.estado = 'escolher';
        return;
      }
      executarItem(t, itens[0] || { tipo: 'outro', nome: origem.repo, pasta: '', descricao: '' });
    })().catch((e) => { falhar(t, e); descartarCopia(t.id); });
    return publico();
  }

  function escolher(indice) {
    if (!atual || atual.estado !== 'escolher') throw new Error('Não há escolha pendente.');
    const item = atual.itens.find((i) => i.indice === indice);
    if (!item) throw new Error('Item inválido.');
    atual.itens = null;
    executarItem(atual, item);
    return publico();
  }

  // Lê só o que faltou numa análise incompleta. Usa um novo limite de custo, com a confirmação da pessoa.
  function continuarLeitura(id, { confirmado } = {}) {
    const relatorio = dados.ler(id);
    if (!relatorio) throw new Error('Relatório não encontrado.');
    if (!podeContinuar(relatorio)) throw new Error('Não há leitura para continuar neste relatório.');
    if (!dados.tamanhoCopia(id).existe) throw new Error('A cópia baixada não existe mais. Reavalie.');
    const pastaItem = pastaDoItem(id, relatorio.origem, relatorio.item);
    if (resumirPasta(pastaItem) !== relatorio.hash) throw new Error('A cópia mudou depois da análise. Reavalie.');
    if (confirmado !== true) throw new Error('Continuar a leitura precisa da sua confirmação.');

    const t = novo('leitura', ['Ler os arquivos que faltaram', 'Montar o relatório']);
    t.relatorioId = id;
    etapa(t, 0);
    (async () => {
      const { relevantes } = verificar(fs.realpathSync(dados.caminho('copias', id)), pastaItem);
      const { auditoria, faltas, leitura, falha } = await continuarAuditoria({
        pastaCopia: pastaItem, pastaNeutra: pastaNeutra(), item: relatorio.item, auditoria: relatorio.auditoria,
        leitura: relatorio.leitura, relevantes, sinal: t.controlador.signal,
      });
      if (t.controlador.signal.aborted) throw new Error('Cancelado.');
      etapa(t, 1);
      // Relê o relatório: a escolha pode ter mudado durante a leitura.
      const agora = dados.ler(id) || relatorio;
      const outros = agora.incompleto.filter((x) => !relatorio.leitura.faltas.includes(x));
      const incompleto = [...outros, ...faltas];
      const veredito = decidir(auditoria, agora.teste, { fixas: verificacoesFixas.nivelMaximo(agora.verificacoes), faltou: incompleto });
      dados.salvar({ ...agora, auditoria, leitura, incompleto, veredito });
      if (falha) throw new Error(falha);
      terminar(t, 'pronto');
    })().catch((e) => falhar(t, e));
    return publico();
  }

  function iniciarTeste(id, { confirmado, segundaConfirmacao }) {
    const relatorio = dados.ler(id);
    if (!relatorio) throw new Error('Relatório não encontrado.');
    const { bloqueios, segundaConfirmacao: exige } = motivosDeBloqueio(relatorio);
    if (!dados.tamanhoCopia(id).existe) bloqueios.push('A cópia baixada não existe mais.');
    if (bloqueios.length) throw new Error('Teste bloqueado. ' + bloqueios.join(' '));
    // Confere de novo, no servidor, a cópia que vai ser carregada.
    const pastaItem = pastaDoItem(id, relatorio.origem, relatorio.item);
    if (resumirPasta(pastaItem) !== relatorio.hash) throw new Error('Teste bloqueado. A cópia mudou depois da análise. Reavalie.');
    const agoraVerificado = verificar(fs.realpathSync(dados.caminho('copias', id)), pastaItem);
    const novos = motivosDeBloqueio({ ...relatorio, verificacoes: agoraVerificado }).bloqueios;
    if (novos.length) throw new Error('Teste bloqueado. ' + novos.join(' '));
    if (confirmado !== true) throw new Error('O teste precisa da sua confirmação.');
    if (exige && segundaConfirmacao !== true) throw new Error('Este teste precisa de uma segunda confirmação.');

    const t = novo('teste', [...ORDEM.map((r) => `Rodada ${r} (${r.startsWith('A') ? 'sem' : 'com'} o plugin)`), 'Julgamento às cegas']);
    t.relatorioId = id;
    (async () => {
      const base = dados.caminho('testes', id);
      apagarSemSeguir(base); // um teste repetido começa sempre do zero
      const item = relatorio.item;
      const teste = await testar({
        categoria: relatorio.auditoria.categoria_teste,
        base,
        pastaItem,
        pastaNeutra: pastaNeutra(),
        item,
        nomes: [item.nome, item.nomeManifesto],
        sinal: t.controlador.signal,
        aoEtapa: (nome) => etapa(t, nome === 'julgamento' ? ORDEM.length : ORDEM.indexOf(nome)),
      });
      // Relê o relatório: a escolha pode ter mudado durante o teste.
      const agora = dados.ler(id) || relatorio;
      const veredito = decidir(agora.auditoria, teste, { fixas: verificacoesFixas.nivelMaximo(agora.verificacoes), faltou: agora.incompleto });
      dados.salvar({ ...agora, teste, veredito });
      terminar(t, 'pronto');
    })().catch((e) => falhar(t, e));
    return publico();
  }

  function cancelar() {
    if (!ocupado()) return publico();
    atual.controlador.abort();
    if (atual.estado === 'escolher') {
      descartarCopia(atual.id);
      terminar(atual, 'cancelado', 'Cancelado.');
    }
    return publico();
  }

  const usando = (id) => ocupado() && (atual.id === id || atual.relatorioId === id);

  return { iniciarAnalise, escolher, continuarLeitura, iniciarTeste, cancelar, estado: publico, ocupado, usando };
}

module.exports = { criarTrabalhos, podeContinuar };
