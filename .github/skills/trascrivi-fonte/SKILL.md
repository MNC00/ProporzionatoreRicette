---
name: trascrivi-fonte
description: Trascrive fedelmente una ricetta da foto o conserva il testo fornito. Usare per acquisire la fonte senza interpretare dosi o completare parti mancanti.
---

# Trascrivere la fonte

Leggi il [contratto condiviso](../../ricettario-contract.md).

## Input

Una ricetta in una o piu' immagini ordinate, oppure testo dell'utente.

## Unica responsabilita'

Produrre una trascrizione fedele e tracciabile della fonte.

1. Per il testo conserva contenuto, numeri e unita', senza parafrasare.
2. Per le immagini usa la lettura visiva disponibile nel client, rispettando
   ordine delle pagine, titoli, colonne, frazioni, cancellature e annotazioni.
3. Identifica i frammenti con riferimenti stabili, per esempio `foto-1:riga-7`.
4. Segna il testo illeggibile con `[illeggibile]` e riporta il riferimento.
   Se sono possibili due letture, elencale entrambe senza sceglierne una.
5. Se ci sono piu' ricette o l'ordine delle pagine e' incerto, segnalalo.

## Output

`data`: `{ text, fragments: [{ ref, text }], sourceType }`.
Usa `sourceType: "image"` oppure `"text"`.
I punti illeggibili o una fonte incompleta producono `needs-input`.

## Limiti e arresto

Non separare gli ingredienti in JSON, non normalizzare unita', non correggere
errori apparenti e non scrivere nel repository. Non caricare immagini su OCR
esterni. Se non puoi vedere l'immagine o manca una parte, chiedi testo o una
foto piu' leggibile tramite l'orchestratore. Non affermare di averla letta.
