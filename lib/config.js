'use strict';
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..');

module.exports = {
  RAIZ,
  PORTA: 4317,
  // A pasta de dados pode ser trocada (testes e demonstrações).
  DADOS: path.resolve(process.env.AVALIADOR_DADOS || path.join(RAIZ, 'dados')),
  MODELO: 'claude-sonnet-5-5',
  ESFORCO: 'medium',
  ORCAMENTO_AUDITORIA: 1.5,
  ORCAMENTO_RODADA: 1.0,
  ORCAMENTO_JULGAMENTO: 0.5, // dividido entre os julgamentos
  JULGAMENTOS: 3,
  TEMPO_GIT: 3 * 60 * 1000,
  TEMPO_SCAN: 10 * 60 * 1000, // plugins grandes passam de 3 minutos
  TEMPO_AUDITORIA: 10 * 60 * 1000,
  TEMPO_RODADA: 8 * 60 * 1000,
  LIMITE_DOWNLOAD: 200 * 1024 * 1024,
  LIMITE_ARQUIVOS: 20000,
  // Sem nenhuma página aberta por este tempo, o app se desliga sozinho.
  TEMPO_OCIOSO: 30 * 60 * 1000,
  // Depois do botão "Desligar", o app espera este tempo por um "Ligar de novo".
  TEMPO_ESPERA: 5 * 60 * 1000,
  LIMITE_CORPO: 16 * 1024,
};
