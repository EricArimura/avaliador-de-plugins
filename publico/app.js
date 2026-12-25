'use strict';
// Todo texto de fora (repositório, API ou modelo) entra na tela apenas como texto (textContent).

const TOKEN = document.querySelector('meta[name="token"]').content;
const tela = document.getElementById('tela');
const janela = document.getElementById('janela');
const aviso = document.getElementById('aviso');

let aba = 'avaliar';
let aberto = null; // id do relatório na tela
let relogio = null;
let ultimaBusca = null;

/* ---------- utilidades ---------- */

function h(marca, atributos, ...filhos) {
  const el = document.createElement(marca);
  for (const [k, v] of Object.entries(atributos || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const f of filhos.flat(Infinity)) {
    if (f !== null && f !== undefined && f !== false && f !== '') el.append(f instanceof Node ? f : String(f));
  }
  return el;
}

const botao = (texto, aoClicar, atributos = {}) => h('button', { type: 'button', onclick: aoClicar, ...atributos }, texto);
const linkExterno = (url, texto) => (/^https:\/\//.test(url || '') ? h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, texto) : h('span', null, texto));
const lista = (itens, vazio = 'Nada informado.') => (itens && itens.length ? h('ul', null, itens.map((i) => h('li', null, i))) : h('p', { class: 'suave' }, vazio));
const dolar = (n) => (Number.isFinite(n) ? `US$ ${n.toFixed(n < 0.1 ? 3 : 2).replace('.', ',')}` : 'não medido');
const numero = (n) => (Number.isFinite(n) ? n.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) : 'não medido');
const tamanho = (b) => (b < 1024 ? `${b} B` : b < 1048576 ? `${numero(Math.round(b / 102.4) / 10)} KB` : `${numero(Math.round(b / 104857.6) / 10)} MB`);
const tempo = (s) => (s < 60 ? `${Math.round(s)} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`);
const data = (iso) => (iso ? new Date(iso).toLocaleDateString('pt-BR') : 'não informada');

function avisar(texto) {
  aviso.textContent = texto;
  aviso.hidden = false;
  clearTimeout(avisar.t);
  avisar.t = setTimeout(() => { aviso.hidden = true; }, 7000);
}

async function api(caminho, metodo = 'GET', corpo) {
  let resposta;
  try {
    resposta = await fetch(caminho, {
      method: metodo,
      headers: { 'X-Token': TOKEN, ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
  } catch {
    throw new Error('O app está desligado. Abra o iniciar.cmd de novo e recarregue esta página.');
  }
  const dados = await resposta.json().catch(() => ({}));
  if (!resposta.ok) throw new Error(dados.erro || 'Algo deu errado.');
  return dados;
}

const tentar = (fn) => async (...args) => {
  try { await fn(...args); } catch (e) { avisar(e.message); }
};

/* ---------- "?" de ajuda ---------- */

const AJUDA = {
  nota: ['Nota de 1 a 5 dada por regras do app.', 'Resumir se vale a pena. Vem do teste prático ou, sem teste, só da auditoria.', 'Maior é melhor.'],
  skillspector: ['Pontuação de risco, de 0 a 100, de um programa que procura padrões perigosos nos arquivos.', 'Achar sinais de risco. Ele pode errar: por isso a auditoria confere cada achado.', 'Menor é melhor.'],
  seguranca: ['Resposta da auditoria feita pelo Claude, que só lê os arquivos.', 'Dizer se o plugin é seguro, seguro com ressalvas ou se não deve ser instalado.', '"Seguro" é o melhor.'],
  custo: ['Valor estimado em dólares, pelo preço da API.', 'Comparar quanto trabalho cada opção exige. Na assinatura você não paga esse valor à parte: ele consome o limite de uso do seu plano.', 'Menor é melhor.'],
  razao: ['Custo mediano com o plugin dividido pelo custo mediano sem ele.', 'Saber se o plugin encarece o trabalho. 1,5 significa 50% mais caro.', 'Menor é melhor. Até 1,5 é aceito para a nota 5.'],
  tokens: ['Pedaços de texto que o modelo leu e escreveu, incluindo o que veio da memória temporária (cache).', 'Medir o volume de trabalho.', 'Menor é melhor, se a entrega for igual.'],
  duracao: ['Tempo que o Claude levou para terminar.', 'Comparar a velocidade.', 'Menor é melhor.'],
  linhas: ['Linhas incluídas mais linhas removidas nos arquivos.', 'Mostrar o tamanho da mudança.', 'Não há melhor: menos costuma ser mais simples, desde que resolva.'],
  testes: ['Verificações automáticas, iguais nas quatro rodadas, que o Claude não vê. Quem roda é o app, sem rede e sem gravar arquivos.', 'Conferir se a entrega funciona.', 'Maior é melhor.'],
  acionado: ['Se apareceu algum sinal de que o plugin foi usado na rodada.', 'Sem uso, não dá para dizer que uma melhora veio dele.', '"Sim" é o esperado nas rodadas com o plugin.'],
  negadas: ['Ações que o Claude tentou e foram bloqueadas.', 'Mostrar se algo tentou fazer o que não devia. No teste, o Claude só pode mexer em arquivos da pasta do teste.', 'Menor é melhor.'],
  qualidade: ['Nota de 1 a 5 para cada entrega, dada sem saber qual usou o plugin.', 'Evitar que o nome do plugin influencie a avaliação.', 'Maior é melhor.'],
  estrelas: ['Quantas pessoas marcaram o repositório no GitHub.', 'Dar uma ideia de popularidade. Não garante segurança.', 'Maior costuma indicar mais uso.'],
  pratico: ['Quatro rodadas do Claude: duas sem o item e duas com ele.', 'Ver se ele ajuda de verdade. Itens com programas ou que pedem conta não são testados.', 'Feito é melhor: a nota passa a vir de um resultado real.'],
  tamanho: ['Espaço que a cópia baixada ocupa no seu computador.', 'Ajudar a decidir quando apagar.', 'Menor ocupa menos espaço.'],
};

let balao = null;
function fecharBalao(devolverFoco) {
  if (!balao) return;
  balao.el.remove();
  balao.dono.setAttribute('aria-expanded', 'false');
  if (devolverFoco) balao.dono.focus();
  balao = null;
}
function ajuda(chave) {
  const [oQue, paraQue, melhor] = AJUDA[chave];
  const b = botao('?', (ev) => {
    ev.stopPropagation();
    const eraEste = balao && balao.dono === b;
    fecharBalao();
    if (eraEste) return;
    const el = h('div', { class: 'balao', role: 'note' },
      h('p', null, h('strong', null, 'O que é: '), oQue),
      h('p', null, h('strong', null, 'Para que serve: '), paraQue),
      h('p', null, h('strong', null, 'Como ler: '), melhor));
    // Dentro de uma janela aberta, o balão precisa ficar dentro dela.
    const base = b.closest('dialog') || document.body;
    base.append(el);
    const r = b.getBoundingClientRect();
    const esquerda = Math.min(Math.max(8, r.right - el.offsetWidth), document.documentElement.clientWidth - el.offsetWidth - 8);
    el.style.left = `${esquerda + window.scrollX}px`;
    el.style.top = `${r.bottom + 6 + window.scrollY}px`;
    b.setAttribute('aria-expanded', 'true');
    balao = { el, dono: b };
  }, { class: 'ajuda', 'aria-label': 'O que é isto?', 'aria-expanded': 'false' });
  return b;
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && balao) { e.preventDefault(); fecharBalao(true); } });
document.addEventListener('click', (e) => { if (balao && !balao.el.contains(e.target)) fecharBalao(); });
window.addEventListener('resize', () => fecharBalao());

const medida = (rotulo, valor, chave, classe = '') => h('div', { class: `medida ${classe}` },
  h('span', { class: 'rotulo' }, rotulo), h('strong', null, valor), ajuda(chave));

/* ---------- janelas ---------- */

function abrirJanela(...conteudo) {
  fecharBalao();
  janela.replaceChildren(...conteudo.flat().filter(Boolean));
  if (!janela.open) janela.showModal();
  janela.scrollTop = 0;
}
const fecharJanela = () => janela.close();
const tituloJanela = (texto) => h('h2', { id: 'janela-titulo' }, texto);

function confirmarApagar(id, nome, bytes, depois) {
  abrirJanela(
    tituloJanela('Apagar a cópia baixada?'),
    h('p', null, `Será apagada do seu computador a cópia de "${nome}" (${tamanho(bytes)}), com as pastas de teste, se houver.`),
    h('p', null, 'O relatório e a sua escolha continuam salvos. Isso não desinstala nada do Claude Code.'),
    h('div', { class: 'botoes' },
      botao('Cancelar', fecharJanela, { autofocus: true }),
      botao('Apagar a cópia', tentar(async () => {
        await api(`/api/relatorios/${id}/copia`, 'DELETE', { confirmado: true });
        fecharJanela();
        avisar('Cópia apagada.');
        await depois();
      }), { class: 'perigo' })),
  );
}

const ONDE = { claude: 'Cole dentro do Claude (depois de abrir o claude)', powershell: 'Cole no PowerShell' };

function comando(c) {
  const copiar = botao('Copiar', async () => {
    try {
      await navigator.clipboard.writeText(c.texto);
      copiar.textContent = 'Copiado';
      setTimeout(() => { copiar.textContent = 'Copiar'; }, 2000);
    } catch { avisar('Não foi possível copiar. Selecione o texto e use Ctrl+C.'); }
  });
  return h('div', null,
    h('p', { class: 'pequeno' }, `${c.rotulo}. `, h('span', { class: 'suave' }, `${ONDE[c.onde]}.`)),
    h('div', { class: 'comando' }, h('code', null, c.texto), copiar));
}

function abrirPassoAPasso(r) {
  const i = r.instalacao;
  const a = r.auditoria;
  const ruim = r.veredito.veredito === 'Descartar';
  const inicio = [
    h('h2', { id: 'janela-titulo', tabindex: '-1', autofocus: true }, `Como instalar: ${r.item.nome}`),
    ruim && h('p', { class: 'caixa ruim' }, 'Atenção: o veredito deste item é "Descartar". A recomendação é não instalar.'),
    h('p', null, 'O app não instala nada sozinho. Você faz os passos abaixo, se quiser.'),
  ];
  const fim = h('div', { class: 'botoes' }, botao('Fechar', fecharJanela, { class: 'principal' }));
  if (!i.certo && (r.verificacoes?.achados || []).some((x) => x.nivel === 'critico')) {
    abrirJanela(...inicio, h('p', { class: 'caixa ruim' }, i.motivo), fim);
    return;
  }
  if (!i.certo) {
    abrirJanela(...inicio,
      h('p', { class: 'caixa alerta' }, `Não foi possível montar os comandos com certeza. ${i.motivo}`),
      i.reavaliar
        ? h('div', { class: 'botoes' }, botaoReavaliar(r.id, 'Avaliar a versão atual'))
        : h('p', null, 'Siga as instruções oficiais do projeto: ', linkExterno(i.link, i.link || 'endereço não confirmado')),
      fim);
    return;
  }
  const claudeAntes = i.comandos.every((c) => c.onde === 'claude');
  const primeiroDoClaude = i.comandos.find((c) => c.onde === 'claude');
  abrirJanela(...inicio,
    r.veredito.veredito === 'Análise incompleta' && h('p', { class: 'caixa alerta' }, 'Atenção: a análise deste item está incompleta. Não considere que ele é seguro.'),
    i.versao && h('p', { class: 'caixa' }, h('strong', null, 'Versão que será instalada: '), `${i.versao}.`),
    i.avisos.map((t) => h('p', { class: 'caixa alerta' }, t)),
    i.reavaliar && h('div', { class: 'botoes' }, botaoReavaliar(r.id, 'Avaliar a versão atual')),
    h('p', { class: 'pequeno suave' }, 'GitHub é um site onde programadores guardam e compartilham o código dos seus projetos. ',
      linkExterno(i.link, 'Ver este projeto no GitHub'), `. A análise foi feita na versão ${String(r.origem.commit || '').slice(0, 7)}.`),
    h('ol', { class: 'passos' },
      h('li', null, h('h4', null, 'Abra o PowerShell na pasta do seu projeto'),
        h('p', null, 'No Windows, abra a pasta do projeto, clique na barra de endereço, digite powershell e aperte Enter.'),
        window.ilustracao('Windows PowerShell', [['PS C:\\Users\\voce\\meu-projeto>', true]], 'a janela do PowerShell já aberta na pasta do projeto.')),
      claudeAntes && h('li', null, h('h4', null, 'Abra o Claude Code'),
        comando({ onde: 'powershell', rotulo: 'Digite e aperte Enter', texto: 'claude' }),
        window.ilustracao('Windows PowerShell', [['PS C:\\...\\meu-projeto> claude', true], ['Bem-vindo ao Claude Code'], ['>']], 'o comando claude abre o Claude Code.')),
      h('li', null, h('h4', null, claudeAntes ? 'Digite os comandos, um de cada vez' : 'Rode os comandos, um de cada vez'),
        i.comandos.map(comando),
        primeiroDoClaude
          ? window.ilustracao('Claude Code', [[`> ${primeiroDoClaude.texto}`, true], ['Aperte Enter e aguarde a resposta']], 'onde colar o comando.')
          : window.ilustracao('Windows PowerShell', [['PS C:\\...\\meu-projeto> (cole o comando)', true], ['PS C:\\...\\meu-projeto>']], 'se nada aparecer de erro, o comando funcionou.')),
      h('li', null, h('h4', null, 'Confira se deu certo'),
        !claudeAntes && h('p', null, 'Abra o Claude Code digitando claude na mesma janela.'),
        i.conferir.map(comando),
        window.ilustracao('Claude Code', [[`> ${i.conferir[0].texto}`], [`✓ ${r.item.nome}`, true]], 'o nome deve aparecer na lista.')),
      h('li', null, h('h4', null, 'Use com segurança'),
        lista(a.configuracao_segura, 'A auditoria não indicou ajustes especiais.')),
      h('li', null, h('h4', null, 'Se quiser desinstalar'),
        i.desinstalar.map(comando),
        a.como_desinstalar.length ? [h('p', { class: 'pequeno' }, 'Cuidados extras apontados pela auditoria:'), lista(a.como_desinstalar)] : null)),
    fim);
}

function confirmarTeste(r) {
  const e = r.estimativa;
  const extra = r.bloqueio.segundaConfirmacao;
  const marca = h('input', { type: 'checkbox', id: 'segunda' });
  const iniciar = botao('Começar o teste', tentar(async () => {
    await api(`/api/relatorios/${r.id}/teste`, 'POST', { confirmado: true, segundaConfirmacao: extra && marca.checked });
    fecharJanela();
    await mostrarAvaliar();
  }), { class: 'principal', disabled: extra });
  marca.addEventListener('change', () => { iniciar.disabled = !marca.checked; });
  abrirJanela(
    tituloJanela('Fazer o teste prático?'),
    h('p', null, `Categoria: ${e.categoria}. ${e.como}`),
    h('p', null, `Serão ${e.rodadas} rodadas (${e.conversas} conversas com o Claude) e 3 julgamentos às cegas. Pode levar vários minutos.`),
    h('p', null, `Custo estimado: no máximo ${dolar(e.limiteUSD)} `, ajuda('custo'), ' O gasto real costuma ser menor que esse limite.'),
    h('p', { class: 'caixa alerta' }, 'O Claude vai seguir as instruções deste item de verdade, mas sem poder rodar programas, acessar a internet ou abrir sua pasta de usuário. Essa proteção reduz o risco, não acaba com ele.'),
    extra && h('p', { class: 'caixa ruim' },
      h('label', null, marca, r.scan.erro
        ? ' O SkillSpector não funcionou nesta análise. Li o relatório e quero testar mesmo assim.'
        : ' O SkillSpector recomenda não instalar, mas a auditoria discorda. Li os achados e quero testar mesmo assim.')),
    h('div', { class: 'botoes' }, botao('Voltar', fecharJanela, { autofocus: true }), iniciar),
  );
}

// Continua uma análise incompleta, só com o que faltou ler.
function confirmarContinuar(r) {
  const { faltam, limiteUSD } = r.continuacao;
  abrirJanela(
    tituloJanela('Continuar a leitura?'),
    h('p', null, `${faltam === 1 ? 'Falta 1 arquivo' : `Faltam ${faltam} arquivos`}. O Claude vai ler só o que faltou, sem repetir o que já leu.`),
    h('p', null, `Custo: no máximo ${dolar(limiteUSD)} a mais `, ajuda('custo'), ' Pode levar alguns minutos.'),
    h('p', { class: 'suave' }, 'Os riscos já encontrados continuam no relatório. Em itens grandes, pode ser preciso continuar mais de uma vez.'),
    h('div', { class: 'botoes' }, botao('Voltar', fecharJanela, { autofocus: true }), botao('Continuar a leitura', tentar(async () => {
      await api(`/api/relatorios/${r.id}/continuar`, 'POST', { confirmado: true });
      fecharJanela();
      await mostrarAvaliar();
    }), { class: 'principal' })),
  );
}

/* ---------- navegação ---------- */

function marcarAba() {
  for (const b of document.querySelectorAll('[data-aba]')) {
    if (b.dataset.aba === aba) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
}

async function contarAbas() {
  const { relatorios } = await api('/api/relatorios');
  for (const el of document.querySelectorAll('[data-conta]')) {
    const n = relatorios.filter((r) => r.decisao === el.dataset.conta).length;
    el.textContent = n || '';
  }
  return relatorios;
}

function irPara(nova) {
  clearTimeout(relogio);
  fecharBalao();
  aba = nova;
  aberto = null;
  marcarAba();
  return nova === 'avaliar' ? mostrarAvaliar() : mostrarAba(nova);
}
for (const b of document.querySelectorAll('[data-aba]')) b.addEventListener('click', tentar(() => irPara(b.dataset.aba)));

/* ---------- tela Avaliar ---------- */

const SELOS_VEREDITO = { Manter: 'bom', 'Manter, provisório': 'alerta', Descartar: 'ruim', 'Análise incompleta': 'alerta' };
const textoDaNota = (n) => (n === null || n === undefined ? 'Sem nota' : `Nota ${n} de 5`);

// Inicia uma nova análise da versão atual.
async function reavaliar(id) {
  await api(`/api/relatorios/${id}/reavaliar`, 'POST', {});
  if (janela.open) fecharJanela();
  await mostrarAvaliar();
}
const botaoReavaliar = (id, texto = 'Reavaliar') => botao(texto, tentar(() => reavaliar(id)));
const selo = (texto, classe = '') => h('span', { class: `selo ${classe}` }, texto);

function linhaRelatorio(r, depois) {
  const decisoes = [['sim', 'Vou instalar'], ['nao', 'Não quero'], ['talvez', 'Talvez']];
  return h('article', { class: 'cartao item' },
    h('div', null,
      h('h3', null, r.nome),
      h('p', { class: 'suave pequeno' }, `${r.repo} · analisado em ${data(r.criadoEm)}`),
      h('p', null, selo(r.veredito, SELOS_VEREDITO[r.veredito] || ''), ` ${textoDaNota(r.nota)}`),
      r.decisao && h('div', { class: 'botoes', role: 'group', 'aria-label': `Mudar a escolha de ${r.nome}` },
        decisoes.map(([v, texto]) => botao(texto, tentar(async () => {
          await api(`/api/relatorios/${r.id}/decisao`, 'POST', { decisao: v, resumido: true });
          await depois();
        }), { 'aria-pressed': String(r.decisao === v) })))),
    h('div', { class: 'botoes' },
      botao('Abrir relatório', tentar(() => mostrarRelatorio(r.id)), { class: 'principal' }),
      r.decisao === 'sim' && botao('Passo a passo', tentar(async () => abrirInstalacao(await api(`/api/relatorios/${r.id}`)))),
      r.copia.existe && botao(`Apagar cópia (${tamanho(r.copia.bytes)})`, () => confirmarApagar(r.id, r.nome, r.copia.bytes, depois), { class: 'perigo' })));
}

async function mostrarAba(decisao) {
  const relatorios = (await contarAbas()).filter((r) => r.decisao === decisao);
  const titulos = { sim: 'Vou instalar', nao: 'Não quero', talvez: 'Talvez' };
  tela.replaceChildren(
    h('h2', null, titulos[decisao]),
    relatorios.length
      ? h('div', null, relatorios.map((r) => linhaRelatorio(r, () => mostrarAba(decisao))))
      : h('p', { class: 'cartao suave' }, 'Nada aqui ainda. Os itens aparecem depois que você responde "Deseja instalar?" no fim de um relatório.'));
}

const PROGRAMAS = {
  git: ['Git', 'Baixa os repositórios. Instale em git-scm.com.'],
  claude: ['Claude Code', 'Faz a auditoria e o teste. Instale e entre na sua conta antes de usar o app.'],
  skillspector: ['SkillSpector', 'Procura padrões perigosos. É uma ferramenta da NVIDIA publicada no GitHub.'],
};

function telaDeEntrada(programas) {
  const campo = h('input', { type: 'text', id: 'entrada', placeholder: 'Link do GitHub ou nome', autocomplete: 'off', maxlength: '500' });
  const resultados = h('div', { id: 'resultados' });
  const enviar = tentar(async (ev) => {
    ev.preventDefault();
    const texto = campo.value.trim();
    if (!texto) return avisar('Escreva um link ou um nome.');
    if (/^https?:|github\.com/i.test(texto)) {
      await api('/api/avaliar', 'POST', { link: texto });
      ultimaBusca = null;
      return mostrarAvaliar();
    }
    resultados.replaceChildren(h('p', { class: 'cartao' }, 'Procurando no catálogo oficial e no GitHub...'));
    try {
      ultimaBusca = await api('/api/buscar', 'POST', { nome: texto });
    } catch (e) {
      resultados.replaceChildren();
      throw e;
    }
    mostrarCandidatos(resultados, ultimaBusca);
  });
  if (ultimaBusca) mostrarCandidatos(resultados, ultimaBusca);
  return [
    h('section', { class: 'cartao' },
      h('h2', null, h('label', { for: 'entrada' }, 'O que você quer avaliar?')),
      h('form', { class: 'campo', onsubmit: enviar }, campo, h('button', { type: 'submit', class: 'principal' }, 'Avaliar')),
      h('p', { class: 'suave pequeno' }, 'Exemplos: https://github.com/blader/napkin ou um nome, como notion, github ou canva.'),
      h('p', { class: 'suave pequeno' }, 'A análise usa o limite do seu plano do Claude. O teste prático só começa se você pedir.')),
    resultados,
    h('section', { class: 'cartao' },
      h('h3', null, 'Programas neste computador'),
      h('ul', null, Object.entries(PROGRAMAS).map(([chave, [nome, explicacao]]) => h('li', null,
        `${nome} `, programas[chave] ? selo('encontrado', 'bom') : selo('não encontrado', 'ruim'),
        !programas[chave] && h('span', { class: 'suave' }, ` ${explicacao}`))))),
  ];
}

function mostrarCandidatos(onde, { candidatos, avisos }) {
  onde.replaceChildren(
    ...avisos.map((a) => h('p', { class: 'caixa alerta' }, a)),
    h('h2', null, candidatos.length ? 'Qual destes você quer avaliar?' : 'Nada foi encontrado. Tente outro nome ou cole o link.'),
    ...candidatos.map((c) => h('article', { class: 'cartao item' },
      h('div', null,
        h('h3', null, c.nome, ' ', c.catalogo ? selo('Catálogo oficial', 'bom') : selo('Terceiro: confira o dono', 'alerta')),
        h('p', null, c.descricao || 'Sem descrição.'),
        h('p', { class: 'pequeno suave' }, 'Dono: ', linkExterno(`https://github.com/${c.dono}/${c.repo}`, `${c.dono}/${c.repo}`), c.pasta ? ` (pasta ${c.pasta})` : ''),
        h('p', { class: 'pequeno suave' },
          c.estrelas === null ? 'Estrelas: não consultadas' : `Estrelas: ${numero(c.estrelas)}`, ' ', ajuda('estrelas'),
          ` · Licença: ${c.licenca} · Última atualização: ${data(c.atualizado)}`,
          c.arquivado ? [' · ', selo('Arquivado: sem manutenção', 'ruim')] : '')),
      h('div', { class: 'botoes' }, botao('Avaliar este', tentar(async () => {
        await api('/api/avaliar', 'POST', { candidato: c.indice });
        ultimaBusca = null;
        await mostrarAvaliar();
      }), { class: 'principal' })))));
}

function telaDeTrabalho(t) {
  if (t.estado === 'escolher') {
    return [h('section', { class: 'cartao' },
      h('h2', null, 'Este repositório tem mais de um item'),
      h('p', null, 'Escolha qual você quer avaliar.'),
      t.itens.map((i) => h('article', { class: 'cartao item' },
        h('div', null, h('h3', null, i.nome, ' ', selo(i.tipo)), h('p', { class: 'pequeno suave' }, i.pasta || 'pasta principal'), h('p', null, i.descricao)),
        h('div', { class: 'botoes' }, botao('Escolher', tentar(async () => {
          await api('/api/escolher', 'POST', { indice: i.indice });
          await mostrarAvaliar();
        }))))),
      botao('Cancelar', tentar(cancelar), { class: 'perigo' }))];
  }
  return [h('section', { class: 'cartao', 'aria-live': 'polite' },
    h('h2', null, { teste: 'Teste prático em andamento', leitura: 'Continuando a leitura' }[t.tipo] || 'Análise em andamento'),
    h('ol', { class: 'etapas' }, t.etapas.map((e) => h('li', { class: e.estado }, e.nome))),
    h('p', { class: 'suave', id: 'tempo' }, `Tempo: ${tempo(t.segundos)}`),
    h('p', { class: 'suave pequeno' }, 'Você pode deixar esta página aberta enquanto espera.'),
    botao('Cancelar', tentar(cancelar), { class: 'perigo' }))];
}

async function cancelar() {
  await api('/api/cancelar', 'POST', {});
  await mostrarAvaliar();
}

// Acompanha o trabalho e abre o relatório quando ele termina.
let acompanhando = null;
async function mostrarAvaliar() {
  clearTimeout(relogio);
  aba = 'avaliar';
  aberto = null;
  marcarAba();
  const { programas, trabalho: t } = await api('/api/estado');
  const relatorios = await contarAbas();
  if (aba !== 'avaliar' || aberto) return;
  const emAndamento = t && ['rodando', 'escolher'].includes(t.estado);
  if (emAndamento) {
    acompanhando = t.inicio;
    tela.replaceChildren(...telaDeTrabalho(t));
    if (t.estado === 'rodando') relogio = setTimeout(tentar(atualizarTrabalho), 1000);
    return;
  }
  if (t && acompanhando === t.inicio) {
    acompanhando = null;
    if (t.estado === 'pronto') return mostrarRelatorio(t.relatorioId);
    avisar(t.mensagem || 'O trabalho parou.');
  }
  const pendentes = relatorios.filter((r) => !r.decisao);
  tela.replaceChildren(...[
    t && t.estado === 'erro' && h('p', { class: 'caixa ruim' }, `O último trabalho parou: ${t.mensagem}`),
    ...telaDeEntrada(programas),
    pendentes.length && h('section', null, h('h2', null, 'Aguardando sua decisão'), pendentes.map((r) => linhaRelatorio(r, mostrarAvaliar))),
  ].filter(Boolean));
}

let ultimaEtapa = '';
async function atualizarTrabalho() {
  const { trabalho: t } = await api('/api/estado');
  if (aba !== 'avaliar' || aberto) return;
  const etapa = t ? t.estado + t.etapas.map((e) => e.estado).join() : '';
  if (!t || t.estado !== 'rodando' || etapa !== ultimaEtapa) {
    ultimaEtapa = etapa;
    return mostrarAvaliar();
  }
  const el = document.getElementById('tempo');
  if (el) el.textContent = `Tempo: ${tempo(t.segundos)}`;
  relogio = setTimeout(tentar(atualizarTrabalho), 1000);
}

/* ---------- relatório ---------- */

// Cada seção mostra o próprio resumo. "Mostrar mais" abre o texto completo e "Mostrar menos" fecha.
let resumos = {}; // resumos das seções do relatório aberto
let numeroDaSecao = 0;
function secao(chave, titulo, ...conteudo) {
  const id = `secao-${++numeroDaSecao}`;
  const completo = h('div', { id, class: 'completo', hidden: true }, ...conteudo);
  const cartao = h('section', { class: 'cartao detalhe' }, h('h3', null, titulo),
    (resumos[chave] || []).filter(Boolean).map((t) => h('p', { class: 'linha-resumo' }, t)), completo);
  const alternar = botao('', () => {
    const abrir = completo.hidden;
    completo.hidden = !abrir;
    pintar();
    if (!abrir && cartao.getBoundingClientRect().top < 0) cartao.scrollIntoView(); // volta ao começo da seção
  }, { class: 'mais', 'aria-controls': id });
  const pintar = () => {
    alternar.replaceChildren(completo.hidden ? 'Mostrar mais ' : 'Mostrar menos ', h('span', { 'aria-hidden': 'true' }, completo.hidden ? '▼' : '▲'));
    alternar.setAttribute('aria-expanded', String(!completo.hidden));
    alternar.setAttribute('aria-label', `${completo.hidden ? 'Mostrar mais' : 'Mostrar menos'}: ${titulo.replace(/^\d+\. /, '')}`);
  };
  pintar();
  cartao.append(alternar);
  return cartao;
}
const listaDeRiscos = (riscos) => h('ul', { class: 'riscos' }, riscos.map((x) => h('li', { class: x.nivel }, x.texto)));

// O essencial, sempre visível no topo.
function cartaoResumo(r) {
  const s = r.resumo;
  const v = r.veredito;
  return h('section', { class: 'cartao resumo' },
    h('h2', null, r.item.nome),
    h('p', null, s.frase),
    h('div', { class: `caixa ${SELOS_VEREDITO[v.veredito] || ''}` },
      h('p', { class: 'veredito' }, v.veredito), h('p', null, s.significado)),
    h('h3', null, 'Antes de instalar, saiba que:'),
    s.riscos.length ? listaDeRiscos(s.riscos) : h('p', null, 'Nenhum risco foi encontrado. Mesmo assim, nenhuma análise dá certeza total.'),
    s.maisAtencao ? h('p', { class: 'pequeno' }, `${s.maisAtencao === 1 ? 'Há mais 1 ponto' : `Há mais ${s.maisAtencao} pontos`} de atenção em "Segurança", abaixo.`) : null,
    s.contas.length ? h('p', null, h('strong', null, 'Você vai precisar de: '), s.contas.join(' ')) : null,
    h('div', { class: 'grade' },
      medida('Nota do avaliador', v.nota === null ? 'sem nota' : `${v.nota} de 5`, 'nota'),
      medida('Risco no SkillSpector', r.scan.erro ? 'não rodou' : `${r.scan.pontuacao} de 100`, 'skillspector'),
      medida('Teste prático', r.teste ? (r.teste.completo ? 'feito' : 'não terminou') : r.bloqueio.bloqueios.length ? 'não é possível' : 'não feito', 'pratico')),
    (r.incompleto || []).length ? h('div', { class: 'botoes' },
      r.continuacao && botao('Continuar a leitura', () => confirmarContinuar(r), { class: 'principal' }), botaoReavaliar(r.id, 'Reavaliar do zero')) : null,
    !r.teste && !r.bloqueio.bloqueios.length ? h('div', { class: 'botoes' }, botao('Fazer o teste prático', () => confirmarTeste(r))) : null);
}

// Quem quer instalar precisa passar pelos riscos, mesmo que não tenha lido o relatório.
function abrirInstalacao(r) {
  const { riscos } = r.resumo;
  if (!riscos.length) { abrirPassoAPasso(r); return; }
  const seguir = botao('Ver o passo a passo', () => abrirPassoAPasso(r), { class: 'principal', disabled: true });
  const marca = h('input', { type: 'checkbox', id: 'li-riscos', onchange: () => { seguir.disabled = !marca.checked; } });
  abrirJanela(
    h('h2', { id: 'janela-titulo', tabindex: '-1', autofocus: true }, `Antes de instalar: ${r.item.nome}`),
    h('p', { class: `caixa ${SELOS_VEREDITO[r.veredito.veredito] || ''}` }, h('strong', null, `${r.veredito.veredito}. `), r.resumo.significado),
    listaDeRiscos(riscos),
    r.auditoria.configuracao_segura.length ? h('details', null, h('summary', null, 'Como usar com mais segurança'), lista(r.auditoria.configuracao_segura)) : null,
    h('label', { class: 'marcar', for: 'li-riscos' }, marca, ' Li os pontos acima e quero continuar.'),
    h('div', { class: 'botoes' }, seguir, botao('Voltar', fecharJanela)));
}
const bloco = (titulo, conteudo) => [h('h3', null, titulo), conteudo];
const SELOS_SEGURANCA = { Seguro: 'bom', 'Seguro com ressalvas': 'alerta', 'Não instalar': 'ruim' };
const NIVEIS = { critico: ['Crítico', 'ruim'], atencao: ['Atenção', 'alerta'], informativo: ['Informativo', ''] };

function secaoFixas(r) {
  const v = r.verificacoes;
  if (!v) return bloco('Verificações fixas do app', h('p', { class: 'caixa alerta' }, 'Este relatório é antigo e não passou por elas. Reavalie.'));
  const nomes = { critico: ['Crítico', 'ruim'], grave: ['Grave', 'alerta'], atencao: ['Atenção', ''] };
  return bloco('Verificações fixas do app', [
    h('p', { class: 'suave pequeno' }, 'Regras escritas no app, que não dependem de IA. Crítico leva a Descartar, grave impede o teste e atenção só informa.'),
    v.achados.length ? h('div', null, v.achados.map((x) => h('div', { class: `caixa ${nomes[x.nivel][1]}` },
      h('h4', null, `${nomes[x.nivel][0]}: ${x.arquivo}${x.linha ? `, linha ${x.linha}` : ''}${x.dentroDoItem ? '' : ' (fora do item)'}`),
      h('p', null, x.explicacao),
      x.linha ? h('p', { class: 'pequeno' }, h('code', null, x.trecho)) : null)))
      : h('p', { class: 'suave' }, 'Nenhum achado nas regras fixas. Isso não prova que é seguro.'),
    v.achadosCortados ? h('p', { class: 'pequeno suave' }, `Há mais ${v.achadosCortados} achado(s) de menor gravidade que não aparecem aqui.`) : null,
  ]);
}

function secaoSeguranca(r) {
  const a = r.auditoria;
  const s = r.scan;
  // Sem verde quando a análise está incompleta ou o app achou um risco crítico ou grave.
  const cartaoAchado = (x) => h('div', { class: `caixa ${NIVEIS[x.nivel][1] || ''}` },
    h('h4', null, `${NIVEIS[x.nivel][0]}: ${x.arquivo || 'geral'}${x.linha ? `, linha ${x.linha}` : ''}`),
    h('p', null, h('strong', null, 'O que faz: '), x.o_que_faz),
    h('p', null, h('strong', null, 'Por que importa: '), x.por_que_importa),
    h('p', null, h('strong', null, 'Como reduzir: '), x.como_reduzir || 'não há solução indicada'));
  const principais = a.achados.filter((x) => x.nivel !== 'informativo');
  const informativos = a.achados.filter((x) => x.nivel === 'informativo');
  const semVerde = !r.verificacoes || (r.incompleto || []).length || r.verificacoes.achados.some((x) => x.nivel !== 'atencao');
  const classe = semVerde && a.veredito_seguranca === 'Seguro' ? '' : SELOS_SEGURANCA[a.veredito_seguranca];
  return secao('seguranca', '3. Segurança',
    h('div', { class: 'grade' },
      medida('Veredito da auditoria (IA)', a.veredito_seguranca, 'seguranca', classe),
      medida('Risco no SkillSpector', s.erro ? 'não rodou' : `${s.pontuacao} de 100`, 'skillspector')),
    h('p', null, a.justificativa_veredito),
    secaoFixas(r),
    s.erro
      ? h('p', { class: 'caixa alerta' }, s.erro)
      : h('p', { class: 'suave pequeno' }, `SkillSpector: severidade ${s.severidade}, recomendação ${s.recomendacao}, ${s.total} achado(s). Rodou sem usar modelo de IA.`),
    s.cortados ? h('p', { class: 'caixa alerta' }, `${s.cortados} alerta(s) de menor gravidade do SkillSpector foram cortados e não passaram pela auditoria.`) : null,
    bloco('Achados da auditoria', principais.length ? h('div', null, principais.map(cartaoAchado)) : h('p', { class: 'suave' }, 'Nenhum achado de risco.')),
    informativos.length ? h('details', null, h('summary', null, `Ver observações sem risco (${informativos.length})`), informativos.map(cartaoAchado)) : null,
    a.avaliacao_skillspector.length ? h('details', null, h('summary', null, 'Ver o que a auditoria achou dos alertas do SkillSpector'), h('ul', null, a.avaliacao_skillspector.map((x) => h('li', null,
      h('strong', null, `${x.regra} (${x.arquivo}): ${x.avaliacao}. `), x.motivo)))) : null,
    !s.erro && s.achados.length ? h('details', null, h('summary', null, `Ver os alertas originais do SkillSpector (${s.total})`),
      h('ul', null, s.achados.map((x) => h('li', null, `${x.severidade}: ${x.titulo} (${x.arquivo}${x.linha ? `, linha ${x.linha}` : ''})`)))) : null,
    bloco('Configuração segura', lista(a.configuracao_segura, 'Nenhum ajuste indicado.')));
}

function secaoTeste(r) {
  const t = r.teste;
  const como = [
    h('p', null, 'Primeiro, o app baixou uma cópia do projeto sem rodar nada dele. Depois o SkillSpector examinou os arquivos e o Claude fez uma auditoria apenas lendo.'),
  ];
  const acao = r.bloqueio.bloqueios.length
    ? h('div', { class: 'caixa alerta' }, h('p', null, h('strong', null, 'O teste prático está bloqueado:')), lista(r.bloqueio.bloqueios),
      r.bloqueio.programas.length ? h('details', null, h('summary', null, 'Ver o que impede o teste'), lista(r.bloqueio.programas)) : null)
    : h('div', null, botao(t ? 'Refazer o teste prático' : 'Fazer o teste prático', () => confirmarTeste(r), { class: 'principal' }),
      h('p', { class: 'suave pequeno' }, `Teste opcional. Custo máximo estimado: ${dolar(r.estimativa.limiteUSD)}.`, ' ', ajuda('custo')));
  if (!t) return secao('teste', '4. O que foi testado e como', como, h('p', null, 'O teste prático ainda não foi feito.'), acao);
  return secao('teste', '4. O que foi testado e como', como,
    h('p', null, h('strong', null, `Teste prático de ${t.titulo}. `), t.como),
    h('p', null, `Quatro rodadas na ordem A1, B1, A2, B2. A = sem o plugin, B = com o plugin. Todas usaram o modelo ${t.modelo} no esforço ${t.esforco}, em pastas novas. Nas rodadas A e B, o Claude só podia ler e escrever arquivos da pasta do teste: não podia rodar programas nem acessar a internet.`),
    h('details', null, h('summary', null, 'Ver o pedido feito ao Claude'), t.pedidos.map((p, i) => h('p', null, t.pedidos.length > 1 ? `Conversa ${i + 1}: ` : '', p)),
      t.fraseDeUso ? h('p', null, 'Nas rodadas com o item, cada pedido termina com: ', t.fraseDeUso) : null),
    h('p', null, 'No fim, o Claude comparou as entregas sem saber qual tinha o plugin.'),
    !t.completo && h('p', { class: 'caixa ruim' }, t.motivo),
    acao);
}

function secaoNumeros(r) {
  const t = r.teste;
  const custoAuditoria = medida('Custo da auditoria', dolar(r.auditoria.custo_auditoria), 'custo');
  if (!t) {
    return secao('numeros', '5. Números',
      h('div', { class: 'grade' }, custoAuditoria, medida('Tamanho da cópia', r.copia.existe ? tamanho(r.copia.bytes) : 'apagada', 'tamanho')),
      h('p', { class: 'suave' }, 'Os números das rodadas aparecem depois do teste prático.'));
  }
  const linhas = [
    ['Custo', 'custo', (x) => dolar(x.custo)],
    ['Tokens', 'tokens', (x) => numero(x.tokens)],
    ['Duração', 'duracao', (x) => tempo(x.duracaoMs / 1000)],
    ['Linhas alteradas', 'linhas', (x) => numero(x.linhas)],
    ['Testes aprovados', 'testes', (x) => `${x.testes.aprovados} de ${x.testes.total}`],
    ['Plugin acionado', 'acionado', (x) => (!x.comPlugin ? 'sem plugin' : x.acionado ? 'sim' : 'sem sinal direto')],
    ['Ações negadas', 'negadas', (x) => (x.negadas.length ? `${x.negadas.length} (${[...new Set(x.negadas)].join(', ')})` : '0')],
  ];
  return secao('numeros', '5. Números',
    h('div', { class: 'grade' },
      t.completo && medida('Custo mediano sem (A)', dolar(t.custoMedianoA), 'custo'),
      t.completo && medida('Custo mediano com (B)', dolar(t.custoMedianoB), 'custo'),
      t.completo && medida('Custo com ÷ sem', t.razaoCusto === null ? 'não medido' : `${numero(t.razaoCusto)} vez`, 'razao'),
      medida('Custo total do teste', dolar(t.custoTotal), 'custo'),
      custoAuditoria,
      medida('Tamanho das cópias', r.copia.existe ? tamanho(r.copia.bytes) : 'apagadas', 'tamanho')),
    h('div', { class: 'rolagem', tabindex: '0', role: 'region', 'aria-label': 'Tabela das rodadas' }, h('table', null,
      h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Medida'), t.rodadas.map((x) => h('th', { scope: 'col' }, x.rotulo)))),
      h('tbody', null, linhas.map(([nome, chave, valor]) => h('tr', null,
        h('th', { scope: 'row' }, nome, ' ', ajuda(chave)),
        t.rodadas.map((x) => h('td', null, valor(x)))))))),
    t.rodadas.filter((x) => x.falha || x.testes.falhas.length).map((x) => h('p', { class: 'pequeno' },
      h('strong', null, `${x.rotulo}: `), [x.falha, x.testes.falhas.length ? `não passou: ${x.testes.falhas.join('; ')}` : ''].filter(Boolean).join(' '))));
}

function secaoNotas(r) {
  const v = r.veredito;
  const t = r.teste;
  return secao('notas', '6. Notas e veredito',
    h('p', { class: `caixa veredito ${SELOS_VEREDITO[v.veredito] || ''}` }, v.veredito),
    h('div', { class: 'grade' },
      medida(v.origemNota === 'teste' ? 'Nota do avaliador (teste)' : 'Nota do avaliador (sem teste)', v.nota === null ? 'sem nota' : `${v.nota} de 5`, 'nota'),
      medida('Nota do SkillSpector', r.scan.erro ? 'não rodou' : `${r.scan.pontuacao} de 100`, 'skillspector'),
      t && t.completo && medida('Qualidade média sem (A)', `${numero(t.mediaA)} de 5`, 'qualidade'),
      t && t.completo && medida('Qualidade média com (B)', `${numero(t.mediaB)} de 5`, 'qualidade')),
    h('p', null, h('strong', null, 'Regra que decidiu: '), v.regra),
    h('p', { class: 'suave' }, v.aviso),
    t && t.completo ? [
      bloco('Ganhos que só apareceram com o plugin', lista(t.ganhos, 'Nenhum critério foi atendido só com o plugin.')),
      !t.acionado && h('p', { class: 'caixa alerta' }, 'O plugin não foi acionado em nenhuma rodada com ele, então não se conclui que houve ganho.'),
      bloco('Julgamento às cegas, já revelado', h('ul', null, t.rodadas.map((x) => {
        const j = t.julgamento[x.rotulo];
        return h('li', null, h('strong', null, `${x.rotulo} (${x.comPlugin ? 'com' : 'sem'}), rótulo sorteado ${j.letra}, nota ${numero(j.nota)}${j.notas ? ` (notas dos julgamentos: ${j.notas.join(', ')})` : ''}. `),
          `Pontos fortes: ${j.pontos_fortes} Problemas: ${j.problemas}`);
      }))),
      h('p', null, t.comparacao),
    ] : null);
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
  const faltou = r.incompleto || [];
  return secao('limites', '7. Limites da análise',
    faltou.length ? h('div', { class: 'caixa alerta' }, h('strong', null, 'O que ficou sem análise:'), lista(faltou.slice(0, 30)),
      faltou.length > 30 ? h('p', null, `E mais ${faltou.length - 30}.`) : null) : null,
    lista(limites),
    bloco('Arquivos que a auditoria não leu', lista(r.auditoria.arquivos_nao_lidos, 'A auditoria não informou arquivos deixados de fora.')),
    r.copia.existe
      ? h('div', { class: 'botoes' }, botao(`Apagar cópia baixada (${tamanho(r.copia.bytes)})`, () => confirmarApagar(r.id, r.item.nome, r.copia.bytes, () => mostrarRelatorio(r.id)), { class: 'perigo' }))
      : h('p', { class: 'suave' }, 'A cópia baixada já foi apagada. O relatório continua salvo.'));
}

function secaoPergunta(r) {
  const escolher = (decisao) => tentar(async () => {
    const novo = await api(`/api/relatorios/${r.id}/decisao`, 'POST', { decisao });
    await mostrarRelatorio(r.id, false);
    if (decisao === 'sim') abrirInstalacao(novo);
    else avisar(decisao === 'nao' ? 'Guardado em "Não quero".' : 'Guardado em "Talvez".');
  });
  return h('section', { class: 'cartao pergunta' },
    h('h2', null, 'Deseja instalar?'),
    h('p', { class: 'suave' }, 'Sua escolha fica salva. Se escolher "Sim", aparece o passo a passo.'),
    h('div', { class: 'botoes' }, [['sim', 'Sim'], ['nao', 'Não'], ['talvez', 'Talvez']].map(([v, texto]) => botao(texto, escolher(v), { 'aria-pressed': String(r.decisao === v) }))));
}

async function mostrarRelatorio(id, subir = true) {
  clearTimeout(relogio);
  const r = await api(`/api/relatorios/${id}`);
  await contarAbas();
  fecharBalao();
  aberto = id;
  const a = r.auditoria;
  const o = r.origem;
  const rolagem = window.scrollY;
  resumos = r.resumo.secoes;
  tela.replaceChildren(
    h('div', { class: 'botoes' }, botao('Voltar', tentar(() => irPara(aba))), botaoReavaliar(r.id)),
    cartaoResumo(r),
    h('h2', { class: 'titulo-detalhes' }, 'Detalhes da análise'),
    h('p', { class: 'suave pequeno' }, 'Cada parte tem um resumo. Use "Mostrar mais" para ler tudo sobre o assunto.'),
    secao('oQueE', '1. O que é',
      h('p', null, a.o_que_e),
      bloco('O que faz', h('p', null, a.o_que_faz)),
      bloco('Finalidade', h('p', null, a.finalidade)),
      bloco('Para quem serve', h('p', null, a.para_quem)),
      h('p', { class: 'suave pequeno' }, `Tipo: ${r.item.tipo}. Fonte: `,
        linkExterno(`https://github.com/${o.dono}/${o.repo}`, `${o.dono}/${o.repo}`),
        o.catalogo ? ' (catálogo oficial)' : ' (terceiro: confira o dono)', `. Versão analisada: ${String(o.commit || '').slice(0, 7)}.`)),
    secao('antes', '2. Antes de usar',
      bloco('O que roda no seu computador', lista(a.roda_no_computador, 'Nada roda sozinho.')),
      bloco('O que sai pela internet', lista(a.sai_pela_rede, 'Nada foi identificado.')),
      bloco('O que ele lê e escreve', lista(a.le_e_escreve)),
      bloco('Contas ou chaves exigidas', lista(a.contas_e_chaves, 'Nenhuma.')),
      bloco('Custo fora do Claude', h('p', null, a.custo_externo || 'Nenhum informado.')),
      bloco('Licença (regras de uso)', h('p', null, a.licenca || 'Não informada.'))),
    secaoSeguranca(r),
    secaoTeste(r),
    secaoNumeros(r),
    secaoNotas(r),
    secaoLimites(r),
    secaoPergunta(r));
  window.scrollTo(0, subir ? 0 : rolagem);
}

/* ---------- ligar e desligar ---------- */

const contato = setInterval(() => { api('/api/estado').catch(() => {}); }, 60000); // mostra ao app que a página está aberta

document.getElementById('desligar').addEventListener('click', tentar(async () => {
  const { trabalho: t } = await api('/api/estado');
  const rodando = Boolean(t && t.estado === 'rodando');
  if (rodando && !window.confirm('Há uma avaliação em andamento. Desligar agora cancela essa avaliação. Desligar mesmo assim?')) return;
  const { esperaMs } = await api('/api/desligar', 'POST', { confirmado: rodando });
  clearInterval(contato);
  clearTimeout(relogio);
  if (janela.open) janela.close();
  document.querySelector('.topo').hidden = true;
  const fim = Date.now() + esperaMs;
  const contador = h('strong', { class: 'contador', role: 'timer', 'aria-live': 'off' });
  const caixa = h('div', { class: 'cartao' },
    h('h2', null, 'App desligado'),
    h('p', null, 'Seus relatórios estão salvos. Pode fechar esta aba.'),
    h('p', null, 'Foi sem querer? Você ainda pode ligar de novo por aqui. Tempo restante:'),
    contador,
    h('div', { class: 'botoes' }, botao('Ligar de novo', tentar(async () => {
      await api('/api/ligar', 'POST', {});
      window.location.reload();
    }), { class: 'principal' })));
  // Fica fora da "tela": uma resposta atrasada não pode cobrir este aviso.
  tela.hidden = true;
  tela.after(h('div', { class: 'miolo' }, caixa));
  // Usa a hora certa do fim, porque o navegador atrasa contagens em abas escondidas.
  const contar = () => {
    const falta = Math.max(0, Math.ceil((fim - Date.now()) / 1000));
    contador.textContent = `${Math.floor(falta / 60)}:${String(falta % 60).padStart(2, '0')}`;
    if (falta) return;
    clearInterval(passo);
    caixa.replaceChildren(
      h('h2', null, 'App desligado'),
      h('p', null, 'Seus relatórios estão salvos. Para usar de novo, abra o iniciar.cmd.'));
  };
  const passo = setInterval(contar, 1000);
  contar();
}));

tentar(mostrarAvaliar)();
