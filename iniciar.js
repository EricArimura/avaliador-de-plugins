'use strict';
// Liga o servidor escondido, abre o navegador e termina assim que a página carrega.
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');
const config = require('./lib/config');
const { versaoDoCodigo } = require('./lib/versao');

const porta = Number(process.env.PORTA) || config.PORTA;
const url = `http://127.0.0.1:${porta}`;

function abrirNavegador() {
  if (process.env.AVALIADOR_SEM_NAVEGADOR || process.platform !== 'win32') return;
  spawn('explorer.exe', [url], { shell: false, stdio: 'ignore', detached: true }).unref();
}

// Lê a página de quem usa a porta. Devolve null se não for o avaliador.
function lerAberto() {
  return new Promise((resolver) => {
    const pedido = http.get(url, { timeout: 3000 }, (r) => {
      let texto = '';
      r.setEncoding('utf8');
      r.on('data', (p) => { if (texto.length < 20000) texto += p; });
      r.on('end', () => {
        if (!texto.includes('<title>Avaliador de plugins</title>')) return resolver(null);
        const meta = (nome) => (new RegExp(`name="${nome}" content="([^"]*)"`).exec(texto) || [])[1] || '';
        return resolver({ token: meta('token'), versao: meta('versao') });
      });
    });
    pedido.on('timeout', () => pedido.destroy());
    pedido.on('error', () => resolver(null));
  });
}

// Desliga a versão antiga e espera ela sair. Devolve false se houver uma avaliação em andamento.
async function trocarVersao(token) {
  const r = await fetch(`${url}/api/desligar`, {
    method: 'POST', headers: { Origin: url, 'X-Token': token, 'Content-Type': 'application/json' }, body: JSON.stringify({ agora: true }),
  });
  if (!r.ok) return false;
  const { esperaMs = 0 } = await r.json();
  if (esperaMs > 1000) console.log('Trocando pela versão nova. Só desta vez, pode levar até 5 minutos. Não feche esta janela.');
  const fim = Date.now() + esperaMs + 10000;
  while (Date.now() < fim) {
    await new Promise((ok) => setTimeout(ok, 300));
    if (!(await portaOcupada())) return true;
  }
  return falhar('A versão antiga não desligou. Reinicie o computador e abra o iniciar.cmd de novo.');
}

// Só testa a conexão, sem abrir a página.
function portaOcupada() {
  return new Promise((resolver) => {
    const s = net.connect(porta, '127.0.0.1');
    s.on('connect', () => { s.destroy(); resolver(true); });
    s.on('error', () => resolver(false));
  });
}

function falhar(mensagem) {
  console.error(mensagem);
  process.exit(1);
}

async function iniciar() {
  const aberto = await lerAberto();
  // Com uma avaliação em andamento, a versão antiga continua até terminar.
  if (aberto && (aberto.versao === versaoDoCodigo(__dirname) || !(await trocarVersao(aberto.token)))) {
    abrirNavegador();
    return;
  }
  fs.mkdirSync(config.DADOS, { recursive: true });
  const registro = path.join(config.DADOS, 'servidor.log');
  const saida = fs.openSync(registro, 'w');
  const filho = spawn(process.execPath, [path.join(__dirname, 'servidor.js')], {
    cwd: __dirname, shell: false, detached: true, windowsHide: true, stdio: ['ignore', saida, saida, 'ipc'],
  });
  const soltar = () => {
    if (filho.connected) filho.disconnect();
    filho.unref();
    process.exit(0);
  };
  const limite = setTimeout(() => falhar('O avaliador demorou demais para ligar. Tente de novo.'), 20000);
  filho.on('message', (m) => {
    if (m === 'pronto') {
      clearTimeout(limite);
      abrirNavegador();
      setTimeout(soltar, 15000); // se o navegador demorar, a janela fecha mesmo assim
    }
    if (m === 'pagina') soltar();
  });
  filho.on('error', (e) => falhar(`Não foi possível ligar o avaliador: ${e.message}`));
  filho.on('exit', () => falhar(`O avaliador não conseguiu ligar.\n${fs.readFileSync(registro, 'utf8').slice(0, 1000)}`));
}

iniciar().catch((e) => falhar(`Não foi possível ligar o avaliador: ${e.message}`));
