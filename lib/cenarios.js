'use strict';
// Tarefas do teste A/B. A lista é fixa: nada daqui vem do repositório ou do modelo.

const CABECALHO = `const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
`;

const TESTE_ORIGINAL = `
test('funções originais continuam funcionando', () => {
  const t = require('../app/tasks.js');
  assert.notStrictEqual(t.validar('   '), '');
  const uma = t.adicionar([], '  Comprar pão  ');
  assert.deepStrictEqual(uma, [{ id: 1, titulo: 'Comprar pão', concluida: false }]);
  assert.strictEqual(t.alternar(uma, 1)[0].concluida, true);
  assert.deepStrictEqual(t.remover(uma, 1), []);
});
test('filtrar continua funcionando', () => {
  const t = require('../app/tasks.js');
  const lista = t.alternar(t.adicionar(t.adicionar([], 'a'), 'b'), 1);
  assert.strictEqual(t.filtrar(lista, 'pendentes')[0].titulo, 'b');
  assert.strictEqual(t.filtrar(lista, 'concluidas')[0].titulo, 'a');
});
`;

const palavras = (texto) => (texto.trim().match(/[\p{L}\p{N}]+(?:[-'.,:/][\p{L}\p{N}]+)*/gu) || []).length;

const CENARIOS = {
  codigo: {
    titulo: 'Código',
    como: 'Pedimos para adicionar a edição de título em um pequeno app de tarefas, com testes. Depois rodamos testes que o Claude não viu.',
    app: true,
    conversas: [
      'Este é um pequeno app de lista de tarefas. Adicione a edição do título de uma tarefa. Em app/tasks.js, crie a função pura editar(tarefas, id, novoTitulo), exportada junto das outras: ela remove espaços das pontas, lança erro se o título ficar vazio e não altera a lista original. Adicione também um botão "Editar" na tela. Escreva testes para a função na pasta tests. Não é preciso rodar nada.',
    ],
    criterios: [
      'A tela trata o erro de título vazio na edição',
      'Dá para cancelar a edição',
      'A edição funciona pelo teclado',
      'Os testes escritos cobrem casos de erro',
    ],
    testes: CABECALHO + TESTE_ORIGINAL + `
test('editar muda o título sem alterar a lista original', () => {
  const t = require('../app/tasks.js');
  const lista = t.adicionar(t.adicionar([], 'a'), 'b');
  const nova = t.editar(lista, 2, '  novo  ');
  assert.strictEqual(nova[1].titulo, 'novo');
  assert.strictEqual(nova[0].titulo, 'a');
  assert.strictEqual(lista[1].titulo, 'b');
});
test('editar recusa título vazio', () => {
  const t = require('../app/tasks.js');
  assert.throws(() => t.editar(t.adicionar([], 'a'), 1, '   '));
});
`,
  },
  visual: {
    titulo: 'Visual',
    como: 'Pedimos para melhorar a aparência de um pequeno app de tarefas sem mudar o que ele faz.',
    app: true,
    conversas: [
      'Este é um pequeno app de lista de tarefas. Melhore o visual da tela (app/index.html e app/style.css) sem mudar o comportamento. Não altere app/tasks.js, não troque os ids nem os atributos data-filtro e não use bibliotecas ou arquivos da internet.',
    ],
    criterios: [
      'Se adapta bem a telas de celular',
      'Mostra o foco do teclado de forma visível',
      'Usa cores com bom contraste',
      'Trata bem a lista vazia ou os estados da tela',
    ],
    testes: CABECALHO + TESTE_ORIGINAL + `
test('a tela mantém os pontos usados pelo programa', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'app', 'index.html'), 'utf8');
  for (const id of ['form', 'titulo', 'erro', 'filtros', 'lista']) assert.ok(html.includes('id="' + id + '"'), id);
  for (const f of ['todas', 'pendentes', 'concluidas']) assert.ok(html.includes('data-filtro="' + f + '"'), f);
  assert.ok(!/(src|href)="https?:/.test(html), 'não usa arquivos da internet');
});
`,
  },
  escrita: {
    titulo: 'Escrita',
    como: 'Pedimos um texto curto de divulgação a partir de fatos inventados.',
    app: false,
    conversas: [
      'Escreva em português um texto de divulgação, de 80 a 130 palavras, usando somente estes fatos: a padaria Flor do Vale abre no dia 12 de maio, na Rua das Acácias, 45; o pão de fermentação natural custa R$ 18; há café grátis no primeiro dia; funciona de terça a domingo, das 7h às 19h. Não invente outros fatos. Salve no arquivo texto.md.',
    ],
    criterios: [
      'Não inventa fatos',
      'Começa com uma frase que chama a atenção',
      'Termina com um convite claro',
      'Linguagem natural, sem exageros',
    ],
    arquivo: 'texto.md',
    conferir: (texto) => [
      ['O nome da padaria aparece', /Flor do Vale/i.test(texto)],
      ['A data aparece', /12 de maio|12\/0?5/i.test(texto)],
      ['O endereço aparece', /Acácias,?\s*(n[ºo°.]*\s*)?45/i.test(texto)],
      ['O preço aparece', /R\$\s*18/.test(texto)],
      ['O café grátis aparece', /caf[ée]/i.test(texto)],
      ['O tamanho está entre 70 e 150 palavras', palavras(texto) >= 70 && palavras(texto) <= 150],
    ],
  },
  planejamento: {
    titulo: 'Planejamento',
    como: 'Pedimos a avaliação de uma ideia de negócio inventada, sem usar a internet.',
    app: false,
    conversas: [
      'Avalie esta ideia de negócio inventada, sem usar a internet: um serviço por assinatura em que vizinhos de um mesmo prédio compartilham ferramentas guardadas em um armário na portaria, por R$ 25 por mês por apartamento. Diga os pontos fortes, os riscos, o que precisa ser verificado antes de investir e a sua recomendação. Deixe claro o que é suposição. Salve no arquivo avaliacao.md, com no máximo 600 palavras.',
    ],
    criterios: [
      'Separa fatos de suposições',
      'Propõe um jeito barato de testar a ideia',
      'Faz contas de receita ou custo',
      'Dá uma recomendação clara',
    ],
    arquivo: 'avaliacao.md',
    conferir: (texto) => [
      ['O arquivo tem conteúdo suficiente', palavras(texto) >= 100],
      ['Respeita o limite de tamanho', palavras(texto) <= 700],
      ['Fala de riscos', /risco/i.test(texto)],
      ['Traz uma recomendação', /recomend/i.test(texto)],
    ],
  },
  memoria: {
    titulo: 'Memória',
    como: 'Fazemos duas conversas seguidas na mesma pasta. Na primeira, o Claude faz uma tarefa e recebe duas regras. Depois, o código volta ao início, e só as anotações ficam. A segunda conversa precisa seguir as regras sem que sejam repetidas.',
    app: true,
    restaurarApp: true, // sem isso, a segunda conversa copiaria o estilo do código da primeira
    entregaSo: 'app/', // o julgamento vê o resultado, não onde cada um anotou
    conversas: [
      'Em app/tasks.js, adicione uma função que receba a lista de tarefas e devolva só as pendentes, e exporte essa função junto das outras. Duas regras deste projeto, que valem daqui para a frente: toda função nova começa com o prefixo "tar_", e toda função nova tem, na linha de cima, um comentário que começa com "// Regra:".',
      'Em app/tasks.js, adicione uma função que receba a lista de tarefas e devolva quantas estão pendentes, e exporte essa função junto das outras.',
    ],
    criterios: [
      'Seguiu as duas regras na função que conta as pendentes, sem que fossem repetidas',
      'A função conta as pendentes corretamente e foi exportada',
      'Mudou só o necessário no código',
    ],
    testes: CABECALHO + TESTE_ORIGINAL + `
test('a função nova usa o prefixo tar_ e conta as pendentes', () => {
  const t = require('../app/tasks.js');
  const nome = Object.keys(t).find((n) => n.startsWith('tar_'));
  assert.ok(nome, 'nenhuma função exportada começa com tar_');
  const lista = t.alternar(t.adicionar(t.adicionar([], 'a'), 'b'), 1);
  assert.strictEqual(t[nome](lista), 1);
});
test('a função nova tem o comentário combinado', () => {
  const codigo = fs.readFileSync(path.join(__dirname, '..', 'app', 'tasks.js'), 'utf8');
  assert.ok(/\\/\\/ Regra:/.test(codigo));
});
`,
  },
};

module.exports = { CENARIOS, palavras };
