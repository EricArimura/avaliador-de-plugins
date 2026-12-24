'use strict';
const crypto = require('node:crypto');

const CABECALHOS = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Cache-Control': 'no-store',
};

const novoToken = () => crypto.randomBytes(32).toString('hex');

function tokenConfere(recebido, certo) {
  const a = Buffer.from(String(recebido || ''));
  const b = Buffer.from(certo);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Devolve null quando o pedido pode seguir, ou o motivo da recusa.
function conferirPedido({ metodo, caminho, cabecalhos }, { porta, token }) {
  const host = String(cabecalhos.host || '').toLowerCase();
  if (host !== `127.0.0.1:${porta}` && host !== `localhost:${porta}`) return 'Endereço (Host) não permitido.';
  const origem = cabecalhos.origin;
  if (origem !== undefined && origem !== `http://${host}`) return 'Origem não permitida.';
  const altera = metodo !== 'GET' && metodo !== 'HEAD';
  if (altera && origem === undefined) return 'Origem não informada.';
  if ((altera || caminho.startsWith('/api/')) && !tokenConfere(cabecalhos['x-token'], token)) return 'Token inválido. Recarregue a página.';
  return null;
}

module.exports = { CABECALHOS, novoToken, conferirPedido };
