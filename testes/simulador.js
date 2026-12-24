'use strict';
// Imita o "claude", o download e o SkillSpector. Usado pelos testes e pela demonstração.
const fs = require('node:fs');
const path = require('node:path');

const auditoriaExemplo = (extra = {}) => ({
  resumo_frase: 'Uma skill que guarda anotações do projeto.',
  resumo_riscos: ['Pode gastar um pouco mais do seu limite.'],
  o_que_e: 'Uma skill que guarda anotações úteis do projeto.',
  o_que_faz: 'Cria um arquivo de notas e o consulta antes de trabalhar.',
  finalidade: 'Evitar repetir erros entre uma conversa e outra.',
  para_quem: 'Quem usa o Claude Code no mesmo projeto várias vezes.',
  tipo: 'skill',
  roda_no_computador: [],
  sai_pela_rede: [],
  le_e_escreve: ['Lê e escreve o arquivo .claude/napkin.md do projeto.'],
  contas_e_chaves: [],
  custo_externo: 'Nenhum.',
  licenca: 'MIT',
  achados: [{ nivel: 'atencao', arquivo: 'SKILL.md', linha: 12, o_que_faz: 'Pede para ser usada em toda conversa.', por_que_importa: 'Gasta um pouco mais do limite.', como_reduzir: 'Usar só nos projetos em que fizer sentido.' }],
  avaliacao_skillspector: [],
  configuracao_segura: ['Instale só no projeto em que vai usar.'],
  arquivos_nao_lidos: [],
  como_desinstalar: ['Apague também o arquivo .claude/napkin.md, se não quiser guardar as notas.'],
  categoria_teste: 'codigo',
  testavel: true,
  motivo_testavel: 'Não precisa de conta nem de programa extra.',
  veredito_seguranca: 'Seguro',
  justificativa_veredito: 'Não foram encontrados programas nem acesso à internet.',
  ...extra,
});

const scanExemplo = () => ({ pontuacao: 0, severidade: 'LOW', recomendacao: 'SAFE', total: 0, cortados: 0, achados: [] });

// Linhas do stream-json de uma leitura completa de todos os arquivos da pasta.
function leituras(pasta) {
  const linhas = [];
  let n = 0;
  const andar = (p) => {
    for (const e of fs.readdirSync(p, { withFileTypes: true })) {
      const cheio = path.join(p, e.name);
      if (e.isDirectory()) { andar(cheio); continue; }
      const id = `r${n++}`;
      linhas.push(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name: 'Read', input: { file_path: cheio, limit: 100000 } }] } }));
      linhas.push(JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id }] } }));
    }
  };
  andar(pasta);
  return linhas;
}

const linhaResultado = (extra) => JSON.stringify({ type: 'result', subtype: 'success', is_error: false, duration_ms: 42000, total_cost_usd: 0.11, result: 'ok', ...extra });

const EDITAR = `
  function editar(tarefas, id, novoTitulo) {
    const erro = validar(novoTitulo);
    if (erro) throw new Error(erro);
    return tarefas.map((t) => (t.id === id ? { ...t, titulo: String(novoTitulo).trim() } : t));
  }
`;

// Escreve uma solução do cenário "código" na pasta da rodada.
function resolverCodigo(pasta) {
  const arquivo = path.join(pasta, 'app', 'tasks.js');
  const codigo = fs.readFileSync(arquivo, 'utf8');
  fs.writeFileSync(arquivo, codigo.replace('  const api = { ', `${EDITAR}\n  const api = { editar, `));
}

// comPlugin: se as rodadas B usam a skill. auditoria: campos para sobrescrever.
function claudeSimulado({ auditoria = {}, comPlugin = true, pedidos = [], ler = true } = {}) {
  return async (pedido) => {
    pedidos.push(pedido);
    const { args, entrada, cwd } = pedido;
    const ok = (stdout) => ({ codigo: 0, stdout, stderr: '', motivo: null });
    if (args[0] === '--version') return ok('2.1.351 (Claude Code)\n');
    if (args.includes('--add-dir') && args.includes('--json-schema')) {
      const pasta = args[args.indexOf('--add-dir') + 1];
      return ok([...(ler ? leituras(pasta) : []), linhaResultado({ total_cost_usd: 0.21, structured_output: auditoriaExemplo(auditoria) })].join('\n'));
    }
    if (args.includes('--json-schema')) {
      // Julgamento: dá nota maior a quem anotou a solução como "cuidadosa".
      const entregas = [...entrada.matchAll(/===== ENTREGA (\w) =====([\s\S]*?)(?=\n===== ENTREGA|$)/g)].map(([, rotulo, corpo]) => {
        const boa = corpo.includes('cuidadosa');
        return { rotulo, nota: boa ? 5 : 3, criterios_atendidos: boa ? [1, 2] : [1], pontos_fortes: boa ? 'Trata erros e permite cancelar.' : 'Faz o pedido.', problemas: boa ? 'Nenhum relevante.' : 'Não dá para cancelar a edição.' };
      });
      return ok(linhaResultado({ total_cost_usd: 0.08, structured_output: { entregas, comparacao: 'Duas entregas tratam melhor os erros.' } }));
    }
    const usaPlugin = comPlugin && /rodadas[\\/]B/.test(cwd);
    resolverCodigo(cwd);
    if (usaPlugin) fs.appendFileSync(path.join(cwd, 'app', 'tasks.js'), '// versão cuidadosa\n');
    const ferramentas = usaPlugin ? [{ type: 'tool_use', name: 'Skill', input: { skill: 'napkin' } }] : [{ type: 'tool_use', name: 'Edit', input: { file_path: 'app/tasks.js' } }];
    return ok([
      JSON.stringify({ type: 'system', subtype: 'init', plugins: [] }),
      JSON.stringify({ type: 'assistant', message: { content: ferramentas } }),
      linhaResultado({
        total_cost_usd: usaPlugin ? 0.14 : 0.11,
        modelUsage: { modelo: { inputTokens: 1000, outputTokens: usaPlugin ? 900 : 700, cacheReadInputTokens: 20000, cacheCreationInputTokens: 500 } },
        permission_denials: usaPlugin ? [] : [{ tool_name: 'Bash' }],
      }),
    ].join('\n'));
  };
}

async function baixarSimulado(origem, destino) {
  fs.mkdirSync(destino, { recursive: true });
  fs.writeFileSync(path.join(destino, 'SKILL.md'), '---\nname: napkin\ndescription: Anotações do projeto.\n---\n# napkin\n');
  return { commit: 'a'.repeat(40), bytes: 100 };
}

module.exports = { leituras, claudeSimulado, baixarSimulado, scanExemplo, auditoriaExemplo };
