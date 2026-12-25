'use strict';
// Linha de comando usada pelo plugin do Claude Code. Usa o mesmo motor do app (lib/). Nunca instala nada.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

// Fora da pasta ".claude", que o Claude Code protege. Precisa vir antes de carregar lib/config.
process.env.AVALIADOR_DADOS = process.env.AVALIADOR_DADOS || path.join(os.homedir(), 'avaliador-de-plugins');

const config = require('./lib/config');
const { criarDados, DECISOES } = require('./lib/dados');
const { criarTrabalhos } = require('./lib/trabalho');
const { criarCompleto } = require('./lib/completo');
const { buscarPorNome } = require('./lib/busca');
const { lerLink, lerNome, idValido, parteSegura, caminhoSeguro, shaValido } = require('./lib/validacao');

const PORTA_DO_PLUGIN = 4318; // o app avulso usa a 4317 e outra pasta de dados

const USO = [
  'Uso:',
  '  buscar "<nome>"',
  '  analisar "<link do GitHub>" [--item "<nome>"]',
  '  analisar --candidato N [--item "<nome>"]',
  '  continuar <id>',
  '  resumo <id>',
  '  decidir <id> sim|nao|talvez',
  '  abrir',
].join('\n');

const SECOES = [
  ['oQueE', 'O que é'],
  ['antes', 'Antes de usar'],
  ['seguranca', 'Segurança'],
  ['teste', 'O que foi testado'],
  ['numeros', 'Números'],
  ['notas', 'Notas e veredito'],
  ['limites', 'Limites da análise'],
];

// Todo texto vindo de relatório, repositório ou internet passa por aqui antes de ir para a tela:
// sem quebras de linha, sem caracteres de controle (ESC/ANSI) e sem caracteres invisíveis ou bidirecionais.
const limpar = (texto) => String(texto === undefined || texto === null ? '' : texto)
  .replace(/[\t\n\v\f\r\u0085\u2028\u2029]+/g, ' ')
  .replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cs}\p{Default_Ignorable_Code_Point}]/gu, '');

// Erro com mensagem escrita para a pessoa.
const recusar = (mensagem) => { throw new Error(mensagem); };

// Confere de novo um candidato guardado em disco, com as mesmas regras do resto do projeto.
function validarCandidato(c) {
  const ok = c && typeof c.dono === 'string' && typeof c.repo === 'string' && typeof c.nome === 'string'
    && typeof c.catalogo === 'boolean'
    && parteSegura(c.repo)
    && (c.ref === '' || parteSegura(c.ref))
    && (c.sha === '' || shaValido(c.sha))
    && caminhoSeguro(c.pasta);
  const link = ok ? lerLink(`https://github.com/${c.dono}/${c.repo}`) : null;
  if (!link || link.dono !== c.dono || link.repo !== c.repo) recusar('O resultado guardado não é válido. Faça a busca de novo.');
  return { dono: c.dono, repo: c.repo, ref: c.ref, sha: c.sha, pasta: c.pasta, catalogo: c.catalogo, nomeCatalogo: c.catalogo ? c.nome : '' };
}

async function buscar(args, c) {
  if (args.length !== 1) recusar('Use: buscar "<nome>"');
  const nome = lerNome(args[0]);
  if (!nome) recusar('Escreva um nome com letras e números (até 60).');
  const r = await c.buscar(nome);
  const candidatos = r.candidatos.map((x) => ({
    nome: x.nome, dono: x.dono, repo: x.repo, ref: x.ref, sha: x.sha, pasta: x.pasta, catalogo: x.catalogo,
  }));
  fs.mkdirSync(c.pasta, { recursive: true });
  fs.writeFileSync(path.join(c.pasta, 'ultima-busca.json'), JSON.stringify({ candidatos }, null, 2));
  // As descrições vêm da internet e não são impressas.
  if (!candidatos.length) c.saida('Nenhum resultado encontrado.');
  candidatos.forEach((x, i) => c.saida(`${i + 1}. ${limpar(x.nome)} - ${limpar(x.dono)}/${limpar(x.repo)} (${x.catalogo ? 'oficial' : 'de terceiro'})`));
  r.avisos.forEach((a) => c.saida(`Aviso: ${limpar(a)}`));
  if (candidatos.length) c.saida('Para avaliar um deles: analisar --candidato N');
}

