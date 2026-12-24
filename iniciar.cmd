@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo O Node.js nao foi encontrado. Instale a versao 20 ou mais nova em https://nodejs.org
  pause
  exit /b 1
)
echo Abrindo o avaliador. Deixe esta janela aberta. Para desligar, feche a janela.
node "%~dp0servidor.js" --abrir
if errorlevel 1 pause
