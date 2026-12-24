'use strict';
// Roda programas sempre com lista de argumentos e sem terminal intermediário.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const PERMITIDAS = [
  'PATH', 'PATHEXT', 'SYSTEMROOT', 'SYSTEMDRIVE', 'WINDIR', 'COMSPEC', 'TEMP', 'TMP', 'TMPDIR',
  'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'HOME', 'USERNAME', 'APPDATA', 'LOCALAPPDATA', 'PROGRAMDATA',
  'PROGRAMFILES', 'PROGRAMFILES(X86)', 'PROGRAMW6432', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE',
  'OS', 'LANG', 'LC_ALL', 'SHELL',
];
// Credenciais e ajustes do próprio Claude Code: entram apenas nas chamadas ao claude.
const DO_CLAUDE = [
  'ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL', 'CLAUDE_CODE_OAUTH_TOKEN',
  'CLAUDE_CONFIG_DIR', 'CLAUDE_CODE_GIT_BASH_PATH',
];

function ambienteLimpo(extras = {}, { claude = false, origem = process.env } = {}) {
  const aceitas = new Set(claude ? PERMITIDAS.concat(DO_CLAUDE) : PERMITIDAS);
  const saida = {};
  for (const [nome, valor] of Object.entries(origem)) {
    if (aceitas.has(nome.toUpperCase())) saida[nome] = valor;
  }
  return Object.assign(saida, extras);
}

// Encerra somente o processo que o app abriu (e os filhos dele).
function encerrar(filho) {
  if (!filho.pid || filho.exitCode !== null) return;
  if (process.platform === 'win32') {
    spawn('taskkill', ['/PID', String(filho.pid), '/T', '/F'], { shell: false, stdio: 'ignore', windowsHide: true })
      .on('error', () => filho.kill());
  } else {
    filho.kill('SIGKILL');
  }
}

function rodar(programa, args, opcoes = {}) {
  const { cwd, env, entrada, aoLer, sinal, tempoMs, vigiar, limiteSaida = 20 * 1024 * 1024 } = opcoes;
  return new Promise((resolver) => {
    let stdout = '';
    let stderr = '';
    let resto = '';
    let motivo = null;
    let filho;
    const fim = (codigo, erro) => {
      clearTimeout(relogio);
      clearInterval(vigia);
      if (sinal) sinal.removeEventListener('abort', cancelar);
      if (aoLer && resto) aoLer(resto);
      resolver({ codigo, stdout, stderr: erro ? stderr + erro : stderr, motivo });
    };
    const parar = (porque) => {
      if (motivo) return;
      motivo = porque;
      encerrar(filho);
    };
    const cancelar = () => parar('cancelado');
    let relogio;
    let vigia;
    if (sinal && sinal.aborted) {
      resolver({ codigo: null, stdout, stderr, motivo: 'cancelado' });
      return;
    }
    try {
      filho = spawn(programa, args, { cwd, env: env || ambienteLimpo(), shell: false, windowsHide: true });
    } catch (e) {
      resolver({ codigo: null, stdout, stderr: e.message, motivo: null });
      return;
    }
    if (tempoMs) relogio = setTimeout(() => parar('tempo'), tempoMs);
    if (vigiar) vigia = setInterval(() => { const p = vigiar(); if (p) parar(p); }, 700);
    if (sinal) sinal.addEventListener('abort', cancelar);
    filho.stdout.setEncoding('utf8');
    filho.stderr.setEncoding('utf8');
    filho.stdout.on('data', (pedaco) => {
      if (stdout.length + pedaco.length > limiteSaida) return parar('saida-grande');
      stdout += pedaco;
      if (aoLer) {
        const linhas = (resto + pedaco).split('\n');
        resto = linhas.pop();
        linhas.forEach(aoLer);
      }
    });
    filho.stderr.on('data', (pedaco) => { if (stderr.length < 200000) stderr += pedaco; });
    filho.stdin.on('error', () => {});
    filho.stdin.end(entrada || '');
    filho.on('error', (e) => fim(null, e.message));
    filho.on('close', (codigo) => fim(codigo));
  });
}

function localizar(nome) {
  const nomes = process.platform === 'win32' ? [`${nome}.exe`] : [nome];
  const pastas = String(process.env.PATH || process.env.Path || '').split(path.delimiter);
  pastas.push(path.join(os.homedir(), '.local', 'bin'));
  if (process.platform === 'win32') pastas.push('C:\\Program Files\\Git\\cmd');
  // No Windows, prefere o Git "cmd", que já configura o próprio ambiente.
  if (nome === 'git' && process.platform === 'win32') pastas.unshift('C:\\Program Files\\Git\\cmd');
  for (const pasta of pastas) {
    if (!pasta || !path.isAbsolute(pasta)) continue;
    for (const n of nomes) {
      const alvo = path.join(pasta, n);
      if (fs.existsSync(alvo)) return alvo;
    }
  }
  return null;
}

module.exports = { rodar, localizar, ambienteLimpo, encerrar };