function lerPedidoDeAnalise(args, c) {
  let link;
  let numero;
  let item;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--candidato' && numero === undefined) numero = args[++i] || '';
    else if (args[i] === '--item' && item === undefined) item = args[++i] || recusar('Diga o nome do item depois de --item.');
    else if (!args[i].startsWith('--') && link === undefined) link = args[i];
    else recusar(USO);
  }
  if ((link === undefined) === (numero === undefined)) recusar('Informe um link do GitHub ou --candidato N (só um dos dois).');
  if (link !== undefined) {
    const lido = lerLink(link);
    if (!lido) recusar('Use um link no formato https://github.com/dono/repositorio');
    return { origem: { ...lido, catalogo: false, nomeCatalogo: '' }, item };
  }
  let guardados;
  try { guardados = JSON.parse(fs.readFileSync(path.join(c.pasta, 'ultima-busca.json'), 'utf8')).candidatos; } catch { recusar('Não há busca guardada. Use buscar "<nome>" primeiro.'); }
  if (!/^[1-9]\d{0,2}$/.test(numero) || !Array.isArray(guardados) || Number(numero) > guardados.length) recusar('Número de candidato inválido.');
  return { origem: validarCandidato(guardados[Number(numero) - 1]), item };
}

function listarItensNaTela(itens, saida) {
  for (const i of itens) {
    // A pasta só aparece quando dois itens têm o mesmo nome.
    const repetido = itens.filter((x) => x.nome === i.nome).length > 1;
    saida(`- ${i.tipo}: ${limpar(i.nome)}${repetido ? ` (pasta: ${limpar(i.pasta) || 'raiz'})` : ''}`);
  }
}

async function analisar(args, c) {
  const { origem, item } = lerPedidoDeAnalise(args, c);
  const trabalhos = c.trabalhos || criarTrabalhos(c.dados);
  const interromper = () => trabalhos.cancelar();
  process.once('SIGINT', interromper);
  process.once('SIGTERM', interromper);
  let mostradas = 0;
  let escolheu = false;
  try {
    let t = trabalhos.iniciarAnalise(origem);
    for (;;) {
      t = trabalhos.estado();
      const atual = t.estado === 'pronto' ? t.etapas.length : t.etapas.findIndex((e) => e.estado === 'fazendo') + 1;
      for (; mostradas < atual; mostradas++) c.saida(`Etapa ${mostradas + 1} de ${t.etapas.length}: ${t.etapas[mostradas].nome}`);
      if (t.estado === 'escolher') {
        const porNome = t.itens.filter((i) => limpar(i.nome) === item);
        const achados = porNome.length ? porNome : t.itens.filter((i) => i.pasta === item);
        if (item !== undefined && achados.length === 1) {
          escolheu = true;
          trabalhos.escolher(achados[0].indice);
          continue;
        }
        const itens = t.itens;
        trabalhos.cancelar();
        if (item !== undefined && !achados.length) {
          listarItensNaTela(itens, c.saida);
          recusar('Não há um item com esse nome. Escolha um da lista acima.');
        }
        c.saida('Este repositório tem vários itens. Nada foi avaliado ainda.');
        listarItensNaTela(itens, c.saida);
        c.saida(item === undefined
          ? 'Repita o comando com --item "<nome>".'
          : 'Há mais de um item com esse nome. Repita com --item "<pasta>".');
        return;
      }
      if (t.estado !== 'rodando') break;
      await new Promise((ok) => setTimeout(ok, c.intervalo));
    }
    const fim = trabalhos.estado();
    if (fim.estado !== 'pronto') recusar(fim.mensagem || 'A avaliação não terminou.');
    if (item !== undefined && !escolheu) c.saida('Aviso: o repositório tem um só item, então --item não foi usado.');
    c.saida(`Relatório: ${fim.relatorioId}`);
    c.saida('');
    await mostrarResumo(fim.relatorioId, c);
  } finally {
    process.removeListener('SIGINT', interromper);
    process.removeListener('SIGTERM', interromper);
  }
}

function lerRelatorio(id, c) {
  if (!idValido(id)) recusar('Identificador inválido.');
  return c.dados.ler(id) || recusar('Relatório não encontrado.');
}

