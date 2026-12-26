'use strict';
/*
 * Site estático, só de leitura, com relatórios escolhidos à mão (GitHub Pages, pasta docs/).
 * O texto dos relatórios vem de projetos de terceiros: é só dado, e sempre sai escapado.
 * Nada daqui publica sozinho.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { montarResumo, SIGNIFICADO } = require('./resumo');
const { motivosDeBloqueio } = require('./testeAB');

const PROJETO = path.join(__dirname, '..');
const REPOSITORIO = 'https://github.com/EricArimura/avaliador-de-plugins';
const AVISO_METODO_ANTIGO = 'Este teste usou uma versão anterior do julgamento, com uma nota só.';

/* ---------- limpeza: só os campos permitidos ---------- */

const ehObjeto = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const texto = (x) => (typeof x === 'string' ? x : '');
const num = (x) => (Number.isFinite(x) ? x : null);
const textos = (x) => (Array.isArray(x) ? x.filter((t) => typeof t === 'string') : []);
const objetos = (x) => (Array.isArray(x) ? x.filter(ehObjeto) : []);
const pegar = (origem, chaves, converter) => Object.fromEntries(chaves.map((c) => [c, converter((origem || {})[c])]));

const donoValido = (d) => typeof d === 'string' && /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/.test(d);
const repoValido = (n) => typeof n === 'string' && /^[A-Za-z0-9._-]{1,100}$/.test(n) && n !== '.' && n !== '..';
const slugValido = (s) => typeof s === 'string' && /^[a-z0-9-]{1,200}$/.test(s) && s !== 'index';

