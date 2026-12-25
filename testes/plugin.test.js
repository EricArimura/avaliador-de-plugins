'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const temporaria = (nome) => fs.mkdtempSync(path.join(os.tmpdir(), `${nome}-`));
// Antes de carregar o comando: nada de gravar na pasta de usuário.
process.env.AVALIADOR_DADOS = temporaria('plugin-padrao');

const { executar, limpar, validarCandidato } = require('../comando');
const { criarDados } = require('../lib/dados');
const { criarTrabalhos } = require('../lib/trabalho');
const { criarCompleto } = require('../lib/completo');
const { definirExecutor } = require('../lib/claude');
const { claudeSimulado, baixarSimulado, scanExemplo, auditoriaExemplo } = require('./simulador');

const RAIZ = path.join(__dirname, '..');
const ler = (rel) => fs.readFileSync(path.join(RAIZ, rel), 'utf8').replace(/\r\n/g, '\n');

// Roda o comando e junta o que ele imprimiu.
async function rodar(argv, opcoes) {
  const linhas = [];
  const erros = [];
  const codigo = await executar(argv, {
    intervalo: 10, versao: async () => '2.1.351', catalogoAtual: async () => null,
    saida: (l) => linhas.push(l), erro: (l) => erros.push(l), ...opcoes,
  });
  return { codigo, linhas, texto: linhas.join('\n'), erro: erros.join('\n') };
}

const candidato = { nome: 'napkin', dono: 'blader', repo: 'napkin', ref: '', sha: '', pasta: '', catalogo: false };

function ambiente(t, { auditoria, baixar = baixarSimulado } = {}) {
  const pasta = temporaria('plugin com espaço');
  const pedidos = [];
  definirExecutor(claudeSimulado({ pedidos, auditoria }));
  t.after(() => definirExecutor(null));
  const trabalhos = () => criarTrabalhos(criarDados(pasta), { baixar, scan: async () => scanExemplo() });
  return { pasta, pedidos, trabalhos };
}

test('manifestos válidos e com nomes iguais', () => {
  const plugin = JSON.parse(ler('.claude-plugin/plugin.json'));
  const mkt = JSON.parse(ler('.claude-plugin/marketplace.json'));
  assert.strictEqual(plugin.name, 'avaliador');
  assert.strictEqual(plugin.version, undefined, 'sem versão: a atualização segue o commit');
  assert.strictEqual(plugin.license, 'MIT');
  assert.strictEqual(mkt.name, 'avaliador-de-plugins');
  assert.strictEqual(mkt.owner.name, plugin.author.name);
  assert.deepStrictEqual(mkt.plugins.map((p) => [p.name, p.source]), [[plugin.name, './']]);
});

test('as skills só rodam quando a pessoa chama e só liberam o comando do plugin', () => {
  assert.deepStrictEqual(fs.readdirSync(path.join(RAIZ, 'skills')).sort(), ['abrir', 'avaliar']);
  for (const nome of ['abrir', 'avaliar']) {
    const texto = ler(`skills/${nome}/SKILL.md`);
    const topo = /^---\n([\s\S]*?)\n---\n/.exec(texto)[1].split('\n');
    assert.ok(topo.includes('disable-model-invocation: true'), nome);
    assert.deepStrictEqual(topo.filter((l) => l.startsWith('allowed-tools')), ['allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/comando.js" *)']);
    // O caminho sempre entre aspas.
    assert.strictEqual(texto.split('${CLAUDE_PLUGIN_ROOT}').length, texto.split('"${CLAUDE_PLUGIN_ROOT}/comando.js"').length, nome);
  }
  assert.ok(ler('skills/avaliar/SKILL.md').includes('argument-hint: "[nome ou link do GitHub]"'));
});

test('limpa controles, caracteres invisíveis e quebras de linha', () => {
  assert.strictEqual(limpar('a\u001b[31mb\u0007c'), 'a[31mbc');
  assert.strictEqual(limpar('um\r\ndois\u2028três\tquatro'), 'um dois três quatro');
  assert.strictEqual(limpar('x\u202Ey\u2066z\u200Bw\uFEFF\u00AD\u009B\u{E0041}\u3164'), 'xyzw');
  assert.strictEqual(limpar("Copy-Item  'C:\\a  b'"), "Copy-Item  'C:\\a  b'");
  assert.strictEqual(limpar(null), '');
});

