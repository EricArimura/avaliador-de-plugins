'use strict';
// Monta o passo a passo apenas com dados validados. O app nunca instala nada.
const path = require('node:path');
const { nomeDePacote, parteSegura, caminhoSeguro, shaValido } = require('./validacao');
const { nivelMaximo } = require('./verificacoes');

// Primeira versão do Claude Code que aceita "dono/repo#commit" em um marketplace.
const VERSAO_QUE_FIXA = [2, 1, 324];
function podeFixar(versao) {
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(String(versao || ''));
  if (!m) return false;
  for (let i = 0; i < 3; i++) {
    const n = Number(m[i + 1]);
    if (n !== VERSAO_QUE_FIXA[i]) return n > VERSAO_QUE_FIXA[i];
  }
  return true;
}

// Aspas simples do PowerShell; as aspas "curvas" também contam como aspas lá.
const psAspas = (s) => `'${String(s).replace(/['\u2018\u2019\u201a\u201b]/g, '$&$&')}'`;

function montarPassos(relatorio, { pastaCopias, copiaExiste, versaoClaude, hashAtual, shaNoCatalogo }) {
  const { origem = {}, item = {} } = relatorio;
  const repoOk = parteSegura(origem.dono) && parteSegura(origem.repo);
  const link = repoOk ? `https://github.com/${origem.dono}/${origem.repo}` : null;
  const incerto = (motivo, reavaliar = false) => ({ certo: false, motivo, reavaliar, link, avisos: [], comandos: [], conferir: [], desinstalar: [] });
  if (!repoOk) return incerto('O endereço do repositório não pôde ser confirmado.');
  if (nivelMaximo(relatorio.verificacoes).criticos) {
    return incerto('As verificações fixas acharam um risco crítico, então o app não monta os comandos de instalação.');
  }
  const commit = String(origem.commit || '');

  if (item.tipo === 'plugin') {
    let loja = null;
    const avisos = [];
    let reavaliar = false;
    let versao = '';
    if (origem.catalogo && nomeDePacote(origem.nomeCatalogo)) {
      // O marketplace oficial não aceita fixar uma versão; só dá para comparar.
      loja = { nome: origem.nomeCatalogo, mkt: 'claude-plugins-official', adicionar: 'anthropics/claude-plugins-official' };
      avisos.push('O marketplace oficial não permite escolher a versão: será instalada a que estiver no catálogo.');
      if (shaNoCatalogo && shaNoCatalogo.toLowerCase() === commit.toLowerCase()) {
        versao = `hoje o catálogo aponta para a mesma versão analisada (${commit.slice(0, 7)})`;
      } else {
        avisos.push(shaNoCatalogo
          ? 'Atenção: o catálogo aponta hoje para uma versão diferente da que foi analisada.'
          : 'Atenção: não dá para saber se a versão do catálogo é a mesma que foi analisada.');
        reavaliar = true;
      }
    } else if (nomeDePacote(item.nome) && nomeDePacote(item.marketplace)) {
      if (!shaValido(commit)) return incerto('Não há um código de versão (commit) confiável para fixar a instalação.', true);
      if (!podeFixar(versaoClaude)) {
        return incerto(`Para instalar exatamente a versão analisada é preciso o Claude Code 2.1.324 ou mais novo. Versão encontrada: ${versaoClaude || 'desconhecida'}. Atualize o Claude Code e reavalie.`, true);
      }
      loja = { nome: item.nome, mkt: item.marketplace, adicionar: `${origem.dono}/${origem.repo}#${commit.toLowerCase()}` };
      versao = `a versão analisada, fixada no commit ${commit.slice(0, 7)}`;
      avisos.push(`Se o marketplace "${loja.mkt}" já estiver cadastrado, remova antes com /plugin marketplace remove ${loja.mkt}.`);
    }
    if (!loja) return incerto('Este repositório não traz uma lista de instalação (marketplace.json) que o app consiga confirmar.');
    avisos.push(`Deixe a atualização automática desligada: em /plugin, aba Marketplaces, abra "${loja.mkt}" e confira.`);
    const alvo = `${loja.nome}@${loja.mkt}`;
    return {
      certo: true,
      tipo: 'plugin',
      link,
      versao,
      avisos,
      reavaliar,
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
    if (!copiaExiste) return incerto('A cópia analisada foi apagada. Avalie de novo para instalar exatamente o que foi analisado.', true);
    if (!relatorio.hash || hashAtual !== relatorio.hash) {
      return incerto('Não dá para garantir que a cópia no seu computador é a mesma que foi analisada. Reavalie.', true);
    }
    const fonte = path.join(pastaCopias, relatorio.id, ...partes.split('/').filter(Boolean));
    const destino = `.claude\\skills\\${nome}`;
    return {
      certo: true,
      tipo: 'skill',
      link,
      versao: `a cópia analisada${commit ? `, versão ${commit.slice(0, 7)}` : ''}`,
      avisos: [],
      reavaliar: false,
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

module.exports = { podeFixar, montarPassos, psAspas };
