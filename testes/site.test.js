'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { criarSite, trocarCaminhos, AVISO_METODO_ANTIGO } = require('../lib/site');

const PESSOA = { usuario: 'fulana', pastaUsuario: 'C:\\Users\\fulana', pastaProjeto: 'C:\\Ana Souza\\avaliador-de-plugins' };

const relatorio = (extra = {}, auditoria = {}) => ({
  id: 'ID-PROIBIDO', criadoEm: '2026-12-25T12:00:00.000Z', hash: 'HASH-PROIBIDO', decisao: 'DECISAO-PROIBIDA', copiaApagada: 'APAGADA', leitura: { x: 'LEITURA-PROIBIDA' },
  origem: { dono: 'alguem', repo: 'coisa', commit: 'abcdef0123456789', catalogo: false },
  item: { tipo: 'skill', nome: 'Anotador', descricao: 'DESCRICAO-PROIBIDA' },
  incompleto: [],
  veredito: { veredito: 'Não testado na prática', regra: 'Sem teste.', nota: 3, origemNota: 'auditoria', aviso: 'Pode variar.' },
  verificacoes: { achados: [{ nivel: 'atencao', arquivo: 'a.md', linha: 2, explicacao: 'Comando que baixa.', trecho: 'TRECHO-PROIBIDO', dentroDoItem: true }], achadosCortados: 0, bloqueioTeste: ['PROGRAMA-PROIBIDO'] },
  scan: { pontuacao: 10, severidade: 'baixa', recomendacao: 'ok', total: 1, cortados: 0, achados: [{ titulo: 'BRUTO-PROIBIDO' }] },
  auditoria: {
    resumo_frase: 'Uma skill que anota coisas.', o_que_e: 'Anota.', o_que_faz: 'Anota.', finalidade: 'Anotar.', para_quem: 'Todos.',
    achados: [], contas_e_chaves: [], avaliacao_skillspector: [], configuracao_segura: [], arquivos_nao_lidos: [],
    roda_no_computador: [], sai_pela_rede: [], le_e_escreve: [], veredito_seguranca: 'Seguro', testavel: true, categoria_teste: 'memoria', custo_auditoria: 0.5,
    campo_solto: 'SOLTO-PROIBIDO', ...auditoria,
  },
  teste: null,
  ...extra,
});

function preparar(t) {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'site-'));
  t.after(() => fs.rmSync(raiz, { recursive: true, force: true }));
  const site = criarSite({ raiz, ...PESSOA });
  let n = 0;
  const salvar = (r) => {
    const arquivo = path.join(raiz, `relatorio-${++n}.json`);
    fs.writeFileSync(arquivo, JSON.stringify(r));
    return arquivo;
  };
  const ler = (...p) => fs.readFileSync(path.join(raiz, ...p), 'utf8');
  return { raiz, site, salvar, ler, incluir: (r) => site.incluir(salvar(r)) };
}

test('só saem os campos permitidos, sem JavaScript e com links relativos', (t) => {
  const { raiz, site, salvar, ler } = preparar(t);
  const slug = site.incluir(salvar(relatorio()));
  assert.strictEqual(slug, 'alguem-coisa-anotador');
  const tudo = ler('site', `${slug}.json`) + ler('docs', `${slug}.html`) + ler('docs', 'index.html');
  assert.ok(!/PROIBID|APAGADA|cópia baixada foi apagada/.test(tudo));
  assert.ok(!/<script|<button|Deseja instalar/i.test(tudo));
  for (const nome of ['index.html', `${slug}.html`]) {
    const html = ler('docs', nome);
    assert.ok(html.includes(`default-src 'none'; style-src 'self'`) && html.includes('lang="pt-BR"'));
    for (const [, url] of html.matchAll(/href="([^"]*)"/g)) assert.match(url, /^(https:\/\/github\.com\/|\.\/|#|[a-z0-9-]+\.(html|css)$)/);
  }
  assert.ok(ler('docs', `${slug}.html`).includes('https://github.com/alguem/coisa/commit/abcdef0123456789'));
  assert.strictEqual(ler('docs', '.nojekyll'), '');
  assert.ok(ler('docs', 'estilo.css').includes('.so-leitor') && ler('docs', 'estilo.css').includes('prefers-color-scheme'));
  assert.ok(fs.existsSync(path.join(raiz, 'docs', 'index.html')));
});

