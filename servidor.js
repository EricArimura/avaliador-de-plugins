'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const config = require('./lib/config');
const { CABECALHOS, novoToken, conferirPedido } = require('./lib/seguranca');
const { criarDados } = require('./lib/dados');
const { criarTrabalhos } = require('./lib/trabalho');
const { buscarPorNome, entradaAtual } = require('./lib/busca');
const { versaoClaude } = require('./lib/claude');
const { resumirPasta } = require('./lib/arquivos');
const { lerLink, lerNome } = require('./lib/validacao');
const { localizar } = require('./lib/processos');
const { motivosDeBloqueio, estimativa } = require('./lib/testeAB');
const { montarPassos } = require('./lib/instalacao');
const { montarResumo } = require('./lib/resumo');
const { versaoDoCodigo } = require('./lib/versao');

const PUBLICOS = {
  '/': ['index.html', 'text/html'],
  '/app.js': ['app.js', 'text/javascript'],
  '/ilustracoes.js': ['ilustracoes.js', 'text/javascript'],
  '/estilo.css': ['estilo.css', 'text/css'],
};

// A página fica na memória junto com o código do servidor: os dois são sempre da mesma versão.
const VERSAO = versaoDoCodigo(config.RAIZ);
const PAGINAS = Object.fromEntries(Object.values(PUBLICOS).map(([arquivo]) => [arquivo, fs.readFileSync(path.join(config.RAIZ, 'publico', arquivo), 'utf8')]));

class Erro extends Error {
  constructor(status, mensagem) { super(mensagem); this.status = status; }
}

function lerCorpo(pedido) {
  return new Promise((resolver, rejeitar) => {
    const partes = [];
    let tamanho = 0;
    let grande = false;
    pedido.on('data', (p) => {
      tamanho += p.length;
      if (tamanho > config.LIMITE_CORPO) grande = true; // descarta o restante
      else partes.push(p);
    });
    pedido.on('end', () => {
      if (grande) return rejeitar(new Erro(413, 'Pedido grande demais.'));
      try {
        const corpo = partes.length ? JSON.parse(Buffer.concat(partes).toString('utf8')) : {};
        if (!corpo || typeof corpo !== 'object') throw new Error();
        resolver(corpo);
      } catch { rejeitar(new Erro(400, 'Pedido inválido.')); }
    });
    pedido.on('error', rejeitar);
  });
}