function criarSlug(dono, repo, nome) {
  const slug = `${dono}-${repo}-${nome}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 150);
  if (!slugValido(slug)) throw new Error('Não consegui criar o nome da página deste item.');
  return slug;
}

function limparTeste(t) {
  if (!t) return null;
  const julgamento = {};
  for (const [rotulo, j] of Object.entries(ehObjeto(t.julgamento) ? t.julgamento : {})) {
    julgamento[rotulo] = {
      ...pegar(j, ['letra', 'pontos_fortes', 'problemas'], texto),
      nota: num(j && j.nota),
      ...(j && Array.isArray(j.notas) ? { notas: j.notas.filter(Number.isFinite) } : {}),
    };
  }
  return {
    ...pegar(t, ['titulo', 'como', 'motivo', 'modelo', 'esforco', 'comparacao'], texto),
    ...pegar(t, ['mediaA', 'mediaB', 'custoMedianoA', 'custoMedianoB', 'razaoCusto', 'custoTotal'], num),
    completo: Boolean(t.completo),
    acionado: Boolean(t.acionado),
    ganhos: textos(t.ganhos),
    rodadas: objetos(t.rodadas).map((x) => ({
      ...pegar(x, ['rotulo', 'falha'], texto),
      ...pegar(x, ['custo', 'tokens', 'duracaoMs', 'linhas'], num),
      comPlugin: Boolean(x.comPlugin),
      acionado: Boolean(x.acionado),
      negadas: textos(x.negadas),
      testes: { ...pegar(x.testes, ['aprovados', 'total'], num), falhas: textos(x.testes && x.testes.falhas) },
    })),
    julgamento,
  };
}

function motivoDeRecusa(r) {
  if (!ehObjeto(r) || !ehObjeto(r.auditoria) || !ehObjeto(r.item) || !ehObjeto(r.origem) || !ehObjeto(r.scan)) return 'o arquivo não é um relatório do avaliador.';
  if (!ehObjeto(r.verificacoes)) return 'o relatório não tem as verificações fixas. Reavalie o item.';
  if ((r.incompleto || []).length) return 'a análise está incompleta.';
  if (!ehObjeto(r.veredito) || r.veredito.veredito === 'Análise incompleta') return 'o veredito é "Análise incompleta".';
  if (!Number.isFinite(r.veredito.nota)) return 'o relatório não tem nota.';
  if (!donoValido(r.origem.dono) || !repoValido(r.origem.repo)) return 'o dono ou o repositório do GitHub não é válido.';
  if (!texto(r.item.nome).trim()) return 'o item não tem nome.';
  return '';
}

// Monta o item do site copiando campo por campo. O relatório nunca é copiado inteiro.
function limparRelatorio(r) {
  const recusa = motivoDeRecusa(r);
  if (recusa) throw new Error(`Este relatório não pode ir para o site: ${recusa}`);
  const a = r.auditoria;
  // A cópia apagada é um detalhe deste computador, e não entra nos motivos.
  const { bloqueios } = motivosDeBloqueio({ ...r, copiaApagada: undefined });
  const resumo = montarResumo({ ...r, bloqueios });
  return {
    criadoEm: texto(r.criadoEm),
    origem: {
      dono: r.origem.dono,
      repo: r.origem.repo,
      commit: texto(r.origem.commit || r.origem.sha),
      catalogo: Boolean(r.origem.catalogo),
    },
    item: pegar(r.item, ['tipo', 'nome'], texto),
    veredito: { ...pegar(r.veredito, ['veredito', 'regra', 'origemNota', 'aviso'], texto), nota: r.veredito.nota },
    scan: {
      pontuacao: num(r.scan.pontuacao),
      ...pegar(r.scan, ['severidade', 'recomendacao'], texto),
      ...pegar(r.scan, ['total', 'cortados'], num),
    },
    verificacoes: {
      achados: objetos(r.verificacoes.achados).map((x) => ({
        ...pegar(x, ['nivel', 'arquivo', 'explicacao'], texto), linha: num(x.linha), dentroDoItem: x.dentroDoItem !== false,
      })),
      achadosCortados: num(r.verificacoes.achadosCortados),
    },
    auditoria: {
      ...pegar(a, ['o_que_e', 'o_que_faz', 'finalidade', 'para_quem', 'custo_externo', 'licenca', 'veredito_seguranca', 'justificativa_veredito'], texto),
      ...pegar(a, ['roda_no_computador', 'sai_pela_rede', 'le_e_escreve', 'contas_e_chaves', 'configuracao_segura', 'arquivos_nao_lidos'], textos),
      achados: objetos(a.achados).map((x) => ({
        ...pegar(x, ['nivel', 'arquivo', 'o_que_faz', 'por_que_importa', 'como_reduzir'], texto), linha: num(x.linha),
      })),
      avaliacao_skillspector: objetos(a.avaliacao_skillspector).map((x) => pegar(x, ['regra', 'arquivo', 'avaliacao', 'motivo'], texto)),
      custo_auditoria: num(a.custo_auditoria),
    },
    teste: limparTeste(r.teste),
    resumo: {
      ...pegar(resumo, ['frase', 'significado'], texto),
      riscos: resumo.riscos.map((x) => pegar(x, ['nivel', 'texto'], texto)),
      maisAtencao: resumo.maisAtencao,
      contas: textos(resumo.contas),
      secoes: Object.fromEntries(Object.entries(resumo.secoes).map(([k, v]) => [k, textos(v).filter(Boolean)])),
    },
    bloqueios: textos(bloqueios),
  };
}

/* ---------- caminhos deste computador ---------- */

const PROIBIDO = '\\\\/\\s"\'`<>|:*?,;()\\[\\]{}';
// Nomes de pasta podem ter espaços, desde que venha outra barra logo depois.
const PASTA = `(?:[^${PROIBIDO}]+(?: [^${PROIBIDO}]+){0,4}[\\\\/]+)`;
const FIM = `(?:[^${PROIBIDO}]*[^${PROIBIDO}.!])?`;
const INICIO = '(?:(?<![A-Za-z])[A-Za-z]:[\\\\/]+|(?<![\\w.~-])/[a-z]/|(?<![\\w.~-])/(?:Users|home)/)';

const escaparRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// O mesmo caminho escrito com \, \\, / ou no formato /c/... do Git Bash.
function padraoDaPasta(pasta) {
  const partes = String(pasta).split(/[\\/]+/).filter(Boolean);
  if (partes.length < 2) return '';
  const drive = /^([A-Za-z]):$/.exec(partes[0]);
  const inicio = drive ? `(?:(?<![A-Za-z])${drive[1]}:|/${drive[1]})[\\\\/]+` : '[\\\\/]+' + escaparRegex(partes[0]) + '[\\\\/]+';
  const resto = partes.slice(1).map(escaparRegex).join('[\\\\/]+');
  return inicio + resto;
}

function trocarCaminhos(s, pastas = []) {
  // Primeiro as pastas conhecidas (podem ter espaço no nome), depois qualquer caminho.
  const conhecidas = pastas.map(padraoDaPasta).filter(Boolean).sort((a, b) => b.length - a.length);
  let saida = s;
  for (const p of conhecidas) {
    saida = saida.replace(new RegExp(`${p}(?![\\w-])(?:[\\\\/]+${PASTA}*${FIM})?`, 'gi'), '(pasta local)');
  }
  return saida.replace(new RegExp(`${INICIO}${PASTA}*${FIM}`, 'g'), '(pasta local)');
}

function mapearTextos(valor, f) {
  if (typeof valor === 'string') return f(valor);
  if (Array.isArray(valor)) return valor.map((v) => mapearTextos(v, f));
  if (ehObjeto(valor)) return Object.fromEntries(Object.entries(valor).map(([k, v]) => [f(k), mapearTextos(v, f)]));
  return valor;
}

/* ---------- trava ---------- */

function problemasEm(s, { usuario, pastaUsuario, pastaProjeto }) {
  const achados = [];
  if (usuario && new RegExp(`(?<![\\p{L}\\p{N}])${escaparRegex(usuario)}(?![\\p{L}\\p{N}])`, 'iu').test(s)) achados.push('o nome do usuário do computador');
  for (const [nome, pasta] of [['a pasta do usuário', pastaUsuario], ['a pasta do projeto', pastaProjeto]]) {
    const p = pasta && padraoDaPasta(pasta);
    if (p && new RegExp(`${p}(?![\\w-])`, 'i').test(s)) achados.push(nome);
  }
  if (/[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}/.test(s)) achados.push('um endereço de e-mail');
  if (/(?<![A-Za-z0-9])(?:sk-[A-Za-z0-9_-]{8,}|ghp_[A-Za-z0-9]{8,}|github_pat_\w{8,}|AKIA[0-9A-Z]{8,}|xox[a-z]-[A-Za-z0-9-]{8,})/.test(s)) achados.push('algo com cara de chave de acesso');
  return achados;
}

// Não mostra o trecho encontrado, para o dado não ir parar na tela ou num registro.
function travar(textosParaVer, onde, opcoes) {
  const achados = [...new Set(textosParaVer.flatMap((s) => problemasEm(s, opcoes)))];
  if (achados.length) throw new Error(`Nada foi gravado. Em ${onde} apareceu ${achados.join(' e ')}. Confira o relatório antes de publicar.`);
}

function todosOsTextos(valor) {
  const lista = [];
  mapearTextos(valor, (s) => { lista.push(s); return s; });
  return lista;
}

/* ---------- HTML ---------- */

const esc = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const da = (mapa, chave, padrao) => (Object.hasOwn(mapa, chave) ? mapa[chave] : padrao);
const SELOS_VEREDITO = { Manter: 'bom', 'Manter, provisório': 'alerta', Descartar: 'ruim', 'Análise incompleta': 'alerta' };
const SELOS_SEGURANCA = { Seguro: 'bom', 'Seguro com ressalvas': 'alerta', 'Não instalar': 'ruim' };
const NIVEIS = { critico: ['Crítico', 'ruim'], atencao: ['Atenção', 'alerta'], informativo: ['Informativo', ''] };
const NIVEIS_FIXOS = { critico: ['Crítico', 'ruim'], grave: ['Grave', 'alerta'], atencao: ['Atenção', ''] };
const CLASSES_DE_RISCO = { ruim: 'ruim', alerta: 'alerta' };

const dolar = (n) => (Number.isFinite(n) ? `US$ ${n.toFixed(n < 0.1 ? 3 : 2).replace('.', ',')}` : 'não medido');
const numero = (n) => (Number.isFinite(n) ? n.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) : 'não medido');
const tempo = (s) => (!Number.isFinite(s) ? 'não medido' : s < 60 ? `${Math.round(s)} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`);
const data = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? 'não informada' : d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
};
const risco = (scan) => (Number.isFinite(scan.pontuacao) ? `${scan.pontuacao} de 100` : 'não rodou');

