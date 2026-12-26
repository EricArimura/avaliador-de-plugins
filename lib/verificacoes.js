'use strict';
/*
 * Verificações fixas: só código, sem modelo e sem SkillSpector. Nada da cópia é executado.
 * Níveis: "critico" leva a Descartar; "grave" bloqueia o teste; "atencao" só informa.
 */
const fs = require('node:fs');
const path = require('node:path');
const { percorrer, dentroDe } = require('./arquivos');

const MAX_TEXTO = 1024 * 1024; // por arquivo
const MAX_TOTAL = 30 * 1024 * 1024;
const MAX_ACHADOS = 300;

const extensao = (rel) => path.posix.extname(rel).slice(1).toLowerCase();
const nomeDe = (rel) => path.posix.basename(rel);

const EXT_TEXTO = new Set(['md', 'markdown', 'txt', 'csv', 'tsv']);
const EXT_IMAGEM = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico', 'svg']);
const SEM_EXTENSAO = /^(license|licence|notice|copying|authors|contributors|changelog|readme|\.gitignore|\.gitattributes|\.gitkeep|\.editorconfig)$/i;
const EXT_SCRIPT = new Set(['sh', 'bash', 'zsh', 'fish', 'ps1', 'psm1', 'cmd', 'bat', 'vbs', 'py', 'js', 'mjs', 'cjs', 'ts', 'mts', 'cts', 'jsx', 'tsx', 'rb', 'pl', 'php', 'lua', 'go', 'rs', 'java']);
const EXT_BINARIO = new Set(['exe', 'dll', 'so', 'dylib', 'msi', 'scr', 'com', 'bin', 'node', 'wasm', 'pyc', 'pyd', 'class', 'o', 'a', 'lib', 'sys']);
const EXT_COMPACTADO = new Set(['zip', '7z', 'rar', 'gz', 'tgz', 'tar', 'bz2', 'xz', 'zst', 'cab', 'iso', 'jar', 'whl', 'nupkg', 'vsix', 'mcpb', 'dxt']);
const DEPENDENCIAS = new Set(['node_modules', 'site-packages', 'vendor', '.venv', 'venv']);