function mostrarRiscos(resumo, saida) {
  saida('Riscos:');
  if (!resumo.riscos.length) saida('- Nenhum risco listado. Isso não prova que é seguro.');
  resumo.riscos.forEach((x) => saida(`- [${x.nivel === 'ruim' ? 'RISCO' : 'ATENÇÃO'}] ${limpar(x.texto)}`));
  if (resumo.maisAtencao) saida(`- Há mais ${resumo.maisAtencao} ${resumo.maisAtencao === 1 ? 'ponto' : 'pontos'} de atenção no relatório completo.`);
}

function textoDoScan(scan) {
  if (!scan || scan.erro) return 'não funcionou.';
  return `pontuação ${limpar(scan.pontuacao)} de 100, severidade ${limpar(scan.severidade)}, recomendação ${limpar(scan.recomendacao)}, ${limpar(scan.total)} achado(s).`;
}

async function mostrarResumo(id, c) {
  const r = await c.completo.completo(lerRelatorio(id, c));
  const { resumo, veredito, teste } = r;
  const { saida } = c;
  saida(`Nome: ${limpar(r.item.nome)} (${limpar(r.item.tipo)}, ${limpar(r.origem.dono)}/${limpar(r.origem.repo)})`);
  saida(`Em uma frase: ${limpar(resumo.frase)}`);
  saida(`Veredito: ${limpar(veredito.veredito)}. ${limpar(resumo.significado)}`);
  mostrarRiscos(resumo, saida);
  saida(`Contas e chaves exigidas: ${resumo.contas.length ? resumo.contas.map(limpar).join(' | ') : 'nenhuma identificada.'}`);
  saida(`Nota: ${veredito.nota ? `${limpar(veredito.nota)} de 5` : 'sem nota'}`);
  saida(`SkillSpector: ${textoDoScan(r.scan)}`);
  saida(`Teste prático: ${!teste ? 'não foi feito.' : teste.completo ? 'feito.' : 'não terminou.'}`);
  for (const [chave, titulo] of SECOES) {
    saida('');
    saida(`${titulo}:`);
    (resumo.secoes[chave] || []).filter(Boolean).forEach((linha) => saida(`  ${limpar(linha)}`));
  }
  if (r.continuacao) {
    saida('');
    saida(`Dá para continuar a leitura: faltam ${r.continuacao.faltam} arquivo(s), com teto de mais US$ ${r.continuacao.limiteUSD.toFixed(2).replace('.', ',')}. Comando: continuar ${id}`);
  }
}

// Lê só o que faltou numa análise incompleta. Gasta um novo limite: a pessoa precisa ter concordado antes.
async function continuar(args, c) {
  if (args.length !== 1) recusar('Use: continuar <id>');
  const [id] = args;
  lerRelatorio(id, c);
  const trabalhos = c.trabalhos || criarTrabalhos(c.dados);
  const interromper = () => trabalhos.cancelar();
  process.once('SIGINT', interromper);
  process.once('SIGTERM', interromper);
  try {
    trabalhos.continuarLeitura(id, { confirmado: true });
    c.saida('Lendo os arquivos que faltaram.');
    while (trabalhos.estado().estado === 'rodando') await new Promise((ok) => setTimeout(ok, c.intervalo));
    const fim = trabalhos.estado();
    if (fim.estado !== 'pronto') recusar(fim.mensagem || 'A leitura não terminou.');
    c.saida(`Relatório: ${id}`);
    c.saida('');
    await mostrarResumo(id, c);
  } finally {
    process.removeListener('SIGINT', interromper);
    process.removeListener('SIGTERM', interromper);
  }
}

async function resumoDoRelatorio(args, c) {
  if (args.length !== 1) recusar('Use: resumo <id>');
  await mostrarResumo(args[0], c);
}

