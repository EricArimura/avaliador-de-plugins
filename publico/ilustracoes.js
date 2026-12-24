'use strict';
// Desenhos simples feitos pelo app. São ilustrações, não fotos da tela real.
(() => {
  const NS = 'http://www.w3.org/2000/svg';
  const forma = (nome, atributos, texto) => {
    const el = document.createElementNS(NS, nome);
    for (const [k, v] of Object.entries(atributos)) el.setAttribute(k, v);
    if (texto) el.textContent = texto;
    return el;
  };

  // linhas: [texto, 'destaque' opcional]
  window.ilustracao = (titulo, linhas, legenda) => {
    const altura = 58 + linhas.length * 22;
    const svg = forma('svg', { viewBox: `0 0 360 ${altura}`, role: 'img', 'aria-label': legenda });
    svg.append(
      forma('rect', { x: 1, y: 1, width: 358, height: altura - 2, rx: 10, class: 'svg-janela' }),
      forma('rect', { x: 2, y: 2, width: 356, height: 26, rx: 9, class: 'svg-barra' }),
      forma('circle', { cx: 16, cy: 15, r: 4, class: 'svg-ponto' }),
      forma('circle', { cx: 30, cy: 15, r: 4, class: 'svg-ponto' }),
      forma('text', { x: 48, y: 20, class: 'svg-texto' }, titulo),
    );
    linhas.forEach(([texto, destaque], i) => {
      const y = 52 + i * 22;
      if (destaque) svg.append(forma('rect', { x: 8, y: y - 15, width: 344, height: 21, rx: 5, class: 'svg-marca' }));
      svg.append(forma('text', { x: 16, y, class: destaque ? 'svg-destaque' : 'svg-texto' }, texto.length > 44 ? `${texto.slice(0, 43)}…` : texto));
    });
    const figura = document.createElement('figure');
    const nota = document.createElement('figcaption');
    nota.textContent = `Ilustração: ${legenda}`;
    figura.append(svg, nota);
    return figura;
  };
})();