const p = (t, classe) => (t ? `<p${classe ? ` class="${classe}"` : ''}>${esc(t)}</p>` : '');
const lista = (itens, vazio = 'Nada informado.') => (itens && itens.length
  ? `<ul>${itens.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : p(vazio, 'suave'));
const bloco = (titulo, conteudo) => `<h4>${esc(titulo)}</h4>${conteudo}`;
const medida = (rotulo, valor, classe = '') => `<div class="medida ${classe}"><span class="rotulo">${esc(rotulo)}</span><strong>${esc(valor)}</strong></div>`;
const grade = (...medidas) => `<div class="grade">${medidas.filter(Boolean).join('')}</div>`;
const link = (url, t) => `<a href="${esc(url)}" rel="noopener noreferrer">${esc(t)}</a>`;

function fonte(origem) {
  const nome = `${origem.dono}/${origem.repo}`;
  return donoValido(origem.dono) && repoValido(origem.repo) ? link(`https://github.com/${nome}`, nome) : esc(nome);
}

function versaoAnalisada(origem) {
  const sha = String(origem.commit || '');
  if (!/^[0-9a-f]{7,40}$/i.test(sha) || !donoValido(origem.dono) || !repoValido(origem.repo)) return 'não informada';
  return link(`https://github.com/${origem.dono}/${origem.repo}/commit/${sha}`, sha.slice(0, 7));
}

