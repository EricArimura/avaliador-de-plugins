'use strict';
const config = require('./config');
const { rodar, localizar, ambienteLimpo } = require('./processos');
const { argumento } = require('./validacao');

const texto = (v, n = 600) => (v === undefined || v === null ? '' : String(v).slice(0, n));

// Lê o JSON do SkillSpector. Devolve null quando o JSON não serve.
function lerScan(saida) {
  let dados;
  try {
    const inicio = saida.indexOf('{');
    dados = JSON.parse(saida.slice(inicio, saida.lastIndexOf('}') + 1));
  } catch { return null; }
  const risco = dados && dados.risk_assessment;
  if (!risco || typeof risco.score !== 'number') return null;
  const lista = dados.issues || dados.findings || [];
  return {
    pontuacao: risco.score,
    severidade: texto(risco.severity, 40),
    recomendacao: texto(risco.recommendation, 60),
    total: Array.isArray(lista) ? lista.length : 0,
    achados: (Array.isArray(lista) ? lista : []).slice(0, 60).map((a) => {
      const local = a.location || {};
      return {
        regra: texto(a.id || a.rule_id, 40),
        severidade: texto(a.severity, 40),
        categoria: texto(a.category, 80),
        titulo: texto(a.pattern || a.title || a.category, 200),
        arquivo: texto(local.file || a.file, 300),
        linha: Number(local.start_line || a.line) || 0,
        explicacao: texto(a.explanation || a.message || a.finding, 600),
      };
    }),
  };
}

const recomendaNaoInstalar = (scan) => Boolean(scan && /do[\s_-]*not[\s_-]*install/i.test(scan.recomendacao));

async function escanear(pasta, { sinal } = {}) {
  const programa = localizar('skillspector');
  if (!programa) return { erro: 'O SkillSpector não foi encontrado neste computador.' };
  const env = ambienteLimpo({ PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' });
  const r = await rodar(programa, ['scan', argumento(pasta), '--no-llm', '--format', 'json'], { env, sinal, tempoMs: config.TEMPO_SCAN });
  if (r.motivo === 'cancelado') throw new Error('Cancelado.');
  // Código de saída diferente de 0 não é falha quando o JSON é válido.
  const lido = lerScan(r.stdout);
  if (lido) return lido;
  return { erro: 'O SkillSpector não devolveu um resultado legível. ' + (r.stderr || r.stdout).trim().slice(0, 300) };
}

module.exports = { lerScan, escanear, recomendaNaoInstalar };
