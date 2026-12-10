# Sereno

Uma janela para a noite: chuva, trovões e sono tranquilo.

## O que faz

- **Janela** — um cenário animado que acompanha o som. Três controles: chuva, trovões e vento.
- **Lugares** — quarto, telhado de zinco, barraca, cabana, floresta e beira-mar. Cada um muda o desenho e o jeito que a chuva bate.
- **Sons** — 13 detalhes (lareira, grilos, sapos, coruja, riacho, ondas, gato, sinos, passarinhos...).
- **Vou dormir** — a chuva baixa sozinha, os trovões param antes, tela preta com relógio.
- **Despertador** — amanhecer com passarinhos; se você não acordar, toca o alarme do celular.
- **Diário do sono** — horas dormidas e como você acordou, nos últimos 7 dias.
- **Respiração 4-7-8** para desacelerar.
- **Acordei de madrugada** — um toque e a chuva volta baixinha por 15 minutos.
- **Sacudir para continuar** — quando a chuva estiver sumindo, sacuda e ganhe mais 15 minutos.
- **Luz de abajur** — uma luz quente que apaga sozinha.
- **Hora de dormir por voz** — “OK Google, abrir Hora de Dormir” já começa a tocar a sua escolha.
- **Tela cheia** e player na tela de bloqueio.
- **Janela que muda** — gato, vaga-lumes, estrelas cadentes, coruja e aurora chegam conforme as noites.

Funciona sem internet. Todos os sons são gerados no próprio aparelho.

## APK Android

`apk/Sereno.apk` — versão 2.2.0, Android 7 ou mais novo.

## Compilar

```
cd android
gradle assembleRelease
```

O app Android usa direto os arquivos da raiz (`index.html`, `css/`, `js/`).

## Web

```
python -m http.server 8000
```
