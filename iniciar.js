'use strict';
// Liga o servidor escondido, abre o navegador e termina assim que a página carrega.
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { spawn } = require('node:child_process');
const config = require('./lib/config');

const porta = Number(process.env.PORTA) || config.PORTA;
const url = `http://127.0.0.1:${porta}`;

function abrirNavegador() {
  if (process.env.AVALIADOR_SEM_NAVEGADOR || process.platform !== 'win32') return;
  spawn('explorer.exe', [url], { shell: false, stdio: 'ignore', detached: true }).unref();
}

// Confere se quem já usa a porta é mesmo o avaliador.
function jaAberto() {
  return new Promise((resolver) => {
    const pedido = http.get(url, { timeout: 3000 }, (r) => {
      let texto = '';
      r.setEncoding('utf8');
      r.on('data', (p) => { if (texto.length < 20000) texto += p; });
      r.on('end', () => resolver(texto.includes('<title>Avaliador de plugins</title>')));
    });
    pedido.on('timeout', () => pedido.destroy());
    pedido.on('error', () => resolver(false));
  });
}

function falhar(mensagem) {
  console.error(mensagem);
  process.exit(1);
}

async function iniciar() {
  if (await jaAberto()) {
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

iniciar();
