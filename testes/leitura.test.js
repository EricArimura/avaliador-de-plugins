'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { lerScan, recomendaNaoInstalar } = require('../lib/scan');
const { lerStream, foiAcionado, linhasAlteradas, montarArgsRodada, motivosDeBloqueio, regrasDeNegacao, configuracoesDaRodada } = require('../lib/testeAB');
const { montarArgs, validarAuditoria } = require('../lib/auditoria');
const { lerResultado } = require('../lib/claude');
const { ambienteLimpo } = require('../lib/processos');
const { auditoriaExemplo, scanExemplo } = require('./simulador');

test('lê o JSON do SkillSpector', () => {
  const bruto = JSON.stringify({
    risk_assessment: { score: 72, severity: 'HIGH', recommendation: 'DO_NOT_INSTALL' },
    issues: [{ id: 'SC9', severity: 'HIGH', category: 'Supply Chain', pattern: 'Oculto', location: { file: 'a.py', start_line: 3 }, explanation: 'x' }],
  });
  const r = lerScan(`aviso\n${bruto}\n`);
  assert.deepStrictEqual([r.pontuacao, r.total, r.achados[0].arquivo, r.achados[0].linha], [72, 1, 'a.py', 3]);
  assert.ok(recomendaNaoInstalar(r));
  assert.ok(!recomendaNaoInstalar({ recomendacao: 'SAFE' }));
  assert.strictEqual(lerScan('erro qualquer'), null);
  assert.strictEqual(lerScan('{"a":1}'), null);
});

test('lê o stream-json', () => {
  const s = lerStream([
    '{"type":"system","subtype":"init","plugins":[{"name":"p"}]}',
    'linha quebrada',
    '{"type":"assistant","message":{"content":[{"type":"text","text":"oi"},{"type":"tool_use","name":"Skill","input":{"skill":"p:fazer"}}]}}',
    '{"type":"result","subtype":"success","total_cost_usd":0.2,"duration_ms":1500,"usage":{"input_tokens":5,"output_tokens":7},"permission_denials":[{"tool_name":"Bash"}]}',
  ].join('\n'));
  assert.deepStrictEqual([s.terminou, s.erro, s.custo, s.duracaoMs, s.tokens, s.negadas, s.plugins],
    [true, false, 0.2, 1500, 12, ['Bash'], ['p']]);
  assert.strictEqual(s.ferramentas.length, 1);
  assert.strictEqual(lerStream('{"type":"result","subtype":"error_max_budget_usd","is_error":true}').erro, true);
  assert.strictEqual(lerStream('').terminou, false);
});

test('detecta o uso do plugin', () => {
  const o = { nomes: ['founder', ''], pastaPlugin: 'C:\\t\\plugin-B1', skill: null };
  assert.ok(foiAcionado([{ nome: 'Skill', entrada: { skill: 'founder:status' } }], o));
  assert.ok(foiAcionado([{ nome: 'Agent', entrada: { subagent_type: 'founder:revisor' } }], o));
  assert.ok(foiAcionado([{ nome: 'mcp__plugin_founder_x__y', entrada: {} }], o));
  assert.ok(foiAcionado([{ nome: 'Read', entrada: { file_path: 'C:\\t\\plugin-B1\\ref.md' } }], o));
  assert.ok(foiAcionado([{ nome: 'Read', entrada: { file_path: 'x/.claude/skills/napkin/SKILL.md' } }], { nomes: ['napkin'], skill: 'napkin' }));
  assert.ok(!foiAcionado([{ nome: 'Edit', entrada: { file_path: 'app/tasks.js' } }], o));
});

test('conta linhas alteradas', () => {
  assert.strictEqual(linhasAlteradas('a\nb\nc', 'a\nb\nc'), 0);
  assert.strictEqual(linhasAlteradas('a\nb', 'a\nx'), 2);
  assert.strictEqual(linhasAlteradas('', 'a\nb'), 2);
});

test('lê o resultado em JSON do claude', () => {
  const r = lerResultado('{"type":"result","subtype":"success","result":"{\\"a\\":1}","total_cost_usd":0.5}');
  assert.deepStrictEqual([r.ok, r.estruturado, r.custo], [true, { a: 1 }, 0.5]);
  assert.strictEqual(lerResultado('não é json'), null);
  assert.ok(validarAuditoria(auditoriaExemplo()));
  assert.ok(!validarAuditoria(auditoriaExemplo({ veredito_seguranca: 'Ótimo' })));
  assert.ok(!validarAuditoria(auditoriaExemplo({ achados: 'nenhum' })));
});

