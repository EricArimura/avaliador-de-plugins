'use strict';
// Site de relatórios (pasta docs/). Uso: node site.js incluir <relatorio.json> | retirar <nome> | gerar
const { criarSite } = require('./lib/site');

const USO = `Uso:
  node site.js incluir <caminho-do-relatorio.json>
  node site.js retirar <nome-do-item>
  node site.js gerar`;

function principal([comando, alvo, ...resto]) {
  const site = criarSite();
  if (comando === 'incluir' && alvo && !resto.length) {
    const slug = site.incluir(alvo);
    return `Incluído: ${slug}. As páginas estão em docs/. Nada foi publicado.`;
  }
  if (comando === 'retirar' && alvo && !resto.length) {
    site.retirar(alvo);
    return `Retirado: ${alvo}. As páginas foram geradas de novo. Nada foi publicado.`;
  }
  if (comando === 'gerar' && !alvo) {
    return `Site gerado em docs/ com ${site.gerar().length} relatório(s). Nada foi publicado.`;
  }
  throw new Error(USO);
}

try {
  console.log(principal(process.argv.slice(2)));
} catch (erro) {
  console.error(erro.message);
  process.exitCode = 1;
}