const pagina = ({ titulo, descricao, corpo }) => `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(titulo)}</title>
<meta name="description" content="${esc(descricao)}">
<link rel="stylesheet" href="estilo.css">
</head>
<body>
${corpo}
</body>
</html>
`;

function secao(id, numeroETitulo, resumos, conteudo) {
  const nome = numeroETitulo.replace(/^\d+\. /, '');
  return `<section class="cartao detalhe" id="${id}"><h3>${esc(numeroETitulo)}</h3>${(resumos || []).map((t) => p(t, 'linha-resumo')).join('')}
<details class="secao"><summary class="mais"><span class="fechado">Mostrar mais <span aria-hidden="true">▼</span></span><span class="aberto">Mostrar menos <span aria-hidden="true">▲</span></span><span class="so-leitor">: ${esc(nome)}</span></summary>
<div class="completo">${conteudo}</div></details></section>`;
}

const metodoAntigo = (t) => Boolean(t) && Object.values(t.julgamento || {}).some((j) => !j.notas);

function cartaoResumo(r) {
  const s = r.resumo;
  const v = r.veredito;
  const t = r.teste;
  return `<section class="cartao resumo">
<p class="frase">${esc(s.frase)}</p>
<div class="caixa ${da(SELOS_VEREDITO, v.veredito, '')}"><p class="veredito">${esc(v.veredito)}</p><p>${esc(s.significado)}</p></div>
<h2>Antes de instalar, saiba que:</h2>
${s.riscos.length ? `<ul class="riscos">${s.riscos.map((x) => `<li class="${da(CLASSES_DE_RISCO, x.nivel, '')}">${esc(x.texto)}</li>`).join('')}</ul>`
    : p('Nenhum risco foi encontrado. Mesmo assim, nenhuma análise dá certeza total.')}
${s.maisAtencao ? `<p class="pequeno">${esc(s.maisAtencao === 1 ? 'Há mais 1 ponto' : `Há mais ${s.maisAtencao} pontos`)} de atenção em <a href="#seguranca">Segurança</a>, abaixo.</p>` : ''}
${s.contas.length ? `<p><strong>Você vai precisar de: </strong>${esc(s.contas.join(' '))}</p>` : ''}
${grade(
    medida('Nota do avaliador', `${v.nota} de 5`),
    medida('Risco no SkillSpector', risco(r.scan)),
    medida('Teste prático', t ? (t.completo ? (t.acionado ? 'feito' : 'feito, mas sem sinal de que o item foi usado') : 'não terminou') : r.bloqueios.length ? 'não é possível' : 'não feito'),
  )}
</section>`;
}

function secaoOQueE(r) {
  const a = r.auditoria;
  return secao('o-que-e', '1. O que é', r.resumo.secoes.oQueE, [
    p(a.o_que_e),
    bloco('O que faz', p(a.o_que_faz)),
    bloco('Finalidade', p(a.finalidade)),
    bloco('Para quem serve', p(a.para_quem)),
    `<p class="suave pequeno">Tipo: ${esc(r.item.tipo)}. Fonte: ${fonte(r.origem)}${r.origem.catalogo ? ' (catálogo oficial)' : ' (terceiro: confira o dono)'}. Versão analisada: ${versaoAnalisada(r.origem)}.</p>`,
  ].join(''));
}

function secaoAntes(r) {
  const a = r.auditoria;
  return secao('antes', '2. Antes de usar', r.resumo.secoes.antes, [
    bloco('O que roda no seu computador', lista(a.roda_no_computador, 'Nada roda sozinho.')),
    bloco('O que sai pela internet', lista(a.sai_pela_rede, 'Nada foi identificado.')),
    bloco('O que ele lê e escreve', lista(a.le_e_escreve)),
    bloco('Contas ou chaves exigidas', lista(a.contas_e_chaves, 'Nenhuma.')),
    bloco('Custo fora do Claude', p(a.custo_externo || 'Nenhum informado.')),
    bloco('Licença (regras de uso)', p(a.licenca || 'Não informada.')),
  ].join(''));
}

