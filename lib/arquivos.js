'use strict';
// Operações de pasta que nunca seguem atalhos nem junções.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

function percorrer(pasta, aoArquivo, limite = { n: 100000 }, relativo = '') {
  let entradas;
  try { entradas = fs.readdirSync(path.join(pasta, relativo), { withFileTypes: true }); } catch { if (limite.erros) limite.erros.push(relativo || '.'); return; }
  for (const e of entradas) {
    const rel = relativo ? `${relativo}/${e.name}` : e.name;
    if (limite.n-- <= 0) return;
    if (e.isSymbolicLink()) { if (limite.atalhos) limite.atalhos.push(rel); continue; }
    if (e.isDirectory()) percorrer(pasta, aoArquivo, limite, rel);
    else if (e.isFile()) aoArquivo(rel, path.join(pasta, rel));
  }
}

function medir(pasta) {
  let bytes = 0;
  let arquivos = 0;
  percorrer(pasta, (_, cheio) => {
    try { bytes += fs.statSync(cheio).size; arquivos++; } catch { /* arquivo sumiu */ }
  });
  return { bytes, arquivos };
}

function copiar(origem, destino, ignorar = () => false) {
  fs.mkdirSync(destino, { recursive: true });
  percorrer(origem, (rel, cheio) => {
    if (ignorar(rel)) return;
    const alvo = path.join(destino, rel);
    fs.mkdirSync(path.dirname(alvo), { recursive: true });
    fs.copyFileSync(cheio, alvo);
  });
}

// Apaga a pasta. Um atalho ou junção é removido sem tocar no destino dele.
function apagarSemSeguir(alvo) {
  let info;
  try { info = fs.lstatSync(alvo); } catch { return; }
  if (info.isSymbolicLink()) {
    try { fs.unlinkSync(alvo); } catch { fs.rmdirSync(alvo); }
  } else if (info.isDirectory()) {
    for (const nome of fs.readdirSync(alvo)) apagarSemSeguir(path.join(alvo, nome));
    fs.rmdirSync(alvo);
  } else {
    try { fs.unlinkSync(alvo); } catch {
      fs.chmodSync(alvo, 0o666); // arquivos do Git costumam ser somente leitura
      fs.unlinkSync(alvo);
    }
  }
}

function dentroDe(base, alvo) {
  const rel = path.relative(base, alvo);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

// Impressão digital do conteúdo: muda se qualquer arquivo mudar, sumir ou aparecer.
function resumirPasta(pasta) {
  const itens = [];
  percorrer(pasta, (rel, cheio) => {
    itens.push(`${rel}\0${crypto.createHash('sha256').update(fs.readFileSync(cheio)).digest('hex')}`);
  });
  return crypto.createHash('sha256').update(itens.sort().join('\n')).digest('hex');
}

module.exports = { resumirPasta, percorrer, medir, copiar, apagarSemSeguir, dentroDe };
