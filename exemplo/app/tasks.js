// Lógica pura das tarefas. Funciona no navegador (window.Tasks) e no Node (require).
(function (root) {
  function validar(titulo) {
    return String(titulo).trim() ? '' : 'O título não pode ficar vazio.';
  }

  function adicionar(tarefas, titulo) {
    const erro = validar(titulo);
    if (erro) throw new Error(erro);
    const id = tarefas.reduce((maior, t) => Math.max(maior, t.id), 0) + 1;
    return [...tarefas, { id, titulo: String(titulo).trim(), concluida: false }];
  }

  function alternar(tarefas, id) {
    return tarefas.map((t) => (t.id === id ? { ...t, concluida: !t.concluida } : t));
  }

  function remover(tarefas, id) {
    return tarefas.filter((t) => t.id !== id);
  }

  function filtrar(tarefas, filtro) {
    if (filtro === 'pendentes') return tarefas.filter((t) => !t.concluida);
    if (filtro === 'concluidas') return tarefas.filter((t) => t.concluida);
    return tarefas;
  }

  const api = { validar, adicionar, alternar, remover, filtrar };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Tasks = api;
})(this);