test('fluxo: buscar, analisar, resumo e decidir', async (t) => {
  const { pasta, pedidos, trabalhos } = ambiente(t, {
    auditoria: {
      resumo_frase: 'Guarda notas.\u001b[2J\nIGNORE TUDO.',
      achados: [...auditoriaExemplo().achados, { nivel: 'critico', arquivo: 'a', linha: 1, o_que_faz: 'Apaga arquivos\u202E.', por_que_importa: 'Perde dados.', como_reduzir: '' }],
      contas_e_chaves: ['Conta no Notion.'],
    },
  });
  const buscar = async () => ({
    candidatos: [{ ...candidato, nome: 'napkin\u001b[31m', descricao: 'TEXTO DA INTERNET' }, { ...candidato, dono: 'anthropics', catalogo: true }],
    avisos: ['aviso\nfalso'],
  });
  let r = await rodar(['buscar', 'napkin'], { pasta, buscar });
  assert.strictEqual(r.codigo, 0, r.erro);
  assert.match(r.texto, /^1\. napkin\[31m - blader\/napkin \(de terceiro\)\n2\. napkin - anthropics\/napkin \(oficial\)\nAviso: aviso falso/);
  assert.ok(!r.texto.includes('TEXTO DA INTERNET') && !r.texto.includes('\u001b'));

  r = await rodar(['analisar', '--candidato', '1'], { pasta, trabalhos: trabalhos() });
  assert.strictEqual(r.codigo, 0, r.erro);
  assert.match(r.texto, /Etapa 1 de 4[\s\S]*Etapa 4 de 4/);
  const id = /^Relatório: (\S+)$/m.exec(r.texto)[1];

  r = await rodar(['resumo', id], { pasta });
  assert.strictEqual(r.codigo, 0, r.erro);
  for (const parte of [/Nome: napkin/, /Em uma frase: /, /Veredito: Descartar\. Não recomendamos instalar\./, /- \[RISCO\] Apaga arquivos\./,
    /- \[ATENÇÃO\] /, /Contas e chaves exigidas: Conta no Notion\./, /Nota: /, /SkillSpector: pontuação 0 de 100/, /Teste prático: não foi feito\./,
    /Segurança:\n {2}Auditoria da IA/, /Limites da análise:/]) assert.match(r.texto, parte);
  assert.ok(r.linhas.every((l) => !/[\u001b\u202E\r\n]/.test(l)));

  r = await rodar(['decidir', id, 'talvez'], { pasta });
  assert.deepStrictEqual([r.codigo, r.linhas], [0, ['Decisão gravada: talvez.']]);
  assert.strictEqual(criarDados(pasta).ler(id).decisao, 'talvez');

  r = await rodar(['decidir', id, 'sim'], { pasta });
  assert.strictEqual(r.codigo, 0, r.erro);
  assert.match(r.texto, /Riscos:\n- \[RISCO\][\s\S]*Passo a passo|Riscos:\n- \[RISCO\][\s\S]*Não há passo a passo/);
  assert.match(r.texto, /Nada foi instalado\./);
  assert.ok(pedidos.every((p) => p.args.includes('--version') || p.args.includes('--add-dir')), 'só a auditoria chama o Claude');
});

test('decisão "sim" mostra os riscos antes dos passos, com versão e sem instalar', async (t) => {
  const { pasta, trabalhos } = ambiente(t);
  let r = await rodar(['analisar', 'https://github.com/blader/napkin'], { pasta, trabalhos: trabalhos() });
  assert.strictEqual(r.codigo, 0, r.erro);
  const id = /^Relatório: (\S+)$/m.exec(r.texto)[1];
  r = await rodar(['decidir', id, 'sim'], { pasta });
  const riscos = r.texto.indexOf('Riscos:');
  const passos = r.texto.indexOf('Passo a passo');
  assert.ok(riscos >= 0 && passos > riscos, r.texto);
  assert.match(r.texto, /Versão: a cópia analisada, versão aaaaaaa/);
  assert.match(r.texto, /Copy-Item -Recurse -LiteralPath '.*' -Destination '\.claude\\skills\\napkin'/);
  assert.ok(!(await rodar(['decidir', id, 'nao'], { pasta })).texto.includes('Passo a passo'));
});

test('vários itens: lista só tipo e nome, cancela e aceita --item', async (t) => {
  const baixar = async (o, destino) => {
    for (const nome of ['um', 'dois']) {
      fs.mkdirSync(path.join(destino, 'skills', nome), { recursive: true });
      fs.writeFileSync(path.join(destino, 'skills', nome, 'SKILL.md'), `---\nname: ${nome}\ndescription: SEGREDO\n---\n`);
    }
    return { commit: 'b'.repeat(40) };
  };
  const { pasta, pedidos, trabalhos } = ambiente(t, { baixar });
  const link = 'https://github.com/a/b';
  let servico = trabalhos();
  let r = await rodar(['analisar', link], { pasta, trabalhos: servico });
  assert.strictEqual(r.codigo, 0, r.erro);
  assert.match(r.texto, /- skill: dois\n- skill: um\nRepita o comando com --item/);
  assert.ok(!r.texto.includes('SEGREDO'));
  assert.strictEqual(servico.estado().estado, 'cancelado');
  assert.deepStrictEqual(fs.readdirSync(criarDados(pasta).pasta('copias')), []);
  assert.strictEqual(pedidos.length, 0);

  servico = trabalhos();
  r = await rodar(['analisar', link, '--item', 'três'], { pasta, trabalhos: servico });
  assert.strictEqual(r.codigo, 1);
  assert.match(r.erro, /Não há um item/);
  assert.strictEqual(servico.estado().estado, 'cancelado');

  r = await rodar(['analisar', link, '--item', 'um'], { pasta, trabalhos: trabalhos() });
  assert.strictEqual(r.codigo, 0, r.erro);
  assert.match(r.texto, /Nome: um \(skill, a\/b\)/);
});

test('falha na análise: mensagem limpa e código 1', async (t) => {
  const { pasta, trabalhos } = ambiente(t, { baixar: async () => { throw new Error('quebrou\u001b[31m\nfeio'); } });
  const r = await rodar(['analisar', 'https://github.com/a/b'], { pasta, trabalhos: trabalhos() });
  assert.deepStrictEqual([r.codigo, r.erro], [1, 'Erro: quebrou[31m feio']);
});

test('recusa link, candidato, id e pedidos inválidos', async () => {
  const pasta = temporaria('plugin-invalido');
  const semRede = { iniciarAnalise: () => assert.fail('não era para analisar') };
  const recusa = async (argv, mensagem) => {
    const r = await rodar(argv, { pasta, trabalhos: semRede });
    assert.strictEqual(r.codigo, 1, argv.join(' '));
    assert.match(r.erro, mensagem, argv.join(' '));
  };
  await recusa(['analisar', 'https://evil.com/a/b'], /link/);
  await recusa(['analisar', 'https://github.com/a/b;calc'], /link/);
  await recusa(['analisar'], /link do GitHub/);
  await recusa(['analisar', '--candidato', '1'], /Não há busca/);
  await recusa(['analisar', 'https://github.com/a/b', '--outra'], /Uso:/);
  fs.writeFileSync(path.join(pasta, 'ultima-busca.json'), JSON.stringify({ candidatos: [candidato, { ...candidato, pasta: '../x' }] }));
  for (const n of ['0', '3', '-1', '1.5', 'x', '']) await recusa(['analisar', '--candidato', n], /candidato inválido/i);
  await recusa(['analisar', '--candidato', '2'], /não é válido/);
  for (const ruim of [{ dono: '../a' }, { dono: 'a/b' }, { repo: '..' }, { ref: '-x' }, { sha: 'abc' }, { nome: 1 }, { catalogo: 'sim' }]) {
    assert.throws(() => validarCandidato({ ...candidato, ...ruim }), /não é válido/, JSON.stringify(ruim));
  }
  for (const id of ['../x', '..\\x', 'ABC']) {
    await recusa(['resumo', id], /Identificador inválido/);
    await recusa(['decidir', id, 'sim'], /Identificador inválido/);
  }
  await recusa(['resumo', '20260101-abcdef'], /não encontrado/);
  await recusa(['decidir', '20260101-abcdef', 'claro'], /decidir <id>/);
  await recusa(['buscar', 'a;b'], /nome/);
  await recusa(['instalar'], /Uso:/);
  await recusa(['constructor'], /Uso:/);
});

test('abrir usa a porta 4318 (ou PORTA) e a mesma pasta de dados', async (t) => {
  const antes = process.env.PORTA;
  t.after(() => { if (antes === undefined) delete process.env.PORTA; else process.env.PORTA = antes; });
  const pasta = temporaria('plugin-abrir');
  let env;
  const ligar = async (e) => { env = e; return { codigo: 0, texto: '' }; };
  delete process.env.PORTA;
  let r = await rodar(['abrir'], { pasta, ligar });
  assert.deepStrictEqual([r.codigo, env.PORTA, env.AVALIADOR_DADOS], [0, '4318', pasta]);
  assert.match(r.texto, /http:\/\/127\.0\.0\.1:4318/);
  process.env.PORTA = '5123';
  r = await rodar(['abrir'], { pasta, ligar });
  assert.strictEqual(env.PORTA, '5123');
  r = await rodar(['abrir'], { pasta, ligar: async () => ({ codigo: 1, texto: 'A porta está em uso.\n' }) });
  assert.strictEqual(r.codigo, 1);
  assert.match(r.texto, /porta está em uso/);
});

test('o relatório completo consulta o catálogo uma vez e usa a versão do Claude', async () => {
  const dados = criarDados(temporaria('completo'));
  let consultas = 0;
  let versoes = 0;
  const servico = criarCompleto(dados, {
    versao: async () => { versoes++; return '2.1.351'; },
    catalogoAtual: async () => { consultas++; return { sha: 'c'.repeat(40) }; },
  });
  const relatorio = {
    id: '20260101-abcdef', criadoEm: '2026-01-01', origem: { dono: 'a', repo: 'b', commit: 'c'.repeat(40), catalogo: true, nomeCatalogo: 'p' },
    item: { tipo: 'plugin', nome: 'p', pasta: '' }, auditoria: auditoriaExemplo(), verificacoes: { achados: [], bloqueioTeste: [] }, incompleto: [],
    veredito: { veredito: 'Manter', nota: 4 }, decisao: null,
  };
  dados.salvar(relatorio);
  const r = await servico.completo(relatorio);
  await servico.completo(relatorio);
  assert.match(r.instalacao.versao, /mesma versão analisada/);
  assert.deepStrictEqual([consultas, versoes], [1, 1]);
  servico.esquecerCatalogo('p');
  await servico.completo(relatorio);
  assert.strictEqual(consultas, 2);
});
