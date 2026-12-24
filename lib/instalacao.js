'use strict';
// Monta o passo a passo apenas com dados validados. O app nunca instala nada.
const path = require('node:path');
const { nomeDePacote, parteSegura, caminhoSeguro } = require('./validacao');

// Aspas simples do PowerShell; as aspas "curvas" também contam como aspas lá.
const psAspas = (s) => `'${String(s).replace(/['\u2018\u2019\u201a\u201b]/g, '$&$&')}'`;

function montarPassos(relatorio, { pastaCopias, copiaExiste }) {
  const { origem = {}, item = {} } = relatorio;
  const repoOk = parteSegura(origem.dono) && parteSegura(origem.repo);
  const link = repoOk ? `https://github.com/${origem.dono}/${origem.repo}` : null;
  const incerto = (motivo) => ({ certo: false, motivo, link, comandos: [], conferir: [], desinstalar: [] });
  if (!repoOk) return incerto('O endereço do repositório não pôde ser confirmado.');

  if (item.tipo === 'plugin') {
    let loja = null;
    if (origem.catalogo && nomeDePacote(origem.nomeCatalogo)) {
      loja = { nome: origem.nomeCatalogo, mkt: 'claude-plugins-official', adicionar: 'anthropics/claude-plugins-official' };
    } else if (nomeDePacote(item.nome) && nomeDePacote(item.marketplace)) {
      loja = { nome: item.nome, mkt: item.marketplace, adicionar: `${origem.dono}/${origem.repo}` };
    }
    if (!loja) return incerto('Este repositório não traz uma lista de instalação (marketplace.json) que o app consiga confirmar.');
    const alvo = `${loja.nome}@${loja.mkt}`;
    return {
      certo: true,
      tipo: 'plugin',
      link,
      comandos: [
        { onde: 'claude', rotulo: 'Cadastrar a loja (marketplace) do plugin', texto: `/plugin marketplace add ${loja.adicionar}` },
        { onde: 'claude', rotulo: 'Instalar o plugin. Se aparecer a pergunta sobre o escopo, escolha "Project" (só este projeto)', texto: `/plugin install ${alvo}` },
      ],
      conferir: [{ onde: 'claude', rotulo: 'Ver a lista de plugins instalados', texto: '/plugin' }],
      desinstalar: [{ onde: 'claude', rotulo: 'Remover o plugin', texto: `/plugin uninstall ${alvo}` }],
    };
  }

  if (item.tipo === 'skill') {
    const nome = nomeDePacote(item.nome) ? item.nome : nomeDePacote(origem.repo) ? origem.repo : null;
    const partes = [origem.pasta || '', item.pasta || ''].filter(Boolean).join('/');
    if (!nome) return incerto('O nome da skill tem caracteres que o app não consegue usar com segurança.');
    // Pastas como ".claude/skills/x" são aceitas; o resto segue a regra estrita.
    if (!caminhoSeguro(partes)) return incerto('A pasta da skill tem um nome que o app não consegue usar com segurança.');
    if (!copiaExiste) return incerto('A cópia analisada foi apagada. Avalie o link de novo para instalar exatamente o que foi analisado.');
    const fonte = path.join(pastaCopias, relatorio.id, ...partes.split('/').filter(Boolean));
    const destino = `.claude\\skills\\${nome}`;
    return {
      certo: true,
      tipo: 'skill',
      link,
      comandos: [
        { onde: 'powershell', rotulo: 'Criar a pasta de skills dentro do seu projeto', texto: "New-Item -ItemType Directory -Force '.claude\\skills' | Out-Null" },
        { onde: 'powershell', rotulo: 'Copiar a skill analisada para o seu projeto (se já existir uma pasta com esse nome, apague-a antes)', texto: `Copy-Item -Recurse -LiteralPath ${psAspas(fonte)} -Destination ${psAspas(destino)}` },
      ],
      conferir: [{ onde: 'claude', rotulo: 'Ver quais skills o Claude encontrou', texto: '/skills' }],
      desinstalar: [{ onde: 'powershell', rotulo: 'Apagar a pasta da skill do projeto', texto: `Remove-Item -Recurse -LiteralPath ${psAspas(destino)}` }],
    };
  }
  return incerto('Não foi identificado se é um plugin ou uma skill.');
}

module.exports = { montarPassos, psAspas };