test('auditoria é só leitura; A e B mudam apenas o plugin', () => {
  const a = montarArgs('C:\\copia');
  for (const p of ['--safe-mode', '--restricted', '--strict-mcp-config', '--no-session-persistence', '--max-budget-usd']) assert.ok(a.includes(p), p);
  assert.strictEqual(a[a.indexOf('--tools') + 1], 'Read,Glob,Grep');
  const semPlugin = montarArgsRodada({ orcamento: 1, arquivoConfig: 'C:\\c.json' });
  const comPlugin = montarArgsRodada({ orcamento: 1, arquivoConfig: 'C:\\c.json', pastaPlugin: 'C:\\p' });
  assert.deepStrictEqual(comPlugin, [...semPlugin, '--plugin-dir', 'C:\\p', '--add-dir', 'C:\\p']);
  assert.strictEqual(semPlugin[semPlugin.indexOf('--tools') + 1], 'Read,Glob,Grep,Edit,Write,Skill');
  for (const p of ['Bash', 'PowerShell', 'WebFetch', 'WebSearch', 'Agent', 'acceptEdits', '--settings']) assert.ok(semPlugin.includes(p), p);
});

test('configurações das rodadas: sem ganchos, sem shell em skills e sem a pasta de usuário', () => {
  const casa = fs.mkdtempSync(path.join(os.tmpdir(), 'casa-'));
  const fora = configuracoesDaRodada(fs.mkdtempSync(path.join(os.tmpdir(), 'fora-')), casa);
  assert.strictEqual(fora.disableAllHooks, true);
  assert.strictEqual(fora.disableSkillShellExecution, true);
  assert.deepStrictEqual(fora.permissions.deny, ['Read(~/**)', 'Edit(~/**)']);
  // Pasta do teste dentro da pasta de usuário: nega tudo em volta, mas não o caminho até ela.
  for (const p of ['Documentos', 'app/dados/rodada', 'app/outro']) fs.mkdirSync(path.join(casa, p), { recursive: true });
  fs.writeFileSync(path.join(casa, '.segredo'), 'x');
  const regras = regrasDeNegacao(path.join(casa, 'app', 'dados', 'rodada'), casa).join('\n');
  for (const p of ['Documentos/**)', '.segredo)', 'app/outro/**)']) assert.ok(regras.includes(p), p);
  assert.ok(!/app\/?(\*\*)?\)|dados/.test(regras));
});

test('bloqueio do teste A/B', () => {
  const limpo = { achados: [], bloqueioTeste: [] };
  const rel = (auditoria, extra = {}) => ({ auditoria: auditoriaExemplo(auditoria), scan: scanExemplo(), item: { tipo: 'skill' }, verificacoes: limpo, incompleto: [], ...extra });
  assert.deepStrictEqual(motivosDeBloqueio(rel({})), { bloqueios: [], segundaConfirmacao: false, programas: [] });
  for (const [extra, motivo] of [
    [{ verificacoes: undefined }, /incompleta/],
    [{ incompleto: ['x.py (não foi lido)'] }, /incompleta/],
    [{ verificacoes: { achados: [{ nivel: 'critico' }], bloqueioTeste: [] } }, /crítico/],
    [{ verificacoes: { achados: [{ nivel: 'grave' }], bloqueioTeste: [] } }, /grave/],
    [{ verificacoes: { achados: [], bloqueioTeste: ['a.py: não é texto'] } }, /ambiente isolado/],
  ]) assert.match(motivosDeBloqueio(rel({}, extra)).bloqueios.join(' '), motivo);
  for (const [a, motivo] of [
    [{ achados: [{ nivel: 'critico' }] }, /crítico/],
    [{ veredito_seguranca: 'Não instalar' }, /Não instalar/],
    [{ contas_e_chaves: ['chave da API'] }, /conta ou chave/],
    [{ testavel: false }, /Não dá para testar/],
    [{ categoria_teste: 'nenhuma' }, /Não dá para testar/],
  ]) assert.match(motivosDeBloqueio(rel(a)).bloqueios.join(' '), motivo);
  assert.match(motivosDeBloqueio(rel({}, { copiaApagada: 'x' })).bloqueios.join(), /apagada/);
  assert.match(motivosDeBloqueio(rel({}, { item: { tipo: 'outro' } })).bloqueios.join(), /carregar/);
  assert.ok(motivosDeBloqueio(rel({}, { scan: { recomendacao: 'DO NOT INSTALL' } })).segundaConfirmacao);
});

test('os processos filhos não recebem chaves de fora', () => {
  const origem = { Path: 'x', GITHUB_TOKEN: 's', OPENAI_API_KEY: 's', ANTHROPIC_API_KEY: 'a', CLAUDECODE: '1' };
  assert.deepStrictEqual(ambienteLimpo({}, { origem }), { Path: 'x' });
  assert.deepStrictEqual(ambienteLimpo({}, { origem, claude: true }), { Path: 'x', ANTHROPIC_API_KEY: 'a' });
});