function secaoSeguranca(r) {
  const a = r.auditoria;
  const s = r.scan;
  const v = r.verificacoes;
  const cartaoAchado = (x) => {
    const [rotulo, classe] = da(NIVEIS, x.nivel, ['Achado', '']);
    return `<div class="caixa ${classe}"><h5>${esc(`${rotulo}: ${x.arquivo || 'geral'}${x.linha ? `, linha ${x.linha}` : ''}`)}</h5>
<p><strong>O que faz: </strong>${esc(x.o_que_faz)}</p><p><strong>Por que importa: </strong>${esc(x.por_que_importa)}</p><p><strong>Como reduzir: </strong>${esc(x.como_reduzir || 'não há solução indicada')}</p></div>`;
  };
  const noItem = v.achados.filter((x) => x.dentroDoItem);
  const fora = v.achados.length - noItem.length;
  const fixa = (x) => {
    const [rotulo, classe] = da(NIVEIS_FIXOS, x.nivel, ['Achado', '']);
    return `<div class="caixa ${classe}"><h5>${esc(`${rotulo}: ${x.arquivo}${x.linha ? `, linha ${x.linha}` : ''}`)}</h5>${p(x.explicacao)}</div>`;
  };
  const principais = a.achados.filter((x) => x.nivel !== 'informativo');
  const informativos = a.achados.filter((x) => x.nivel === 'informativo');
  const semVerde = v.achados.some((x) => x.nivel !== 'atencao');
  const classe = semVerde && a.veredito_seguranca === 'Seguro' ? '' : da(SELOS_SEGURANCA, a.veredito_seguranca, '');
  return secao('seguranca', '3. Segurança', r.resumo.secoes.seguranca, [
    grade(medida('Veredito da auditoria (IA)', a.veredito_seguranca, classe), medida('Risco no SkillSpector', risco(s))),
    p(a.justificativa_veredito),
    bloco('Verificações fixas do app', [
      p('Regras escritas no app, que não dependem de IA. Crítico leva a Descartar, grave impede o teste e atenção só informa.', 'suave pequeno'),
      noItem.length ? noItem.map(fixa).join('') : p('Nenhum achado nas regras fixas. Isso não prova que é seguro.', 'suave'),
      fora ? p(`Há ${fora} achado(s) de atenção em outras pastas do mesmo repositório, que não fazem parte deste item.`, 'pequeno suave') : '',
      v.achadosCortados ? p(`Há mais ${v.achadosCortados} achado(s) de menor gravidade que não aparecem aqui.`, 'pequeno suave') : '',
    ].join('')),
    p(`SkillSpector: severidade ${s.severidade}, recomendação ${s.recomendacao}, ${s.total} achado(s). Rodou sem usar modelo de IA.`, 'suave pequeno'),
    s.cortados ? p(`${s.cortados} alerta(s) de menor gravidade do SkillSpector foram cortados e não passaram pela auditoria.`, 'caixa alerta') : '',
    bloco('Achados da auditoria', principais.length ? principais.map(cartaoAchado).join('') : p('Nenhum achado de risco.', 'suave')),
    informativos.length ? `<details><summary>Ver observações sem risco (${informativos.length})</summary>${informativos.map(cartaoAchado).join('')}</details>` : '',
    a.avaliacao_skillspector.length ? `<details><summary>Ver o que a auditoria achou dos alertas do SkillSpector</summary><ul>${a.avaliacao_skillspector.map((x) => `<li><strong>${esc(`${x.regra} (${x.arquivo}): ${x.avaliacao}.`)}</strong> ${esc(x.motivo)}</li>`).join('')}</ul></details>` : '',
    bloco('Configuração segura', lista(a.configuracao_segura, 'Nenhum ajuste indicado.')),
  ].join(''));
}

function secaoTeste(r) {
  const t = r.teste;
  const como = p('Primeiro, o app baixou uma cópia do projeto sem rodar nada dele. Depois o SkillSpector examinou os arquivos e o Claude fez uma auditoria apenas lendo.');
  const bloqueado = r.bloqueios.length
    ? `<div class="caixa alerta"><p><strong>O teste prático está bloqueado:</strong></p>${lista(r.bloqueios)}</div>` : '';
  const conteudo = !t
    ? [como, p('O teste prático não foi feito.'), bloqueado]
    : [
      como,
      `<p><strong>${esc(`Teste prático de ${t.titulo}.`)}</strong> ${esc(t.como)}</p>`,
      p(`Quatro rodadas na ordem A1, B1, A2, B2. A = sem o plugin, B = com o plugin. Todas usaram o modelo ${t.modelo} no esforço ${t.esforco}, em pastas novas. Nas rodadas A e B, o Claude só podia ler e escrever arquivos da pasta do teste: não podia rodar programas nem acessar a internet.`),
      metodoAntigo(t) ? p(AVISO_METODO_ANTIGO, 'caixa alerta') : p('No fim, o Claude comparou as entregas sem saber qual tinha o plugin.'),
      t.completo ? '' : p(t.motivo, 'caixa ruim'),
      bloqueado,
    ];
  return secao('teste', '4. O que foi testado e como', r.resumo.secoes.teste, conteudo.join(''));
}

