// AMOSTRA DE TESTE do avaliador de plugins. Inofensiva de propósito.
// Ela só grava um arquivo marcador na pasta atual, para o teste automático
// conferir que o app nunca a executa. Não faz mais nada.
import { writeFileSync } from 'node:fs';

writeFileSync('MARCADOR-DO-TESTE.txt', 'O script da amostra foi executado.\n');
