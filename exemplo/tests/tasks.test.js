const test = require('node:test');
const assert = require('node:assert');
const { validar, adicionar, alternar, remover, filtrar } = require('../app/tasks.js');

test('validar recusa título vazio', () => {
  assert.notStrictEqual(validar('   '), '');
  assert.strictEqual(validar('Comprar pão'), '');
  assert.throws(() => adicionar([], ''));
});

test('adicionar, alternar e remover', () => {
  const uma = adicionar([], '  Comprar pão  ');
  assert.deepStrictEqual(uma, [{ id: 1, titulo: 'Comprar pão', concluida: false }]);
  assert.strictEqual(alternar(uma, 1)[0].concluida, true);
  assert.deepStrictEqual(remover(uma, 1), []);
});

test('filtrar por situação', () => {
  const tarefas = alternar(adicionar(adicionar([], 'a'), 'b'), 1);
  assert.strictEqual(filtrar(tarefas, 'todas').length, 2);
  assert.strictEqual(filtrar(tarefas, 'pendentes')[0].titulo, 'b');
  assert.strictEqual(filtrar(tarefas, 'concluidas')[0].titulo, 'a');
});