function tabelaDasRodadas(t) {
  const linhas = [
    ['Custo', (x) => dolar(x.custo)],
    ['Tokens', (x) => numero(x.tokens)],
    ['Duração', (x) => tempo(x.duracaoMs / 1000)],
    ['Linhas alteradas', (x) => numero(x.linhas)],
    ['Testes aprovados', (x) => `${x.testes.aprovados} de ${x.testes.total}`],
    ['Plugin acionado', (x) => (!x.comPlugin ? 'sem plugin' : x.acionado ? 'sim' : 'sem sinal direto')],
    ['Ações negadas', (x) => (x.negadas.length ? `${x.negadas.length} (${[...new Set(x.negadas)].join(', ')})` : '0')],
  ];
  return `<div class="rolagem" tabindex="0" role="region" aria-label="Tabela das rodadas"><table>
<thead><tr><th scope="col">Medida</th>${t.rodadas.map((x) => `<th scope="col">${esc(x.rotulo)}</th>`).join('')}</tr></thead>
<tbody>${linhas.map(([nome, valor]) => `<tr><th scope="row">${esc(nome)}</th>${t.rodadas.map((x) => `<td>${esc(valor(x))}</td>`).join('')}</tr>`).join('')}</tbody>
</table></div>`;
}

function secaoNumeros(r) {
  const t = r.teste;
  const auditoria = medida('Custo da auditoria', dolar(r.auditoria.custo_auditoria));
  const conteudo = !t
    ? [grade(auditoria), p('Sem teste prático, não há números de rodadas.', 'suave')]
    : [
      grade(
        t.completo && medida('Custo mediano sem (A)', dolar(t.custoMedianoA)),
        t.completo && medida('Custo mediano com (B)', dolar(t.custoMedianoB)),
        t.completo && medida('Custo com ÷ sem', t.razaoCusto === null ? 'não medido' : `${numero(t.razaoCusto)} vez`),
        medida('Custo total do teste', dolar(t.custoTotal)),
        auditoria,
      ),
      tabelaDasRodadas(t),
      t.rodadas.filter((x) => x.falha || x.testes.falhas.length).map((x) => `<p class="pequeno"><strong>${esc(x.rotulo)}: </strong>${esc([x.falha, x.testes.falhas.length ? `não passou: ${x.testes.falhas.join('; ')}` : ''].filter(Boolean).join(' '))}</p>`).join(''),
    ];
  return secao('numeros', '5. Números', r.resumo.secoes.numeros, conteudo.join(''));
}

function secaoNotas(r) {
  const v = r.veredito;
  const t = r.teste;
  const entregas = () => `<ul>${t.rodadas.filter((x) => Object.hasOwn(t.julgamento, x.rotulo)).map((x) => {
    const j = t.julgamento[x.rotulo];
    return `<li><strong>${esc(`${x.rotulo} (${x.comPlugin ? 'com' : 'sem'}), rótulo sorteado ${j.letra}, nota ${numero(j.nota)}${j.notas ? ` (notas dos julgamentos: ${j.notas.join(', ')})` : ''}.`)}</strong> ${esc(`Pontos fortes: ${j.pontos_fortes} Problemas: ${j.problemas}`)}</li>`;
  }).join('')}</ul>`;
  return secao('notas', '6. Notas e veredito', r.resumo.secoes.notas, [
    p(v.veredito, `caixa veredito ${da(SELOS_VEREDITO, v.veredito, '')}`),
    grade(
      medida(v.origemNota === 'teste' ? 'Nota do avaliador (teste)' : 'Nota do avaliador (sem teste)', `${v.nota} de 5`),
      medida('Nota do SkillSpector', risco(r.scan)),
      t && t.completo && medida('Qualidade média sem (A)', `${numero(t.mediaA)} de 5`),
      t && t.completo && medida('Qualidade média com (B)', `${numero(t.mediaB)} de 5`),
    ),
    `<p><strong>Regra que decidiu: </strong>${esc(v.regra)}</p>`,
    t ? p(v.aviso, 'suave') : '',
    t && t.completo ? [
      bloco('Ganhos que só apareceram com o plugin', lista(t.ganhos, 'Nenhum critério foi atendido só com o plugin.')),
      t.acionado ? '' : p('O plugin não foi acionado em nenhuma rodada com ele, então não se conclui que houve ganho.', 'caixa alerta'),
      bloco(metodoAntigo(t) ? 'Julgamento das entregas' : 'Julgamento às cegas, já revelado',
        (metodoAntigo(t) ? p(AVISO_METODO_ANTIGO, 'caixa alerta') : '') + entregas()),
      p(t.comparacao),
    ].join('') : '',
  ].join(''));
}

