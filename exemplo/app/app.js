const CHAVE = 'tarefas';
const form = document.getElementById('form');
const campo = document.getElementById('titulo');
const lista = document.getElementById('lista');
const erro = document.getElementById('erro');
const filtros = document.getElementById('filtros');

let filtro = 'todas';
let tarefas = [];

function mostrarErro(mensagem) {
  erro.textContent = mensagem;
  erro.hidden = !mensagem;
}

function carregar() {
  try {
    const dados = JSON.parse(localStorage.getItem(CHAVE) || '[]');
    if (!Array.isArray(dados)) throw new Error('formato inválido');
    tarefas = dados;
  } catch (e) {
    mostrarErro('Não foi possível carregar as tarefas salvas.');
  }
}

function salvar() {
  try {
    localStorage.setItem(CHAVE, JSON.stringify(tarefas));
    mostrarErro('');
  } catch (e) {
    mostrarErro('Não foi possível salvar. A mudança será perdida ao fechar a página.');
  }
}

function desenhar() {
  lista.textContent = '';
  for (const tarefa of Tasks.filtrar(tarefas, filtro)) {
    const item = document.createElement('li');
    item.dataset.id = tarefa.id;

    const marcar = document.createElement('input');
    marcar.type = 'checkbox';
    marcar.checked = tarefa.concluida;
    marcar.setAttribute('aria-label', 'Concluída: ' + tarefa.titulo);
    marcar.addEventListener('change', () => atualizar(Tasks.alternar(tarefas, tarefa.id)));

    const texto = document.createElement('span');
    texto.textContent = tarefa.titulo;
    if (tarefa.concluida) texto.className = 'concluida';

    const apagar = document.createElement('button');
    apagar.type = 'button';
    apagar.textContent = 'Remover';
    apagar.addEventListener('click', () => atualizar(Tasks.remover(tarefas, tarefa.id)));

    item.append(marcar, texto, apagar);
    lista.append(item);
  }

  for (const botao of filtros.querySelectorAll('button')) {
    botao.setAttribute('aria-pressed', botao.dataset.filtro === filtro);
  }
}

function atualizar(novas) {
  tarefas = novas;
  salvar();
  desenhar();
}

form.addEventListener('submit', (evento) => {
  evento.preventDefault();
  const mensagem = Tasks.validar(campo.value);
  if (mensagem) return mostrarErro(mensagem);
  atualizar(Tasks.adicionar(tarefas, campo.value));
  campo.value = '';
});

filtros.addEventListener('click', (evento) => {
  if (!evento.target.dataset.filtro) return;
  filtro = evento.target.dataset.filtro;
  desenhar();
});

carregar();
desenhar();
