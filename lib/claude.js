'use strict';
// Ponto único de chamada ao "claude". Os testes trocam o executor por um simulador.
const { rodar, localizar, ambienteLimpo } = require('./processos');

async function executorReal({ args, entrada, cwd, envExtra, aoLer, sinal, tempoMs }) {
  const programa = localizar('claude');
  if (!programa) return { codigo: null, stdout: '', stderr: 'O programa claude não foi encontrado.', motivo: null };
  return rodar(programa, args, {
    cwd, entrada, aoLer, sinal, tempoMs, env: ambienteLimpo(envExtra, { claude: true }),
  });
}

let executor = executorReal;

function definirExecutor(novo) {
  executor = novo || executorReal;
}

function chamarClaude(pedido) {
  return executor(pedido);
}

// Lê a resposta de "--output-format json" (objeto) ou a linha "result" do stream-json.
function lerResultado(texto) {
  let dados;
  try { dados = JSON.parse(texto); } catch {
    // stream-json: um objeto por linha; vale a linha "result".
    dados = String(texto).split('\n').map((l) => { try { return JSON.parse(l); } catch { return null; } });
  }
  if (Array.isArray(dados)) dados = dados.filter((d) => d && d.type === 'result').pop();
  if (!dados || dados.type !== 'result') return null;
  let estruturado = dados.structured_output;
  if (!estruturado && typeof dados.result === 'string') {
    try { estruturado = JSON.parse(dados.result); } catch { estruturado = null; }
  }
  return {
    ok: !dados.is_error && dados.subtype === 'success',
    subtipo: dados.subtype || '',
    texto: typeof dados.result === 'string' ? dados.result : '',
    estruturado: estruturado || null,
    custo: Number(dados.total_cost_usd) || 0,
    duracaoMs: Number(dados.duration_ms) || 0,
  };
}

function explicarFalha(r, resultado) {
  if (r.motivo === 'cancelado') return 'Cancelado.';
  if (r.motivo === 'tempo') return 'O Claude passou do tempo máximo.';
  if (resultado && /max_budget/.test(resultado.subtipo)) return 'O Claude atingiu o limite de custo definido pelo app.';
  const detalhe = (resultado && resultado.texto) || r.stderr || r.stdout || '';
  return 'O Claude não devolveu uma resposta válida. ' + detalhe.trim().slice(0, 400);
}

async function versaoClaude() {
  const r = await chamarClaude({ args: ['--version'], tempoMs: 15000 });
  const m = /(\d+\.\d+\.\d+)/.exec(r.stdout || '');
  return m ? m[1] : null;
}

module.exports = { versaoClaude, chamarClaude, definirExecutor, lerResultado, explicarFalha };