function mostrarPassos(p, saida) {
  if (!p.certo) {
    saida(`Não há passo a passo de instalação: ${limpar(p.motivo)}`);
    if (p.reavaliar) saida('Vale a pena avaliar o item de novo.');
    if (p.link) saida(`Repositório: ${limpar(p.link)}`);
    return;
  }
  if (p.versao) saida(`Versão: ${limpar(p.versao)}`);
  p.avisos.forEach((a) => saida(`Aviso: ${limpar(a)}`));
  if (p.reavaliar) saida('Vale a pena avaliar o item de novo antes de instalar.');
  const bloco = (titulo, comandos) => {
    saida('');
    saida(titulo);
    comandos.forEach((x, i) => {
      saida(`${i + 1}. ${limpar(x.rotulo)} (${x.onde === 'claude' ? 'no Claude Code' : 'no PowerShell, dentro da pasta do seu projeto'}):`);
      saida(`   ${limpar(x.texto)}`);
    });
  };
  bloco('Passo a passo (você mesmo executa):', p.comandos);
  bloco('Para conferir:', p.conferir);
  bloco('Para desinstalar:', p.desinstalar);
}

async function decidir(args, c) {
  const [id, decisao] = args;
  if (args.length !== 2 || !DECISOES.includes(decisao)) recusar('Use: decidir <id> sim|nao|talvez');
  lerRelatorio(id, c);
  const r = await c.completo.completo(c.dados.decidir(id, decisao));
  c.saida(`Decisão gravada: ${decisao === 'nao' ? 'não' : decisao}.`);
  if (decisao !== 'sim') return;
  c.saida('');
  c.saida('Antes de instalar, leia os riscos.');
  c.saida(`Veredito: ${limpar(r.veredito.veredito)}. ${limpar(r.resumo.significado)}`);
  mostrarRiscos(r.resumo, c.saida);
  c.saida('');
  mostrarPassos(r.instalacao, c.saida);
  c.saida('');
  c.saida('Nada foi instalado.');
}

// Liga o app com o mesmo iniciar.js do duplo clique, apontando para a pasta de dados do plugin.
function ligarApp(env) {
  return new Promise((resolver) => {
    const filho = spawn(process.execPath, [path.join(__dirname, 'iniciar.js')], {
      cwd: __dirname, env, shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    });
    let texto = '';
    for (const fluxo of [filho.stdout, filho.stderr]) {
      fluxo.setEncoding('utf8');
      fluxo.on('data', (p) => { if (texto.length < 4000) texto += p; });
    }
    filho.on('error', (e) => resolver({ codigo: 1, texto: e.message }));
    filho.on('close', (codigo) => resolver({ codigo, texto }));
  });
}

async function abrir(args, c) {
  if (args.length) recusar('Use: abrir');
  const porta = Number(process.env.PORTA) || PORTA_DO_PLUGIN;
  const r = await c.ligar({ ...process.env, PORTA: String(porta), AVALIADOR_DADOS: c.pasta });
  r.texto.split('\n').map(limpar).filter((l) => l.trim()).forEach((l) => c.saida(l));
  if (r.codigo !== 0) recusar('Não foi possível ligar o app.');
  c.saida(`App aberto em http://127.0.0.1:${porta}`);
  c.saida('Se o navegador não abrir sozinho, copie o endereço e cole nele.');
}

const SUBCOMANDOS = { buscar, analisar, continuar, resumo: resumoDoRelatorio, decidir, abrir };

// Devolve o código de saída. As opções servem para testar sem rede e sem gastar o plano.
async function executar(argv, opcoes = {}) {
  const saida = opcoes.saida || ((linha) => console.log(linha));
  const erro = opcoes.erro || ((linha) => console.error(linha));
  try {
    const [nome, ...args] = argv;
    if (!Object.hasOwn(SUBCOMANDOS, nome || '')) recusar(USO);
    const pasta = path.resolve(opcoes.pasta || config.DADOS);
    const dados = criarDados(pasta);
    await SUBCOMANDOS[nome](args, {
      saida,
      pasta,
      dados,
      completo: criarCompleto(dados, { versao: opcoes.versao, catalogoAtual: opcoes.catalogoAtual }),
      buscar: opcoes.buscar || buscarPorNome,
      trabalhos: opcoes.trabalhos,
      ligar: opcoes.ligar || ligarApp,
      intervalo: opcoes.intervalo || 500,
    });
    return 0;
  } catch (e) {
    // O uso tem várias linhas; o resto é limpo porque pode trazer texto de fora.
    erro(e.message === USO ? USO : `Erro: ${limpar(e.message)}`);
    return 1;
  }
}

if (require.main === module) {
  executar(process.argv.slice(2)).then((codigo) => { process.exitCode = codigo; });
}

module.exports = { executar, limpar, validarCandidato, PORTA_DO_PLUGIN };
