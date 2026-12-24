'use strict';
// Identifica a versão do código do app, para saber se o servidor ligado está desatualizado.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

function versaoDoCodigo(raiz) {
  const listar = (pasta) => fs.readdirSync(path.join(raiz, pasta)).sort().map((n) => path.join(pasta, n));
  const soma = crypto.createHash('sha256');
  for (const arquivo of ['servidor.js', ...listar('lib'), ...listar('publico')]) {
    const inteiro = path.join(raiz, arquivo);
    if (fs.statSync(inteiro).isFile()) soma.update(arquivo).update('\0').update(fs.readFileSync(inteiro)).update('\0');
  }
  return soma.digest('hex').slice(0, 16);
}

module.exports = { versaoDoCodigo };