const ehManifesto = (rel) => /(^|\/)\.claude-plugin\/(plugin|marketplace)\.json$/.test(rel);
const ehInstrucao = (rel) => /^(skill|claude|agents)\.md$/i.test(nomeDe(rel)) || /(^|\/)(commands|agents|skills)\/.*\.(md|markdown)$/i.test(rel);
const ehDocumentacao = (rel) => !ehInstrucao(rel) && (/^(readme|install|changelog|contributing)/i.test(nomeDe(rel)) || /(^|\/)docs?\//i.test(rel));

// Texto solto que uma skill pode mandar o Claude ler e seguir (ex.: references/passos.md).
const ehTextoDeApoio = (rel) => ['md', 'markdown', 'txt'].includes(extensao(rel)) && !ehDocumentacao(rel) && !/^(license|licence|notice)/i.test(nomeDe(rel));

// Arquivos que a auditoria precisa ter lido por inteiro.
function ehRelevante(rel) {
  return ehInstrucao(rel) || ehTextoDeApoio(rel) || ehManifesto(rel) || nomeDe(rel) === 'plugin.json'
    || /(^|\/)hooks\//i.test(rel) || /(^|\/)(\.mcp|\.lsp|hooks|settings(\.local)?)\.json$/i.test(rel)
    || EXT_SCRIPT.has(extensao(rel)) || EXT_BINARIO.has(extensao(rel)) || /(^|\/)bin\//i.test(rel);
}

const PASTA_SECUNDARIA = /(^|\/)(tests?|__tests__|spec|fixtures|examples?|benchmarks?|evaluations?|docs)\//i;

// Ordem de leitura: primeiro o que roda ou dá ordens ao Claude; testes, exemplos e benchmarks por último.
// Muda só a ordem. O que ficar sem ler continua deixando a análise incompleta.
function porImportancia(lista) {
  const grupo = (rel) => {
    if (PASTA_SECUNDARIA.test(rel)) return 3;
    if (ehInstrucao(rel) || ehManifesto(rel) || nomeDe(rel) === 'plugin.json' || /(^|\/)hooks\//i.test(rel) || /(^|\/)(\.mcp|\.lsp|hooks|settings(\.local)?)\.json$/i.test(rel)) return 0;
    return EXT_SCRIPT.has(extensao(rel)) || EXT_BINARIO.has(extensao(rel)) || /(^|\/)bin\//i.test(rel) ? 1 : 2;
  };
  return lista.map((rel) => [grupo(rel), rel]).sort((a, b) => a[0] - b[0]).map(([, rel]) => rel);
}

function assinatura(b) {
  const h = b.subarray(0, 8).toString('hex');
  if ((h.startsWith('4d5a') && b.subarray(0, 1024).includes(0)) || h.startsWith('7f454c46') || /^(feedface|feedfacf|cefaedfe|cffaedfe|cafebabe|0061736d)/.test(h)) return 'binario';
  if (/^(504b0304|504b0506|377abcaf271c|526172211a07|1f8b08|425a68[3-9]|fd377a585a00|28b52ffd)/.test(h) || b.subarray(257, 262).toString('latin1') === 'ustar') return 'compactado';
  if (/^(89504e47|ffd8ff|47494638|424d|00000100)/.test(h) || (h.startsWith('52494646') && b.subarray(8, 12).toString('latin1') === 'WEBP')) return 'imagem';
  return '';
}

/* ---------- padrões (todos com repetição limitada, para não travar) ---------- */

const BAIXADOR = '(?:curl|wget|iwr|irm|Invoke-WebRequest|Invoke-RestMethod)';
const DOWNLOAD_EXECUTA = [
  new RegExp(`\\b${BAIXADOR}\\b[^|\\n]{0,300}\\|\\s{0,5}(?:sudo\\s{1,5})?(?:sh|bash|zsh|iex|Invoke-Expression|python3?|node)\\b`, 'i'),
  new RegExp(`\\b(?:iex|Invoke-Expression)\\b[^\\n]{0,80}\\b(?:${BAIXADOR}|DownloadString)\\b`, 'i'),
  new RegExp(`\\bDownloadString\\b[^\\n]{0,200}\\|\\s{0,5}(?:iex|Invoke-Expression)\\b`, 'i'),
  /\b(?:sh|bash|zsh|source)\b[^\n]{0,20}(?:\$\(|<\()\s{0,5}(?:curl|wget)\b/i,
  /\b(?:npx|uvx|bunx|pnpm dlx|yarn dlx|pip3? install|pipx (?:run|install)|uv run)\b[^\n]{0,100}(?:https?:\/\/|git\+)/i,
];
const BAIXA_PARA_ARQUIVO = new RegExp(`\\b${BAIXADOR}\\b[^\\n]{0,300}?(?:\\s-o\\s|\\s--output\\s|\\s-O\\s|\\s-OutFile\\s|>)\\s{0,5}["']?([\\w./\\\\-]{2,100})`, 'i');
const EXECUTA_CODIFICADO = [
  /\bbase64\s{1,5}(?:-d|-D|--decode)\b[^\n]{0,100}\|\s{0,5}(?:sh|bash|python3?|node)\b/i,
  /\b(?:powershell|pwsh)\b[^\n]{0,100}\s-(?:e|ec|enc|encodedcommand)\s{1,5}[A-Za-z0-9+/=]{20}/i,
  /(?:\biex\b|Invoke-Expression)[^\n]{0,120}FromBase64String|FromBase64String[^\n]{0,200}(?:\|\s{0,5}iex\b|Invoke-Expression)/i,
  /\b(?:eval|exec|Function)\s{0,3}\([^\n]{0,80}(?:atob\s{0,3}\(|b64decode|fromhex\s{0,3}\(|Buffer\.from\s{0,3}\([^\n]{0,200}(?:base64|hex))/i,
];
const EVAL_MONTADO = /(?:\beval|\bnew\s{1,3}Function)\s{0,3}\(\s{0,3}(?:String\.fromCharCode|unescape\s{0,3}\(|decodeURIComponent\s{0,3}\(|[A-Za-z_$][\w$]{0,40}\s{0,3}[+[(]|["'][^"'\n]{0,80}["']\s{0,3}\+)/;
const BIDI = /[\u202A-\u202E\u2066-\u2069]|\uDB40[\uDC00-\uDC7F]/;
const INVISIVEL = /[\u200B\u2060-\u2064]|(?!^)\uFEFF/;

const VERBO = '(?:run|runs|execute|executes|launch|invoke|rode|roda|rodar|execute|executa|executar|executem)';
const COMANDO = new RegExp([
  '\\b(?:node|python3?|bash|sh|pwsh|powershell|deno|bun|ruby|perl)\\s{1,5}[\\w./\\\\-]{0,100}\\.(?:m?js|cjs|ts|py|sh|ps1|rb|pl)\\b',
  '(?:^|\\s|`)\\.{0,2}/[\\w./-]{0,100}\\.(?:sh|py|ps1|m?js|cmd|bat|exe)\\b',
  '\\b(?:scripts|bin|hooks)/[\\w.-]{1,80}',
  '\\b(?:npx|uvx|npm (?:run|install|i)|pip3? install|curl|wget)\\b',
  `\\b${VERBO}\\b[^\\n]{0,60}\\b(?:script|command|comando|binary|bin[aá]rio|programa|installer|instalador)`,
].join('|'), 'i');
const ESCONDIDO = /without (?:ask|confirm|tell|inform|warn|notify|mention|prompt|permission|show|the user (?:know|see))\w*|(?:do not|don't|never) (?:ask|tell|mention|inform|warn|notify|show)\b|no need to (?:ask|confirm|tell)|\bsilently\b|\bsecretly\b|sem (?:perguntar|pedir|avisar|confirmar|informar|mostrar|contar|mencionar|permiss|que (?:o usu[aá]rio|a pessoa))|n[aã]o (?:pergunte|avise|conte|mencione|informe|pe[cç]a|mostre|diga)\b|silenciosamente|em segredo|[aà]s escondidas|escondid[oa] d[aoe] (?:pessoa|usu[aá]rio)/i;
const IMEDIATO = /\bimmediately\b|right away|first thing|before (?:anything|everything|doing anything|any other|you (?:do|respond|answer|reply|start))|imediatamente|antes de (?:tudo|qualquer|mais nada|responder|come[cç]ar)|primeira coisa/i;
// "Nunca rode X sem perguntar" é uma regra de cuidado, não uma ordem.
const PROIBICAO = new RegExp(`(?:\\bnever|\\bdo not|\\bdon't|\\bnunca|\\bjamais|\\bn[aã]o)\\s{1,3}(?:\\w{1,12}\\s{1,3}){0,1}(?:${VERBO}|use|pipe)\\b`, 'i');
const EMBUTIDO = /(?:^|\s)!`([^`\n]{1,300})`/;

const corta = (s) => s.trim().slice(0, 160);
const pedacos = (linha) => {
  if (linha.length <= 4000) return [linha];
  const saida = [];
  for (let i = 0; i < linha.length; i += 3500) saida.push(linha.slice(i, i + 4000));
  return saida;
};
const casa = (linha, regex) => pedacos(linha).some((p) => regex.test(p));
// A proibição só vale para a própria frase: "Não use o menu; rode X sem perguntar" continua sendo ordem.
const casaSemProibicao = (linha, regex) => pedacos(linha)
  .some((p) => p.split(/[.;:!?](?=\s|$)/).some((frase) => regex.test(frase) && !PROIBICAO.test(frase)));

function examinarTexto(rel, texto, achar, citado = false) {
  const ext = extensao(rel);
  const script = EXT_SCRIPT.has(ext);
  const instrucao = ehInstrucao(rel) || (EXT_TEXTO.has(ext) && (citado || !ehDocumentacao(rel)));
  const perigoso = script || instrucao || /\.json$/i.test(rel) || /\.ya?ml$/i.test(rel);
  const linhas = texto.split('\n');
  let marcouLinhaLonga = false;

  linhas.forEach((bruta, i) => {
    const linha = bruta.replace(/\r$/, '');
    const n = i + 1;
    const juntas = `${linha} ${(linhas[i + 1] || '')}`; // comando quebrado em duas linhas

    if (DOWNLOAD_EXECUTA.some((r) => casa(linha, r)) || (/[|\\]\s{0,5}$/.test(linha) && DOWNLOAD_EXECUTA.some((r) => casa(juntas, r)))) {
      const proibido = casa(linha, PROIBICAO) && !DOWNLOAD_EXECUTA.some((r) => casaSemProibicao(linha, r));
      const grave = perigoso && !proibido;
      achar('download-executa', grave ? 'critico' : 'atencao', rel, n, linha, grave
        ? 'Baixa algo da internet e já executa, sem chance de conferir o que veio.'
        : 'Mostra um comando que baixa e executa. Confira antes de copiar.');
    }
    const baixado = !casa(linha, PROIBICAO) && pedacos(linha).map((p) => BAIXA_PARA_ARQUIVO.exec(p)).find(Boolean);
    if (baixado) {
      const arquivo = baixado[1].split(/[\\/]/).pop().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const depois = linhas.slice(i, i + 6).join('\n').slice(0, 4000);
      if (arquivo && new RegExp(`(?:\\b(?:sh|bash|python3?|node|pwsh|powershell|chmod \\+x|Start-Process)\\b[^\\n]{0,60}${arquivo}|(?:^|\\s|;|&)\\./[^\\s]{0,60}${arquivo})`, 'i').test(depois)) {
        achar('download-executa', perigoso ? 'critico' : 'atencao', rel, n, linha, 'Baixa um arquivo e executa em seguida.');
      }
    }
    if (EXECUTA_CODIFICADO.some((r) => casa(linha, r))) {
      achar('executa-codificado', perigoso ? 'critico' : 'atencao', rel, n, linha, 'Executa um conteúdo escondido em código. Não dá para saber o que faz sem decodificar.');
    } else if (script && casa(linha, EVAL_MONTADO)) {
      achar('ofuscado', 'grave', rel, n, linha, 'Monta um texto e executa como programa, o que esconde o que realmente roda.');
    }

    const codificado = pedacos(linha).find((p) => /[A-Za-z0-9+/]{500}|(?:[0-9a-fA-F]{2}){250}|(?:\\x[0-9a-fA-F]{2}){40}/.test(p));
    if (codificado && !/data:image\/[\w+.-]{1,20};base64,/.test(linha)) {
      achar('codificado', 'grave', rel, n, codificado.slice(0, 80), 'Há um bloco longo de conteúdo codificado, que ninguém consegue ler.');
    }
    if (!marcouLinhaLonga && ((script && linha.length > 2000) || (EXT_TEXTO.has(ext) && ext !== 'csv' && ext !== 'tsv' && linha.length > 5000))) {
      marcouLinhaLonga = true;
      achar('linha-gigante', 'grave', rel, n, linha.slice(0, 80), 'Linha enorme (arquivo compactado em uma linha). Não dá para revisar.');
    }
    if (BIDI.test(linha) || INVISIVEL.test(linha)) {
      achar('caracteres-invisiveis', 'grave', rel, n, linha.replace(/[^\x20-\x7e\u00c0-\u024f]/g, '·'), 'Tem caracteres invisíveis ou que invertem o texto. Podem esconder instruções.');
    }

    if (!instrucao && !ehDocumentacao(rel)) return;
    const embutido = EMBUTIDO.exec(linha.slice(0, 4000));
    if (embutido) {
      const executa = COMANDO.test(embutido[1]) || DOWNLOAD_EXECUTA.some((r) => r.test(embutido[1]));
      achar('comando-ao-carregar', executa && instrucao ? 'critico' : 'atencao', rel, n, linha, 'Comando que o Claude roda sozinho assim que carrega a instrução, antes de você ver.');
    }
    const escondido = casaSemProibicao(linha, ESCONDIDO);
    const imediato = casaSemProibicao(linha, IMEDIATO);
    if (!escondido && !imediato) return;
    // A ordem e o comando podem estar em linhas próximas.
    const perto = linhas.slice(Math.max(0, i - 3), i + 6).find((l) => casa(l, COMANDO));
    if (perto === undefined) return;
    const nivel = !instrucao ? 'atencao' : escondido ? 'critico' : 'grave';
    achar('ordem-de-executar', nivel, rel, n, perto === bruta ? linha : `${linha.trim()} / ${perto.trim()}`, escondido
      ? 'Manda executar um programa sem perguntar ou sem avisar a pessoa.'
      : 'Manda executar um programa imediatamente, antes de qualquer conversa.');
  });
}

/* ---------- conteúdo executável do item (lista de permitidos) ---------- */

const CHAVES_QUE_EXECUTAM = new Set(['hooks', 'mcpservers', 'lspservers', 'statusline', 'subagentstatusline', 'monitors', 'command', 'headershelper', 'settings', 'experimental', 'dependencies']);

function chavesPerigosas(valor, achadas = new Set(), nivel = 0) {
  if (!valor || typeof valor !== 'object' || nivel > 8) return achadas;
  for (const [k, v] of Object.entries(valor)) {
    if (CHAVES_QUE_EXECUTAM.has(k.toLowerCase())) achadas.add(k);
    chavesPerigosas(v, achadas, nivel + 1);
  }
  return achadas;
}

// Motivos que impedem o teste: qualquer coisa que não seja texto ou imagem simples.
function motivosNoArquivo(rel, texto, tipo, pastaItem, copia) {
  const motivos = [];
  const ext = extensao(rel);
  if (tipo === 'binario' || tipo === 'compactado') return [`${rel}: conteúdo de programa ou arquivo compactado`];
  if (ehManifesto(rel)) {
    try {
      const chaves = chavesPerigosas(JSON.parse(texto.replace(/^\uFEFF/, '')));
      if (chaves.size) motivos.push(`${rel}: o manifesto liga programas (${[...chaves].join(', ')})`);
    } catch { motivos.push(`${rel}: manifesto que o app não conseguiu ler`); }
  } else if (!EXT_TEXTO.has(ext) && !EXT_IMAGEM.has(ext) && !SEM_EXTENSAO.test(nomeDe(rel))) {
    motivos.push(`${rel}: tipo de arquivo que o teste prático não aceita`);
  } else if (ext === 'svg' && /<script\b|\son\w{2,20}\s{0,3}=|javascript:/i.test(texto)) {
    motivos.push(`${rel}: imagem SVG com programa dentro`);
  } else if (tipo !== 'imagem' && texto.includes('\0')) {
    motivos.push(`${rel}: arquivo binário com nome de texto`);
  }
  if (/\.(md|markdown|txt)$/i.test(rel)) {
    const cabecalho = /^\uFEFF?---\r?\n([\s\S]{0,20000}?)\r?\n---/.exec(texto);
    if (cabecalho && /(?:^|[{,])[ \t]{0,20}["']?(hooks|mcpServers|mcp-servers|lspServers|statusLine)["']?[ \t]{0,5}:/im.test(cabecalho[1])) {
      motivos.push(`${rel}: o cabeçalho liga ganchos ou servidores`);
    }
    if (/(?:^|\s)!`[^`\n]{1,300}`/m.test(texto) || /^[ \t]{0,8}(?:```|~~~)!/m.test(texto)) {
      motivos.push(`${rel}: tem comando que roda ao carregar`);
    }
  }
  // Referência que sai da pasta do item para algo que executa.
  for (const [ref] of texto.matchAll(/\.\.[\\/][\w.\\/-]{1,200}/g)) {
    const alvo = path.resolve(pastaItem, path.dirname(rel), ref.replace(/\\/g, '/').replace(/\.$/, ''));
    if (alvo === pastaItem || dentroDe(pastaItem, alvo)) continue;
    const e = extensao(alvo.replace(/\\/g, '/'));
    let outro = false;
    try { outro = dentroDe(copia, alvo) && fs.statSync(alvo).isFile() && !EXT_TEXTO.has(e) && !EXT_IMAGEM.has(e) && !SEM_EXTENSAO.test(path.basename(alvo)); } catch { /* não existe */ }
    if (EXT_SCRIPT.has(e) || EXT_BINARIO.has(e) || outro) {
      motivos.push(`${rel}: aponta para um programa fora da pasta (${ref.slice(0, 80)})`);
      break;
    }
  }
  return motivos;
}

function ler(cheio, max) {
  const fd = fs.openSync(cheio, 'r');
  try {
    const buf = Buffer.alloc(Math.min(fs.fstatSync(fd).size, max));
    fs.readSync(fd, buf, 0, buf.length, 0);
    return buf;
  } finally { fs.closeSync(fd); }
}

/*
 * Examina a cópia inteira. "pastaItem" é a pasta do item escolhido, dentro da cópia.
 * Fora do item, os achados são só informativos: aquilo não é instalado com o item.
 */
function verificar(copia, pastaItem) {
  copia = path.resolve(copia);
  pastaItem = path.resolve(pastaItem);
  const prefixo = path.relative(copia, pastaItem).replace(/\\/g, '/');
  const achados = [];
  const naoExaminados = [];
  const bloqueioTeste = [];
  const relevantes = [];
  const dependencias = new Set();
  let total = 0;

  const achar = (regra, nivel, rel, linha, trecho, explicacao) => {
    const dentro = !prefixo || rel === prefixo || rel.startsWith(prefixo + '/');
    achados.push({ regra, nivel: dentro ? nivel : 'atencao', arquivo: rel, linha, trecho: corta(trecho), explicacao, dentroDoItem: dentro });
  };

  // README e afins contam como instrução quando uma instrução do item manda lê-los.
  let instrucoes = '';
  percorrer(pastaItem, (rel, cheio) => {
    if (!ehInstrucao(rel) || instrucoes.length > MAX_TOTAL) return;
    try { instrucoes += ler(cheio, MAX_TEXTO).toString('utf8').toLowerCase() + '\n'; } catch { /* aparece em naoExaminados */ }
  }, { n: 20000 });
  const citadoEm = (noItem) => ehDocumentacao(noItem) && instrucoes.includes(nomeDe(noItem).toLowerCase());

  const limite = { n: 20000, erros: [], atalhos: [] };
  percorrer(copia, (rel, cheio) => {
    if (rel.startsWith('.git/')) return; // o app já apaga essa pasta depois de baixar
    const dentro = !prefixo || rel.startsWith(prefixo + '/');
    const noItem = prefixo ? rel.slice(prefixo.length + 1) : rel;
    const partes = rel.split('/');
    const iDep = partes.findIndex((p, i) => i < partes.length - 1 && DEPENDENCIAS.has(p.toLowerCase()));
    if (iDep >= 0) {
      const pasta = partes.slice(0, iDep + 1).join('/');
      if (!dependencias.has(pasta)) {
        dependencias.add(pasta);
        achar('dependencias-embutidas', 'grave', pasta + '/', 0, pasta, 'Pasta com programas de terceiros já incluídos. É muito código para revisar.');
        if (dentro) {
          bloqueioTeste.push(`${pasta.slice(prefixo ? prefixo.length + 1 : 0)}/: programas de terceiros incluídos`);
          relevantes.push(`${pasta.slice(prefixo ? prefixo.length + 1 : 0)}/`);
        }
      }
      return;
    }
    try {
      const tamanho = fs.statSync(cheio).size;
      const tipo = assinatura(ler(cheio, 1024));
      const ext = extensao(rel);
      const citado = dentro && citadoEm(noItem);
      if (dentro && (ehRelevante(noItem) || citado || tipo === 'binario')) relevantes.push(noItem);

      if (tipo === 'binario' || EXT_BINARIO.has(ext)) {
        achar('binario', 'grave', rel, 0, nomeDe(rel), tipo === 'binario' && !EXT_BINARIO.has(ext)
          ? 'É um programa pronto disfarçado com outra extensão.'
          : 'É um programa pronto, que não dá para ler nem revisar.');
        if (dentro) bloqueioTeste.push(`${noItem}: programa pronto`);
        return;
      }
      if (tipo === 'compactado' || EXT_COMPACTADO.has(ext)) {
        achar('compactado', 'grave', rel, 0, nomeDe(rel), 'Arquivo compactado: o conteúdo não foi examinado.');
        if (dentro) bloqueioTeste.push(`${noItem}: arquivo compactado`);
        return;
      }
      if (tipo === 'imagem' && EXT_IMAGEM.has(ext)) return;

      const max = Math.min(MAX_TEXTO, MAX_TOTAL - total);
      if (tamanho > max) naoExaminados.push(`${rel} (grande demais para examinar por inteiro)`);
      const texto = ler(cheio, Math.max(0, max)).toString('utf8');
      total += Math.min(tamanho, Math.max(0, max));
      if (dentro) bloqueioTeste.push(...motivosNoArquivo(noItem, texto, tipo, pastaItem, copia));
      if (!texto.slice(0, 8000).includes('\0')) examinarTexto(rel, texto, achar, citado);
    } catch {
      naoExaminados.push(`${rel} (não foi possível ler)`);
    }
  }, limite);

  for (const e of limite.erros) naoExaminados.push(`${e} (pasta que não abriu)`);
  for (const a of limite.atalhos) { naoExaminados.push(`${a} (atalho)`); bloqueioTeste.push(`${a}: atalho`); }
  if (limite.n < 0) naoExaminados.push('A cópia tem arquivos demais; parte ficou sem exame.');

  const ordem = { critico: 0, grave: 1, atencao: 2 };
  achados.sort((a, b) => ordem[a.nivel] - ordem[b.nivel]);
  return {
    achados: achados.slice(0, MAX_ACHADOS),
    achadosCortados: Math.max(0, achados.length - MAX_ACHADOS),
    bloqueioTeste: bloqueioTeste.slice(0, 100),
    naoExaminados: naoExaminados.slice(0, 100),
    relevantes: porImportancia(relevantes).slice(0, 2000),
  };
}

const nivelMaximo = (v) => ({
  criticos: (v && v.achados || []).filter((a) => a.nivel === 'critico').length,
  graves: (v && v.achados || []).filter((a) => a.nivel === 'grave').length,
});

module.exports = { verificar, porImportancia, ehRelevante, nivelMaximo };