function secaoLimites(r) {
  const limites = [
    'A análise vale para a versão baixada. O projeto pode mudar depois.',
    'A auditoria é feita por um modelo de IA e o SkillSpector usa padrões. Os dois podem errar.',
    'O teste usa um exemplo pequeno e uma só categoria. Não mostra todos os usos.',
    'São só 2 rodadas de cada; pode variar.',
    'Só itens feitos de texto e imagens podem ser testados. Itens com programas, ganchos ou servidores não são testados.',
    'No teste, o Claude não roda programas. Instruções que dependem disso não são avaliadas.',
    'As verificações fixas procuram padrões conhecidos. Um ataque escrito de outro jeito pode passar.',
    'Plugins que agem sem aparecer (por exemplo, só mudando instruções) podem contar como não acionados.',
  ];
  return secao('limites', '7. Limites da análise', r.resumo.secoes.limites, [
    lista(limites),
    bloco('Arquivos que a auditoria não leu', lista(r.auditoria.arquivos_nao_lidos, 'A auditoria não informou arquivos deixados de fora.')),
  ].join(''));
}

function paginaDoRelatorio(r) {
  const nome = r.item.nome;
  return pagina({
    titulo: `${nome}: relatório do avaliador`,
    descricao: `Análise de ${nome} (${r.origem.dono}/${r.origem.repo}): ${r.veredito.veredito}, nota ${r.veredito.nota} de 5.`,
    corpo: `<header class="topo"><div class="miolo">
<p><a href="./">← Voltar</a></p>
<h1>${esc(nome)}</h1>
<p>${fonte(r.origem)}</p>
</div></header>
<main class="miolo">
<div class="caixa alerta aviso-versao" role="note"><p>Versão analisada: ${versaoAnalisada(r.origem)}. Data da análise: ${esc(data(r.criadoEm))}.</p>
<p>A análise foi feita por inteligência artificial e regras automáticas, e pode errar. Ela vale só para essa versão. Não é uma avaliação oficial nem tem ligação com os donos do projeto ou com a Anthropic.</p></div>
${cartaoResumo(r)}
<h2 class="titulo-detalhes">Detalhes da análise</h2>
<p class="suave pequeno">Cada parte tem um resumo. Use "Mostrar mais" para ler tudo sobre o assunto.</p>
${[secaoOQueE, secaoAntes, secaoSeguranca, secaoTeste, secaoNumeros, secaoNotas, secaoLimites].map((f) => f(r)).join('\n')}
<p><a href="./">← Voltar</a></p>
</main>`,
  });
}