function criarServidor({ pastaDados = config.DADOS, porta = config.PORTA, token = novoToken(), buscar = buscarPorNome, trabalhos, programas, aoAbrirPagina = () => {}, aoDesligar = () => {}, tempoEspera = config.TEMPO_ESPERA, versao = versaoClaude, catalogoAtual = entradaAtual } = {}) {
  const dados = criarDados(pastaDados);
  const servicos = trabalhos || criarTrabalhos(dados);
  let candidatos = [];
  let ultimoContato = Date.now();
  let espera = null;
  const ligarDeNovo = () => {
    clearTimeout(espera);
    espera = null;
  };
  const trabalhando = () => (servicos.estado() || {}).estado === 'rodando';
  let versaoGuardada;
  const doCatalogo = new Map(); // consulta guardada por 5 minutos
  const consultarCatalogo = async (nome) => {
    const antes = doCatalogo.get(nome);
    if (antes && Date.now() - antes.quando < 300000) return antes.valor;
    const valor = await catalogoAtual(nome);
    if (valor) doCatalogo.set(nome, { valor, quando: Date.now() });
    return valor;
  };

  const hashDaCopia = (r) => {
    try { return resumirPasta(path.join(dados.caminho('copias', r.id), r.origem.pasta || '', r.item.pasta || '')); } catch { return null; }
  };

  const resumo = (r) => ({
    id: r.id,
    nome: r.item.nome,
    tipo: r.item.tipo,
    repo: `${r.origem.dono}/${r.origem.repo}`,
    criadoEm: r.criadoEm,
    decisao: r.decisao,
    veredito: r.veredito.veredito,
    nota: r.veredito.nota,
    copia: dados.tamanhoComAnteriores(r.id),
  });

  const completo = async (r) => {
    const bloqueio = motivosDeBloqueio(r);
    const copia = dados.tamanhoCopia(r.id);
    const plugin = r.item.tipo === 'plugin';
    if (plugin && versaoGuardada === undefined) versaoGuardada = await versao();
    const atual = plugin && r.origem.catalogo ? await consultarCatalogo(r.origem.nomeCatalogo) : null;
    return {
      ...r,
      copia: dados.tamanhoComAnteriores(r.id), // inclui as avaliações antigas do mesmo item
      resumo: montarResumo({ ...r, bloqueios: bloqueio.bloqueios }),
      bloqueio,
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

  async function api(metodo, caminho, pedido) {
    if (metodo === 'GET' && caminho === '/api/estado') {
      return {
        programas: programas || { git: Boolean(localizar('git')), claude: Boolean(localizar('claude')), skillspector: Boolean(localizar('skillspector')) },
        trabalho: servicos.estado(),
      };
    }
    if (metodo === 'GET' && caminho === '/api/relatorios') return { relatorios: dados.listarVisiveis().map(resumo) };

    if (metodo === 'POST' && caminho === '/api/buscar') {
      const nome = lerNome((await lerCorpo(pedido)).nome);
      if (!nome) throw new Erro(400, 'Escreva um nome com letras e números (até 60).');
      const r = await buscar(nome);
      candidatos = r.candidatos.map((c, indice) => ({ indice, ...c }));
      return { candidatos, avisos: r.avisos };
    }
    if (metodo === 'POST' && caminho === '/api/avaliar') {
      const corpo = await lerCorpo(pedido);
      let origem;
      if (corpo.candidato !== undefined) {
        const c = candidatos.find((x) => x.indice === corpo.candidato);
        if (!c) throw new Erro(400, 'Faça a busca de novo e escolha um resultado.');
        origem = { dono: c.dono, repo: c.repo, ref: c.ref, sha: c.sha, pasta: c.pasta, catalogo: c.catalogo, nomeCatalogo: c.catalogo ? c.nome : '' };
      } else {
        const lido = lerLink(corpo.link);
        if (!lido) throw new Erro(400, 'Use um link no formato https://github.com/dono/repositorio');
        origem = { ...lido, catalogo: false, nomeCatalogo: '' };
      }
      return { trabalho: servicos.iniciarAnalise(origem) };
    }
    if (metodo === 'POST' && caminho === '/api/escolher') return { trabalho: servicos.escolher((await lerCorpo(pedido)).indice) };
    if (metodo === 'POST' && caminho === '/api/desligar') {
      const { confirmado, agora } = await lerCorpo(pedido);
      if (trabalhando() && confirmado !== true) throw new Erro(409, 'Há uma avaliação em andamento.');
      servicos.cancelar();
      ligarDeNovo();
      // "agora" é usado pelo iniciar.js para trocar uma versão antiga pela nova.
      const esperaMs = agora === true ? 0 : tempoEspera;
      espera = setTimeout(aoDesligar, esperaMs);
      return { esperaMs };
    }
    if (metodo === 'POST' && caminho === '/api/ligar') {
      ligarDeNovo();
      return { ligado: true };
    }
    if (metodo === 'POST' && caminho === '/api/cancelar') return { trabalho: servicos.cancelar() };

    const m = /^\/api\/relatorios\/([a-z0-9-]{8,40})(\/teste|\/decisao|\/copia|\/reavaliar)?$/.exec(caminho);
    if (m) {
      const [, id, acao] = m;
      const relatorio = dados.ler(id);
      if (!relatorio) throw new Erro(404, 'Relatório não encontrado.');
      if (metodo === 'GET' && !acao) return completo(relatorio);
      if (metodo === 'POST' && acao === '/reavaliar') {
        // Sempre a versão atual: sem o commit antigo.
        const o = relatorio.origem;
        let origem = { dono: o.dono, repo: o.repo, ref: o.ref || '', sha: '', pasta: o.pasta || '', catalogo: Boolean(o.catalogo), nomeCatalogo: o.nomeCatalogo || '' };
        if (o.catalogo) {
          doCatalogo.delete(o.nomeCatalogo);
          const atual = await consultarCatalogo(o.nomeCatalogo);
          if (atual) origem = { ...atual, catalogo: true, nomeCatalogo: o.nomeCatalogo };
        }
        return { trabalho: servicos.iniciarAnalise(origem) };
      }
      if (metodo === 'POST' && acao === '/teste') return { trabalho: servicos.iniciarTeste(id, await lerCorpo(pedido)) };
      if (metodo === 'POST' && acao === '/decisao') {
        const { decisao, resumido } = await lerCorpo(pedido);
        dados.decidir(id, decisao);
        if (resumido === true) return { decisao }; // as abas não precisam do relatório inteiro
        return completo(dados.ler(id));
      }
      if (metodo === 'DELETE' && acao === '/copia') {
        if ((await lerCorpo(pedido)).confirmado !== true) throw new Erro(400, 'Confirme antes de apagar.');
        const ids = dados.comAnteriores(id);
        if (ids.some((x) => servicos.usando(x))) throw new Erro(409, 'A cópia está em uso. Espere terminar ou cancele.');
        for (const alvo of ids) dados.apagarCopias(alvo);
        return completo(dados.ler(id));
      }
    }
    throw new Erro(404, 'Não encontrado.');
  }

  const servidor = http.createServer(async (pedido, resposta) => {
    const responder = (status, tipo, corpo) => {
      resposta.writeHead(status, { ...CABECALHOS, 'Content-Type': `${tipo}; charset=utf-8` });
      resposta.end(corpo);
    };
    try {
      const caminho = pedido.url.split('?')[0];
      const recusa = conferirPedido({ metodo: pedido.method, caminho, cabecalhos: pedido.headers }, { porta: servidor.address().port, token });
      if (recusa) throw new Erro(403, recusa);
      ultimoContato = Date.now();
      if (pedido.method === 'GET' && Object.hasOwn(PUBLICOS, caminho)) {
        const [arquivo, tipo] = PUBLICOS[caminho];
        let conteudo = PAGINAS[arquivo];
        if (arquivo === 'index.html') conteudo = conteudo.replace('__TOKEN__', token).replace('__VERSAO__', VERSAO);
        if (arquivo === 'app.js') {
          ligarDeNovo(); // abrir a página de novo também cancela o desligamento
          resposta.on('finish', aoAbrirPagina);
        }
        return responder(200, tipo, conteudo);
      }
      return responder(200, 'application/json', JSON.stringify(await api(pedido.method, caminho, pedido)));
    } catch (e) {
      // Mensagens dos módulos são escritas para a pessoa; erros inesperados vão para o terminal.
      const esperado = e instanceof Erro || e.constructor === Error;
      if (!esperado) console.error(e);
      return responder(e.status || (esperado ? 400 : 500), 'application/json', JSON.stringify({ erro: esperado ? e.message : 'Algo deu errado no app.' }));
    }
  });

  servidor.listenLocal = () => new Promise((resolver, rejeitar) => {
    servidor.once('error', rejeitar);
    servidor.listen(porta, '127.0.0.1', () => resolver(servidor.address().port));
  });
  // Consulta a versão do Claude logo no início, para o primeiro relatório abrir rápido.
  servidor.preparar = async () => { if (versaoGuardada === undefined) versaoGuardada = await versao(); };
  servidor.ocioso = (agora = Date.now()) => !trabalhando() && agora - ultimoContato > config.TEMPO_OCIOSO;
  servidor.encerrarTrabalho = () => servicos.cancelar();
  return servidor;
}

if (require.main === module) {
  const porta = Number(process.env.PORTA) || config.PORTA;
  // Avisa o iniciar.js, quando foi ele que ligou o servidor.
  const contar = (m) => { if (process.connected) process.send(m, () => {}); };
  const desligar = () => {
    servidor.encerrarTrabalho();
    setTimeout(() => process.exit(0), 800);
  };
  const servidor = criarServidor({ porta, aoAbrirPagina: () => contar('pagina'), aoDesligar: desligar });
  servidor.listenLocal().then(() => {
    console.log(`Avaliador aberto em http://127.0.0.1:${porta}`);
    setInterval(() => { if (servidor.ocioso()) desligar(); }, 60000);
    contar('pronto');
    servidor.preparar().catch(() => {});
  }).catch((e) => {
    console.error(e.code === 'EADDRINUSE' ? `A porta ${porta} já está em uso por outro programa.` : e.message);
    process.exit(1);
  });
  for (const sinal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sinal, desligar);
}

module.exports = { criarServidor };