test('caminhos do computador são trocados sem estragar a frase', (t) => {
  const pastas = [PESSOA.pastaProjeto, PESSOA.pastaUsuario];
  const casos = {
    'Lê C:\\Users\\fulana\\.claude\\x.md antes.': 'Lê (pasta local) antes.',
    'Grava em C:/Users/fulana/notas, se existir.': 'Grava em (pasta local), se existir.',
    'Usa /c/Users/fulana/a/b.txt.': 'Usa (pasta local).',
    'Abre /home/joao/x e /Users/maria/y agora': 'Abre (pasta local) e (pasta local) agora',
    'Fica em "C:\\Ana Souza\\avaliador-de-plugins\\dados\\copias\\1".': 'Fica em "(pasta local)".',
    'Na pasta C:\\Ana Souza\\avaliador-de-plugins estão os dados.': 'Na pasta (pasta local) estão os dados.',
    'Em D:\\Meus Arquivos\\nota.md há dados.': 'Em (pasta local) há dados.',
    'Lê ~/.claude e https://github.com/home/x sem mudar.': 'Lê ~/.claude e https://github.com/home/x sem mudar.',
  };
  for (const [antes, depois] of Object.entries(casos)) assert.strictEqual(trocarCaminhos(antes, pastas), depois);
  const { incluir, ler } = preparar(t);
  const slug = incluir(relatorio({}, { o_que_e: 'Grava em C:\\Users\\fulana\\notas e pronto.' }));
  assert.ok(ler('docs', `${slug}.html`).includes('Grava em (pasta local) e pronto.'));
});

test('a trava recusa chave, e-mail e nome de usuário sem gravar nada', (t) => {
  const { raiz, incluir } = preparar(t);
  const ruins = ['sk-abcdefgh12345678', 'ghp_abcdefgh12345678', 'github_pat_abcdefgh123', 'AKIAABCDEFGH1234', 'xoxb-1234567890', 'ana@exemplo.com', 'pergunte à Fulana'];
  for (const ruim of ruins) {
    assert.throws(() => incluir(relatorio({}, { o_que_e: `Texto com ${ruim} aqui.` })), /Nada foi gravado/, ruim);
  }
  assert.ok(!fs.existsSync(path.join(raiz, 'site')) && !fs.existsSync(path.join(raiz, 'docs')));
});

test('a trava também vale para arquivos de site/ mexidos à mão', (t) => {
  const { raiz, site, incluir, ler } = preparar(t);
  const slug = incluir(relatorio());
  const antes = ler('docs', 'index.html');
  const item = JSON.parse(ler('site', `${slug}.json`));
  item.resumo.frase = 'Fale com ana@exemplo.com.';
  fs.writeFileSync(path.join(raiz, 'site', `${slug}.json`), JSON.stringify(item));
  assert.throws(() => site.gerar(), /e-mail/);
  assert.strictEqual(ler('docs', 'index.html'), antes);
});

test('HTML malicioso sai escapado', (t) => {
  const { incluir, ler } = preparar(t);
  const mal = '<script>alert(1)</script> "><img src=x onerror=alert(2)>';
  const slug = incluir(relatorio(
    { item: { tipo: 'skill', nome: `Ruim ${mal}` } },
    { resumo_frase: mal, o_que_e: mal, licenca: mal, achados: [{ nivel: mal, arquivo: mal, o_que_faz: mal, por_que_importa: mal }] },
  ));
  for (const nome of ['index.html', `${slug}.html`]) {
    const html = ler('docs', nome);
    assert.ok(!html.includes('<script') && !html.includes('<img'), nome);
    assert.ok(html.includes('&lt;script&gt;'));
  }
});