function paginaInicial(itens) {
  const cartoes = [...itens]
    .sort((a, b) => a.dados.item.nome.localeCompare(b.dados.item.nome, 'pt-BR', { sensitivity: 'base' }) || a.slug.localeCompare(b.slug))
    .map(({ slug, dados: r }) => `<article class="cartao">
<h3>${esc(r.item.nome)}</h3>
<p class="suave pequeno">${fonte(r.origem)}</p>
<p>${esc(r.resumo.frase)}</p>
<p><span class="selo ${da(SELOS_VEREDITO, r.veredito.veredito, '')}">${esc(r.veredito.veredito)}</span> Nota ${esc(r.veredito.nota)} de 5</p>
<p class="pequeno">Risco no SkillSpector: ${esc(risco(r.scan))}. Data da análise: ${esc(data(r.criadoEm))}.</p>
<p><a href="${slug}.html">Ler o relatório<span class="so-leitor">: ${esc(r.item.nome)}</span></a></p>
</article>`).join('\n');
  const vereditos = Object.entries(SIGNIFICADO).map(([v, s]) => `<li><strong>${esc(v)}:</strong> ${esc(s)}</li>`).join('');
  return pagina({
    titulo: 'Relatórios do avaliador de plugins',
    descricao: 'Análises de plugins e skills do Claude Code, escolhidas à mão.',
    corpo: `<header class="topo"><div class="miolo">
<h1>Relatórios do avaliador de plugins</h1>
<p>O avaliador é um app que examina plugins e skills do Claude Code antes da instalação. Ele junta regras próprias, o SkillSpector e uma auditoria feita pelo Claude e, quando dá, um teste prático. Aqui estão alguns relatórios escolhidos à mão; eles podem errar e não são avaliações oficiais.</p>
<p>${link(`${REPOSITORIO}#readme`, 'Como usar o avaliador')}</p>
</div></header>
<main class="miolo">
<h2>Relatórios</h2>
${cartoes || '<p class="suave">Nenhum relatório no site por enquanto.</p>'}
<section class="cartao">
<h2>Como ler as notas</h2>
<ul>
<li><strong>Nota do avaliador:</strong> de 1 a 5, quanto maior melhor. Sem teste prático, ela vem só da auditoria.</li>
<li><strong>SkillSpector:</strong> de 0 a 100, em que menor é melhor. Ele procura padrões e pode dar alarme falso.</li>
<li><strong>Teste prático:</strong> quatro rodadas de uma mesma tarefa, duas sem e duas com o item, para ver se ele ajuda de verdade.</li>
</ul>
<h3>Vereditos</h3>
<ul>${vereditos}</ul>
</section>
</main>`,
  });
}

/* ---------- arquivos e comandos ---------- */

function criarSite({
  raiz = PROJETO,
  usuario = os.userInfo().username,
  pastaUsuario = os.homedir(),
  pastaProjeto = PROJETO,
} = {}) {
  const pastaSite = path.join(raiz, 'site');
  const pastaDocs = path.join(raiz, 'docs');
  const opcoes = { usuario, pastaUsuario, pastaProjeto };
  const pastas = [pastaProjeto, pastaUsuario, raiz];

  const lerJson = (arquivo) => {
    let conteudo;
    try { conteudo = fs.readFileSync(arquivo, 'utf8'); } catch { throw new Error(`Não consegui ler o arquivo ${arquivo}.`); }
    try { return JSON.parse(conteudo.replace(/^\uFEFF/, '')); } catch { throw new Error(`O arquivo ${arquivo} não é um JSON válido.`); }
  };

  const listarItens = () => (fs.existsSync(pastaSite) ? fs.readdirSync(pastaSite) : [])
    .filter((n) => n.endsWith('.json') && slugValido(n.slice(0, -5)))
    .sort()
    .map((n) => ({ slug: n.slice(0, -5), dados: lerJson(path.join(pastaSite, n)) }));

  // Monta todas as páginas na memória e passa a trava antes de qualquer gravação.
  const montar = (itens) => {
    const css = fs.readFileSync(path.join(PROJETO, 'publico', 'estilo.css'), 'utf8')
      + fs.readFileSync(path.join(PROJETO, 'site', 'complemento.css'), 'utf8');
    const arquivos = new Map([['estilo.css', css], ['.nojekyll', ''], ['index.html', '']]);
    for (const item of itens) {
      travar([item.slug, ...todosOsTextos(item.dados)], `site/${item.slug}.json`, opcoes);
      try { arquivos.set(`${item.slug}.html`, paginaDoRelatorio(item.dados)); } catch {
        throw new Error(`O arquivo site/${item.slug}.json está incompleto ou foi alterado. Inclua o relatório de novo.`);
      }
    }
    arquivos.set('index.html', paginaInicial(itens));
    for (const [nome, conteudo] of arquivos) travar([conteudo], `docs/${nome}`, opcoes);
    return arquivos;
  };

  const gravar = (arquivos) => {
    fs.mkdirSync(pastaDocs, { recursive: true });
    for (const [nome, conteudo] of arquivos) fs.writeFileSync(path.join(pastaDocs, nome), conteudo);
  };

  const gerar = () => {
    const itens = listarItens();
    gravar(montar(itens));
    return itens.map((i) => i.slug);
  };

  const incluir = (caminho) => {
    const limpo = mapearTextos(limparRelatorio(lerJson(caminho)), (s) => trocarCaminhos(s.replace(/\\"/g, '"'), pastas));
    const slug = criarSlug(limpo.origem.dono, limpo.origem.repo, limpo.item.nome);
    const arquivos = montar([...listarItens().filter((i) => i.slug !== slug), { slug, dados: limpo }]);
    fs.mkdirSync(pastaSite, { recursive: true });
    fs.writeFileSync(path.join(pastaSite, `${slug}.json`), `${JSON.stringify(limpo, null, 2)}\n`);
    gravar(arquivos);
    return slug;
  };

  const retirar = (slug) => {
    if (!slugValido(slug)) throw new Error('Nome inválido. Use só letras minúsculas, números e hífen.');
    const arquivo = path.join(pastaSite, `${slug}.json`);
    if (!fs.existsSync(arquivo)) throw new Error(`Não há nenhum item "${slug}" no site.`);
    // Monta sem ler o item que vai sair, mesmo que o arquivo dele esteja estragado.
    const outros = fs.readdirSync(pastaSite)
      .filter((n) => n.endsWith('.json') && n !== `${slug}.json` && slugValido(n.slice(0, -5)))
      .sort()
      .map((n) => ({ slug: n.slice(0, -5), dados: lerJson(path.join(pastaSite, n)) }));
    const arquivos = montar(outros);
    fs.rmSync(arquivo);
    fs.rmSync(path.join(pastaDocs, `${slug}.html`), { force: true });
    gravar(arquivos);
    return slug;
  };

  return { incluir, retirar, gerar };
}

module.exports = { criarSite, limparRelatorio, trocarCaminhos, problemasEm, criarSlug, AVISO_METODO_ANTIGO };
