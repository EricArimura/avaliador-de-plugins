'use strict';

const DONO = '[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})';
const PARTE = '[A-Za-z0-9._-]{1,100}';
const LINK = new RegExp(`^https://github\\.com/(${DONO})/(${PARTE}?)(?:\\.git)?(?:/tree/(${PARTE})((?:/${PARTE})*))?/?$`);

// Um pedaço de caminho seguro: não é "." nem "..", nem começa com "-".
function parteSegura(p) {
  return typeof p === 'string' && /^[A-Za-z0-9._-]{1,100}$/.test(p) && p !== '.' && p !== '..' && !p.startsWith('-') && p.toLowerCase() !== '.git';
}

function caminhoSeguro(pasta) {
  if (pasta === '') return true;
  return typeof pasta === 'string' && pasta.length <= 300 && pasta.split('/').every(parteSegura);
}

function lerLink(texto) {
  if (typeof texto !== 'string' || texto.length > 500) return null;
  const m = LINK.exec(texto.trim());
  if (!m) return null;
  const [, dono, repo, ref = '', resto = ''] = m;
  const pasta = resto.slice(1);
  if (!parteSegura(repo) || (ref && !parteSegura(ref)) || !caminhoSeguro(pasta)) return null;
  return { dono, repo, ref, pasta, sha: '' };
}

function lerNome(texto) {
  if (typeof texto !== 'string') return null;
  const nome = texto.trim().replace(/\s+/g, ' ');
  return /^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,59}$/u.test(nome) ? nome : null;
}

// Protege contra um argumento ser lido como opção do programa.
function argumento(valor) {
  if (typeof valor !== 'string' || !valor || valor.startsWith('-') || /[\0\r\n]/.test(valor)) {
    throw new Error('Argumento inválido.');
  }
  return valor;
}

const shaValido = (s) => typeof s === 'string' && /^[0-9a-f]{40}$/i.test(s);
const idValido = (s) => typeof s === 'string' && /^[a-z0-9][a-z0-9-]{7,39}$/.test(s);
const nomeDePacote = (s) => typeof s === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(s);

module.exports = { lerLink, lerNome, argumento, caminhoSeguro, parteSegura, shaValido, idValido, nomeDePacote };
