'use strict';
const config = require('./config');
const { rodar, localizar, ambienteLimpo } = require('./processos');
const { argumento } = require('./validacao');

const texto = (v, n = 600) => (v === undefined || v === null ? '' : String(v).slice(0, n));

const GRAVIDADE = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
const peso = (a) => GRAVIDADE[String((a && a.severity) || (a && a.severidade) || '').toUpperCase()] ?? 4;
// O corte nunca deixa de fora um achado HIGH ou CRITICAL (a lista já vem ordenada).
const limiteDeCorte = (ordenada, limite) => Math.min(ordenada.length, Math.max(limite, ordenada.filter((a) => peso(a) <= 1).length));

// Lê o JSON do SkillSpector. Devolve null quando o JSON não serve.
function lerScan(saida) {
  let dados;
  try {
    const inicio = saida.indexOf('{');
    dados = JSON.parse(saida.slice(inicio, saida.lastIndexOf('}') + 1));
  } catch { return null; }
  const risco = dados && dados.risk_assessment;
  if (!risco || typeof risco.score !== 'number') return null;
  const bruta = dados.issues || dados.findings || [];
  const lista = Array.isArray(bruta) ? [...bruta].sort((a, b) => peso(a) - peso(b)) : [];
  const mostrados = limiteDeCorte(lista, 60);
  return {
    pontuacao: risco.score,
    severidade: texto(risco.severity, 40),
    recomendacao: texto(risco.recommendation, 60),
    total: lista.length,
    cortados: lista.length - mostrados,
    achados: lista.slice(0, mostrados).map((a) => {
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

module.exports = { peso, limiteDeCorte, lerScan, escanear, recomendaNaoInstalar };