test('recusa relatório incompleto, sem nota, sem verificações ou com dono inválido', (t) => {
  const { raiz, incluir } = preparar(t);
  const base = relatorio();
  const ruins = [
    { incompleto: ['faltou'] },
    { veredito: { ...base.veredito, veredito: 'Análise incompleta' } },
    { veredito: { ...base.veredito, nota: null } },
    { verificacoes: undefined },
    { origem: { dono: 'a/../b', repo: 'coisa' } },
  ];
  for (const extra of ruins) assert.throws(() => incluir(relatorio(extra)), /não pode ir para o site/);
  assert.ok(!fs.existsSync(path.join(raiz, 'docs')));
});

test('teste do método antigo avisa e não diz que foi às cegas', (t) => {
  const { incluir, ler } = preparar(t);
  const rodada = (rotulo, comPlugin) => ({ rotulo, comPlugin, custo: 0.05, tokens: 10, duracaoMs: 1000, linhas: 2, negadas: [], testes: { total: 1, aprovados: 1, falhas: [] } });
  const teste = (extra) => ({ titulo: 'Memória', como: 'Duas conversas.', completo: true, pedidos: ['PEDIDO-PROIBIDO'], rodadas: [rodada('A1', false), rodada('B1', true)],
    julgamento: { A1: { letra: 'X', nota: 5, pontos_fortes: 'a', problemas: 'b', ...extra }, B1: { letra: 'Y', nota: 5, pontos_fortes: 'a', problemas: 'b', ...extra } } });
  const antigo = ler('docs', `${incluir(relatorio({ teste: teste({}) }))}.html`);
  assert.ok(antigo.includes(AVISO_METODO_ANTIGO) && !/às cegas|sem saber qual/.test(antigo) && !antigo.includes('PROIBIDO'));
  const novo = ler('docs', `${incluir(relatorio({ teste: teste({ notas: [5, 5, 5] }) }))}.html`);
  assert.ok(!novo.includes(AVISO_METODO_ANTIGO) && novo.includes('às cegas'));
});

test('reincluir substitui e retirar tira só o item pedido', (t) => {
  const { raiz, site, incluir, ler } = preparar(t);
  const um = incluir(relatorio());
  const dois = incluir(relatorio({ item: { tipo: 'skill', nome: 'Beta' } }));
  incluir(relatorio({}, { resumo_frase: 'Frase nova da segunda inclusão.' }));
  assert.strictEqual(fs.readdirSync(path.join(raiz, 'site')).length, 2);
  assert.ok(ler('docs', 'index.html').includes('Frase nova'));
  site.retirar(um);
  assert.ok(!fs.existsSync(path.join(raiz, 'site', `${um}.json`)) && !fs.existsSync(path.join(raiz, 'docs', `${um}.html`)));
  assert.ok(fs.existsSync(path.join(raiz, 'docs', `${dois}.html`)) && !ler('docs', 'index.html').includes(um));
  assert.throws(() => site.retirar(um), /Não há nenhum item/);
  assert.throws(() => site.retirar('../x'), /Nome inválido/);
});

test('o comando sai com erro quando usado errado', () => {
  assert.throws(() => execFileSync(process.execPath, [path.join(__dirname, '..', 'site.js'), 'outra'], { stdio: 'pipe' }), (e) => e.status === 1 && String(e.stderr).includes('Uso:'));
});

test('achados de outras pastas do repositório não contam contra o item', (t) => {
  const { ler, incluir } = preparar(t);
  const achado = (arquivo, dentroDoItem) => ({ nivel: 'atencao', arquivo, linha: 1, explicacao: 'Comando que baixa.', dentroDoItem });
  const slug = incluir(relatorio({ verificacoes: { achados: [achado('meu.md', true), achado('vizinho-1.md', false), achado('vizinho-2.md', false)], achadosCortados: 0, bloqueioTeste: [] } }));
  const html = ler('docs', `${slug}.html`);
  assert.ok(html.includes('1 ponto de atenção.') && html.includes('Há 2 achado(s) de atenção em outras pastas'));
  assert.ok(html.includes('meu.md') && !html.includes('vizinho-1.md'));
  assert.ok(!html.includes('Pode variar.'), 'sem teste, não fala em rodadas');
});
